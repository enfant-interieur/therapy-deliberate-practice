import { creditReturn } from "../credits/creditReturn";
import { useCreditWallet } from "../credits/useCreditWallet";
import { withLocalStorage } from "../utils/optionalStorage";
import { PracticeTarget } from "../components/practice/PracticeTarget";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { learningReturn, retryTarget } from "../practice/learningReturn";
import { Icon } from "../components/quoti/Icon";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  OPENAI_ACCESS_ISSUES,
  STUDIO_CREDITS_MODE,
  type CreditInputMode,
  type OpenAiAccessIssue,
  type PracticeRunResponse,
} from "@deliberate/shared";
import {
  type PracticeSessionSummary,
  type LocalPracticePreparation,
  useCommitLocalPracticeMutation,
  useGetTaskQuery,
  useGetPracticeSessionsQuery,
  useGetPracticeSessionAttemptsQuery,
  useDeletePracticeSessionMutation,
  useRunPracticeMutation,
  useCheckStudioCreditFeedbackMutation,
  usePrepareLocalPracticeMutation,
  useStartSessionMutation,
} from "../store/api";
import { PatientInteraction } from "../components/patient-avatar/PatientInteraction";
import { useNarrationSource } from "../components/patient-avatar/narration";
import { PatientAvatar } from "../components/patient-avatar/PatientAvatar";
import { OpenAiAccessDialog } from "../components/OpenAiAccessDialog";
import { PracticeCreditQuote } from "../credits/PracticeCreditQuote";
import {
  formatCredits,
  readCreditError,
  readCreditRequest,
  storeCreditRequest,
  type StudioCreditRequest,
} from "../credits/creditPresentation";
import {
  creditRequestFingerprint,
  prepareCreditRecording,
} from "../credits/creditRecording";
import {
  PracticeColumns,
  PracticeGuide,
  PracticeNavigation,
  JumpBack,
} from "../components/practice/PracticeNavigation";
import { SoundCheck } from "../components/practice/SoundCheck";
import { initialPosition } from "../utils/practicePosition";
import { StatusPill } from "../components/StatusPill";
import { Spinner } from "../components/Spinner";
import { DeleteSessionConfirmDialog } from "../components/minigames/history/DeleteSessionConfirmDialog";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  resetSessionState,
  setAudioBlobRef,
  setAttemptForItem,
  setCurrentIndex,
  setEvaluation,
  setRecordingState,
  setSessionAttempts,
  setSession,
} from "../store/practiceSlice";
import { usePatientAudioBank } from "../patientAudio/usePatientAudioBank";
import { classifyMicError, useMicRecorder } from "../hooks/useMicRecorder";
import {
  checkLocalRuntimeHealth,
  evaluateWithLocalRuntime,
  isLocalRuntimePairingError,
  LocalRuntimeRequestError,
  requireLocalRuntimePairingKey,
  resolveLocalRuntimeGatewayOrigin,
  transcribeWithLocalRuntime,
  type LocalTranscription,
} from "../localRuntime/client";
import {
  clearPracticeDraft,
  clearPracticeSessionDrafts,
  loadPracticeDraft,
  purgeExpiredPracticeDrafts,
  savePracticeDraft,
} from "../utils/practiceDraftStorage";

const readOpenAiAccessIssue = (outcome: unknown) => {
  if (!outcome || typeof outcome !== "object") return null;
  const payload = "data" in outcome ? outcome.data : outcome;
  if (
    !payload ||
    typeof payload !== "object" ||
    !("errors" in payload) ||
    !Array.isArray(payload.errors)
  )
    return null;
  const codes = payload.errors.map((entry) => entry?.code);
  return OPENAI_ACCESS_ISSUES.find((issue) => codes.includes(issue)) ?? null;
};

const blobToBase64 = (blob: Blob, errorMessage: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(new Error(errorMessage));
        return;
      }
      const base64 = reader.result.split(",")[1] ?? "";
      resolve(base64);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error(errorMessage));
    };
    reader.readAsDataURL(blob);
  });

export const PracticePage = () => {
  const { t, i18n } = useTranslation();
  const { taskId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const userId = useAppSelector((state) => state.auth.userId);
  const location = useLocation();
  const returned = creditReturn(location.state, userId);
  const returnedSession =
    returned?.practicePath === location.pathname
      ? returned.practiceSession
      : undefined;
  const requestedSessionId =
    searchParams.get("session") ?? returnedSession ?? null;
  const origin = learningReturn(location.state, searchParams);
  const {
    currentData: task,
    isError: taskError,
    refetch: reloadTask,
  } = useGetTaskQuery({ id: taskId ?? "" });
  const [startSession, { isLoading: isStartingSession }] =
    useStartSessionMutation();
  const [deleteSession, { isLoading: isDeletingSession }] =
    useDeletePracticeSessionMutation();
  const [runPractice] = useRunPracticeMutation();
  const [prepareLocalPractice] = usePrepareLocalPracticeMutation();
  const [commitLocalPractice] = useCommitLocalPracticeMutation();
  const {
    bank: patientAudioBank,
    ensureReady: ensurePatientAudioReady,
    warmup: warmupPatientAudio,
    play: playPatientAudio,
    stopAndRewind: stopPatientAudio,
    getEntry: getPatientAudioEntry,
  } = usePatientAudioBank({ loggerScope: "practice" });
  const dispatch = useAppDispatch();
  const practice = useAppSelector((state) => state.practice);
  const settings = useAppSelector((state) => state.settings);
  const usingStudioCredits = settings.aiMode === STUDIO_CREDITS_MODE;
  const {
    currentData: creditWallet,
    isError: creditWalletError,
    isFetching: refreshingQuote,
    refetch: refreshCreditQuote,
  } = useCreditWallet({
    enabled: usingStudioCredits && settings.studioCreditsAvailable,
  });
  const [creditCharge, setCreditCharge] = useState<{
    sessionItemId: string;
    micros: number;
  } | null>(null);
  const [creditRequests, setCreditRequests] = useState<
    Record<string, StudioCreditRequest | null>
  >({});
  const [checkCreditFeedback, { isLoading: checkingCreditFeedback }] =
    useCheckStudioCreditFeedbackMutation();
  const creditSubmitInFlight = useRef(false);
  const {
    currentData: sessionHistory = [],
    isFetching: isLoadingSessions,
    isError: sessionsUnavailable,
    refetch: refetchSessions,
  } = useGetPracticeSessionsQuery({ task_id: taskId }, { skip: !taskId });
  const { currentData: sessionAttempts = [] } =
    useGetPracticeSessionAttemptsQuery(practice.sessionId ?? "", {
      skip: !practice.sessionId,
    });
  const [error, setError] = useState<string | null>(null);
  const [responseErrors, setResponseErrors] = useState<Array<{
    stage: string;
    message: string;
  }> | null>(null);
  const [nextDifficulty, setNextDifficulty] = useState<number | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [scoreTrust, setScoreTrust] = useState<
    "cloud_trusted" | "local_unverified" | null
  >(null);
  const [practiceMode, setPracticeMode] = useState<"standard" | "real_time">(
    "standard",
  );
  const [responseInputMode, setResponseInputMode] = useState<
    "spoken" | "typed"
  >("spoken");
  const [sessionFailure, setSessionFailure] = useState<string>();
  const [target, setTarget] = useState<{ scope: string; id: string }>();
  const targetScope = JSON.stringify([userId, taskId, practice.sessionId]);
  const targetId =
    target?.scope === targetScope
      ? target.id
      : retryTarget(
          location.state,
          practice.sessionId,
          requestedSessionId,
          task?.criteria,
        );
  const chooseTarget = (id: string) => setTarget({ scope: targetScope, id });
  const writtenDraft = useRef<{ key: string; value: string } | null>(null);
  const [unsavedDraftKey, setUnsavedDraftKey] = useState<string | null>(null);
  const draftKey = JSON.stringify([targetScope, practice.currentSessionItemId]);
  const [typedResponse, setTypedResponse] = useState("");
  const [patientSpeaking, setPatientSpeaking] = useState(false);
  const [canRecord, setCanRecord] = useState(true);
  const [hidePatientText, setHidePatientText] = useState(true);
  const [autoPlayPatientAudio, setAutoPlayPatientAudio] = useState(true);
  const [isWarmingPack, setIsWarmingPack] = useState(false);
  const [transcriptExpanded, setTranscriptExpanded] = useState(false);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<
    string | null
  >(null);
  const [transcriptionStatus, setTranscriptionStatus] = useState<
    "idle" | "transcribing" | "ready" | "error"
  >("idle");
  const [transcriptionError, setTranscriptionError] = useState<string | null>(
    null,
  );
  const [openAiAccessIssue, setOpenAiAccessIssue] =
    useState<OpenAiAccessIssue | null>(null);
  const [evaluationStatus, setEvaluationStatus] = useState<
    "idle" | "evaluating" | "ready" | "error"
  >("idle");
  const micRecorder = useMicRecorder({ loggerScope: "practice" });
  const cancelMicRecorder = micRecorder.cancel;
  const patientAudioRef = useRef<HTMLAudioElement | null>(null);
  const playTokenRef = useRef(0);
  const playAbortRef = useRef<AbortController | null>(null);
  const autoPlayedOnceRef = useRef<string | null>(null);
  const warmupAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const previousTaskIdRef = useRef<string | null>(null);
  const hasInitializedRef = useRef(false);
  const attemptsKeyRef = useRef<string>("");
  const transcriptionPromiseRef =
    useRef<Promise<PracticeRunResponse | null> | null>(null);
  const transcriptionRequestRef = useRef<string | null>(null);
  const pendingResultRef = useRef<{
    context: typeof attemptContext;
    sessionItemId: string;
    inputMode: "audio" | "typed";
    result: PracticeRunResponse;
  } | null>(null);
  const evaluationPromiseRef = useRef<Promise<PracticeRunResponse> | null>(
    null,
  );
  const evaluationRequestRef = useRef<string | null>(null);
  const transitionGenerationRef = useRef(0);
  const micStartInFlightRef = useRef(false);
  const localAttemptRef = useRef<{
    context: typeof attemptContext;
    preparation: LocalPracticePreparation;
    inputMode: "audio" | "typed";
    sessionItemId: string;
    transcriptText: string;
    transcription?: LocalTranscription;
    token: string;
    llmBaseUrl: string;
  } | null>(null);
  const attemptInputModesRef = useRef<Record<string, "audio" | "typed">>({});
  const isEvaluating = evaluationStatus === "evaluating";
  const isProcessing = transcriptionStatus === "transcribing" || isEvaluating;
  const isMicBusy =
    micRecorder.state === "requesting_permission" ||
    micRecorder.state === "recording" ||
    micRecorder.state === "stopping" ||
    micRecorder.state === "processing";
  const isPracticeTransitionLocked =
    isMicBusy ||
    isProcessing ||
    practice.recordingState === "recording" ||
    practice.recordingState === "processing" ||
    isStartingSession;
  const isResponseModeLocked =
    practice.recordingState === "recording" ||
    isProcessing ||
    (evaluationStatus === "error" && Boolean(practice.currentAttemptId));
  const currentItem = practice.sessionItems[practice.currentIndex];
  const [checkingItem, setCheckingItem] = useState<string | null>(null);
  const closeSoundCheck = useCallback(() => setCheckingItem(null), []);
  const canCheckSound =
    !!currentItem &&
    !isResponseModeLocked &&
    !isPracticeTransitionLocked &&
    !patientSpeaking &&
    responseInputMode === "spoken";
  useEffect(() => {
    if (!canCheckSound || checkingItem !== currentItem?.session_item_id)
      closeSoundCheck();
  }, [
    canCheckSound,
    checkingItem,
    closeSoundCheck,
    currentItem?.session_item_id,
  ]);
  const focusTypedResponse = useRef(false);
  useEffect(() => {
    if (responseInputMode !== "typed" || !focusTypedResponse.current) return;
    const frame = window.requestAnimationFrame(() => {
      focusTypedResponse.current = false;
      document.getElementById("typed-practice-response")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [responseInputMode]);
  const currentExampleId = currentItem?.example_id;
  const creditInputMode = responseInputMode === "spoken" ? "audio" : "typed";
  const creditCeiling = creditWallet?.ceilingMicros[creditInputMode];
  const creditStorageKey =
    usingStudioCredits && currentItem && userId
      ? "studio-credit-request:" + userId + ":" + currentItem.session_item_id
      : null;
  const storedCreditRequest = creditStorageKey
    ? (creditRequests[creditStorageKey] ?? readCreditRequest(creditStorageKey))
    : null;
  const checkingPreviousCredit = Boolean(storedCreditRequest?.pending);
  const canPayForFeedback =
    !usingStudioCredits ||
    Boolean(
      !checkingPreviousCredit &&
      !creditWalletError &&
      !refreshingQuote &&
      settings.studioCreditsAvailable &&
      creditWallet &&
      !creditWallet.blocked &&
      creditCeiling !== undefined &&
      creditWallet.availableMicros >= creditCeiling,
    );
  const creditLabel =
    creditCeiling !== undefined
      ? formatCredits(creditCeiling, i18n.language, true)
      : "…";
  const currentAudioEntry =
    currentExampleId && taskId
      ? getPatientAudioEntry(taskId, currentExampleId)
      : undefined;
  const patientAudioStatus = currentAudioEntry?.status ?? "idle";
  const { source: patientAudioUrl, onPlay: keepPatientSource } =
    useNarrationSource(
      practiceMode === "real_time" ? currentAudioEntry : undefined,
    );
  const patientCacheKey = currentAudioEntry?.cacheKey ?? null;
  // Playback can change after a failed submission. Keep the initial mode
  // and patient cue with any prepared attempt, including local evaluations.
  const attemptContext = useMemo(
    () => ({
      practice_mode: practiceMode,
      turn_context:
        practiceMode === "real_time"
          ? {
              patient_cache_key: patientCacheKey ?? undefined,
              patient_statement_id: currentExampleId,
            }
          : undefined,
    }),
    [practiceMode, patientCacheKey, currentExampleId],
  );
  const patientAudioError = currentAudioEntry?.error ?? null;
  const hasCoachReview = Boolean(practice.evaluation);
  const hasPreviousExample = practice.currentIndex > 0;
  const hasNextExample =
    practice.currentIndex + 1 < practice.sessionItems.length;
  const nextArrowAttention = hasCoachReview && hasNextExample;
  const sessionStatementIds = useMemo(
    () => practice.sessionItems.map((item) => item.example_id).filter(Boolean),
    [practice.sessionItems],
  );
  const packTotalCount = sessionStatementIds.length;
  const packReadyCount = sessionStatementIds.reduce((count, statementId) => {
    if (!taskId) return count;
    return getPatientAudioEntry(taskId, statementId)?.status === "ready"
      ? count + 1
      : count;
  }, 0);
  const packProgressPercent =
    packTotalCount > 0
      ? Math.round((packReadyCount / packTotalCount) * 100)
      : 0;
  const showWarmupRing =
    practiceMode === "real_time" &&
    isWarmingPack &&
    packTotalCount > 0 &&
    patientAudioStatus !== "ready";
  const criterionMap = useMemo(() => {
    const entries =
      task?.criteria?.map((criterion) => [criterion.id, criterion] as const) ??
      [];
    return new Map(entries);
  }, [task?.criteria]);
  const scoreMap = useMemo(() => {
    const entries =
      practice.evaluation?.criterion_scores.map(
        (score) => [score.criterion_id, score] as const,
      ) ?? [];
    return new Map(entries);
  }, [practice.evaluation?.criterion_scores]);
  const attemptsByItem = useMemo(() => {
    return Object.fromEntries(
      sessionAttempts
        .filter((attempt) => attempt.session_item_id)
        .map((attempt) => [
          attempt.session_item_id,
          {
            transcript: attempt.transcript,
            evaluation: attempt.evaluation ?? undefined,
            attemptId: attempt.id,
            scoreTrust: attempt.score_trust,
            scoringProvider: attempt.scoring_provider ?? undefined,
          },
        ]),
    );
  }, [sessionAttempts]);
  const overallScore = practice.evaluation?.overall.score;
  const micErrorMessage = useMemo(() => {
    if (!micRecorder.error) return null;
    if (micRecorder.error.kind === "permission_denied") {
      return t("practice.microphone.blocked");
    }
    if (micRecorder.error.kind === "insecure_context") {
      return t("practice.microphone.secureContext");
    }
    return (
      micRecorder.error.recommendedAction ?? t("practice.microphone.generic")
    );
  }, [micRecorder.error, t]);
  const scrollToScoringMatrix = useCallback(() => {
    const target = document.getElementById("practice-scoring-matrix");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const scoreTone = (score?: number) => {
    if (typeof score !== "number") {
      return "border-white/10 bg-white/5 text-slate-300";
    }
    if (score >= 4) {
      return "border-emerald-400/60 bg-emerald-400/10 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.45)]";
    }
    if (score >= 3) {
      return "border-teal-300/60 bg-teal-400/10 text-teal-200 shadow-[0_0_12px_rgba(196,170,250,0.45)]";
    }
    if (score >= 2) {
      return "border-amber-300/60 bg-amber-400/10 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.4)]";
    }
    if (score >= 1) {
      return "border-orange-400/60 bg-orange-400/10 text-orange-200 shadow-[0_0_12px_rgba(251,146,60,0.4)]";
    }
    return "border-rose-400/60 bg-rose-400/10 text-rose-200 shadow-[0_0_12px_rgba(248,113,113,0.4)]";
  };
  const canStartRecording =
    Boolean(currentItem) &&
    !isPracticeTransitionLocked &&
    (practiceMode === "standard" || canRecord);
  const patientKey =
    taskId && currentExampleId ? `${taskId}:${currentExampleId}` : null;
  const sessionIndexKey = useCallback(
    (sessionId: string) => `practiceSessionProgress:${sessionId}`,
    [],
  );
  const formatDate = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [],
  );
  const latestSession = useMemo(() => {
    if (sessionHistory.length === 0) return null;
    return [...sessionHistory].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )[0];
  }, [sessionHistory]);
  const activeSession = useMemo(() => {
    if (practice.sessionId) {
      return (
        sessionHistory.find((session) => session.id === practice.sessionId) ??
        null
      );
    }
    return latestSession;
  }, [latestSession, practice.sessionId, sessionHistory]);
  const isSessionCorrupted = useCallback(
    (session?: (typeof sessionHistory)[number] | null) =>
      Boolean(session && session.items.length === 0),
    [],
  );
  const corruptedSessionIds = useMemo(() => {
    return new Set(
      sessionHistory.filter(isSessionCorrupted).map((session) => session.id),
    );
  }, [isSessionCorrupted, sessionHistory]);
  const hasCorruptedSessions = corruptedSessionIds.size > 0;
  const isActiveSessionCorrupted = activeSession
    ? corruptedSessionIds.has(activeSession.id)
    : false;
  const pendingDeleteSession = useMemo(
    () =>
      sessionHistory.find((session) => session.id === pendingDeleteSessionId) ??
      null,
    [pendingDeleteSessionId, sessionHistory],
  );

  useEffect(() => {
    return () => {
      if (practice.audioBlobRef) {
        URL.revokeObjectURL(practice.audioBlobRef);
      }
    };
  }, [practice.audioBlobRef]);

  const invalidateActiveWork = useCallback(() => {
    transitionGenerationRef.current += 1;
    micStartInFlightRef.current = false;
    cancelMicRecorder();
    transcriptionPromiseRef.current = null;
    transcriptionRequestRef.current = null;
    evaluationPromiseRef.current = null;
    evaluationRequestRef.current = null;
    pendingResultRef.current = null;
    localAttemptRef.current = null;
  }, [cancelMicRecorder]);

  const resetSessionUI = useCallback(() => {
    setCheckingItem(null);
    setSessionFailure(undefined);
    setTarget(undefined);
    invalidateActiveWork();
    setError(null);
    setResponseErrors(null);
    setNextDifficulty(null);
    setRequestId(null);
    setScoreTrust(null);
    patientAudioBank.revokeAll();
    setPatientSpeaking(false);
    setCanRecord(practiceMode === "standard");
    setEvaluationStatus("idle");
    setTranscriptExpanded(false);
    setTranscriptionStatus("idle");
    setTranscriptionError(null);
    playAbortRef.current?.abort();
    playAbortRef.current = null;
    playTokenRef.current += 1;
    autoPlayedOnceRef.current = null;
  }, [invalidateActiveWork, patientAudioBank, practiceMode]);

  const route = JSON.stringify([userId, taskId, requestedSessionId]);
  const fromHistory =
    origin?.path === "/history" && Boolean(requestedSessionId);
  const plannedPractice = Boolean(origin && !requestedSessionId);
  const requested = requestedSessionId
    ? sessionHistory.find((session) => session.id === requestedSessionId)
    : undefined;
  const missingSession =
    fromHistory && (!requested || isSessionCorrupted(requested));
  const openedRoute = useRef<string | null>(null);
  const startingFor = useRef<{ route: string; abort: () => void } | null>(null);
  // A request can outlive the URL that triggered it, including browser Back to
  // the same item. Release its lock before the next screen starts any work.
  useLayoutEffect(() => {
    return () => {
      const pending = startingFor.current;
      if (pending?.route === route) {
        startingFor.current = null;
        pending.abort();
      }
    };
  }, [route]);
  const startNewSession = useCallback(async () => {
    if (!taskId || !userId || startingFor.current?.route === route) return;
    invalidateActiveWork();
    const generation = transitionGenerationRef.current;
    setSessionFailure(undefined);
    const request = startSession({
      mode: "single_task",
      task_id: taskId,
      item_count: 5,
    });
    const pending = { route, abort: request.abort };
    startingFor.current = pending;
    const isCurrent = () =>
      startingFor.current === pending &&
      transitionGenerationRef.current === generation;
    try {
      const result = await request.unwrap();
      if (!isCurrent()) return;
      if (requestedSessionId) {
        const params = new URLSearchParams(searchParams);
        params.delete("session");
        setSearchParams(params, {
          replace: true,
          state: { learningReturn: origin?.path },
        });
      }
      dispatch(resetSessionState());
      dispatch(
        setSession({ sessionId: result.session_id, items: result.items }),
      );
      dispatch(setCurrentIndex(0));
      resetSessionUI();
      await refetchSessions();
    } catch {
      if (isCurrent()) setSessionFailure(route);
    } finally {
      if (startingFor.current === pending) startingFor.current = null;
    }
  }, [
    dispatch,
    invalidateActiveWork,
    route,
    userId,
    searchParams,
    setSearchParams,
    origin?.path,
    requestedSessionId,
    refetchSessions,
    resetSessionUI,
    startSession,
    taskId,
  ]);

  const confirmDeleteSession = useCallback(async () => {
    if (!pendingDeleteSessionId) return;
    const sessionId = pendingDeleteSessionId;
    setPendingDeleteSessionId(null);
    if (practice.sessionId === sessionId) {
      invalidateActiveWork();
    }
    try {
      await deleteSession({ sessionId }).unwrap();
      withLocalStorage((storage) => {
        storage.removeItem(sessionIndexKey(sessionId));
        if (userId) clearPracticeSessionDrafts(storage, userId, sessionId);
      });
      if (practice.sessionId === sessionId) {
        openedRoute.current = null;
        dispatch(resetSessionState());
      }
      await refetchSessions();
    } catch {
      setError(t("practice.error.deleteSession"));
    }
  }, [
    deleteSession,
    dispatch,
    invalidateActiveWork,
    pendingDeleteSessionId,
    practice.sessionId,
    refetchSessions,
    sessionIndexKey,
    t,
    userId,
  ]);

  const loadSession = useCallback(
    (session: PracticeSessionSummary) => {
      let saved: string | null = null;
      try {
        saved = window.localStorage.getItem(sessionIndexKey(session.id));
      } catch {
        // Storage may be blocked. The server still knows which items are complete.
      }
      dispatch(resetSessionState());
      dispatch(setSession({ sessionId: session.id, items: session.items }));
      dispatch(setCurrentIndex(initialPosition(session, saved)));
      resetSessionUI();
    },
    [dispatch, resetSessionUI, sessionIndexKey],
  );

  useEffect(() => {
    withLocalStorage((storage) => purgeExpiredPracticeDrafts(storage));
  }, []);

  useEffect(() => {
    if (!taskId) return;
    if (!hasInitializedRef.current) {
      dispatch(resetSessionState());
      hasInitializedRef.current = true;
    }
  }, [dispatch, taskId]);

  useEffect(() => {
    if (!taskId) return;
    if (previousTaskIdRef.current && previousTaskIdRef.current !== taskId) {
      dispatch(resetSessionState());
    }
    previousTaskIdRef.current = taskId;
  }, [dispatch, taskId]);

  useEffect(() => {
    if (!taskId || !userId || isLoadingSessions || sessionsUnavailable) return;
    if (openedRoute.current === route && practice.sessionId) return;
    // A link from History must never open a different prompt or start a second session.
    if (missingSession) return;
    const startFresh =
      plannedPractice &&
      latestSession &&
      latestSession.item_count > 0 &&
      latestSession.completed_count >= latestSession.item_count;
    const selection = requested ?? (startFresh ? null : latestSession);
    if (
      practice.sessionId &&
      (!requested || requested.id === practice.sessionId)
    ) {
      openedRoute.current = route;
      return;
    }
    if (selection && !isSessionCorrupted(selection)) {
      openedRoute.current = route;
      loadSession(selection);
    } else if (openedRoute.current !== route) {
      openedRoute.current = route;
      void startNewSession();
    }
  }, [
    isLoadingSessions,
    sessionsUnavailable,
    requested,
    missingSession,
    plannedPractice,
    isSessionCorrupted,
    latestSession,
    loadSession,
    practice.sessionId,
    route,
    startNewSession,
    taskId,
    userId,
  ]);

  useEffect(() => {
    if (!practice.sessionId) return;
    try {
      window.localStorage.setItem(
        sessionIndexKey(practice.sessionId),
        practice.currentIndex.toString(),
      );
    } catch {
      // A failed local write must not interrupt practice.
    }
  }, [practice.currentIndex, practice.sessionId, sessionIndexKey]);

  // Reset only when changing prompts. A failure or playback mode change
  // must not clear the prepared transcript or the retry state.
  useEffect(() => {
    setTranscriptionStatus("idle");
    setEvaluationStatus("idle");
    setTranscriptionError(null);
    setError(null);
  }, [practice.currentSessionItemId]);

  useEffect(() => {
    if (practice.transcript)
      setTranscriptionStatus((status) =>
        status === "idle" ? "ready" : status,
      );
    if (practice.evaluation)
      setEvaluationStatus((status) => (status === "idle" ? "ready" : status));
  }, [practice.currentSessionItemId, practice.evaluation, practice.transcript]);

  useEffect(() => {
    setScoreTrust(practice.scoreTrust ?? null);
  }, [practice.currentSessionItemId, practice.scoreTrust]);

  useEffect(() => {
    const itemId = practice.currentSessionItemId;
    if (!itemId) {
      setTypedResponse("");
      return;
    }
    if (writtenDraft.current?.key === draftKey) {
      setTypedResponse(writtenDraft.current.value);
      return;
    }
    writtenDraft.current = null;
    const restoredDraft =
      practice.sessionId && userId
        ? (withLocalStorage((storage) =>
            loadPracticeDraft(storage, userId, practice.sessionId!, itemId),
          ) ?? null)
        : null;
    if (restoredDraft !== null) {
      writtenDraft.current = { key: draftKey, value: restoredDraft };
      if (returnedSession && returnedSession === practice.sessionId)
        setResponseInputMode("typed");
    }
    setTypedResponse(restoredDraft ?? practice.transcript ?? "");
  }, [
    draftKey,
    returnedSession,
    practice.currentSessionItemId,
    practice.sessionId,
    practice.transcript,
    userId,
  ]);

  useEffect(() => {
    invalidateActiveWork();
    dispatch(setAudioBlobRef({}));
    dispatch(setRecordingState("ready"));
  }, [dispatch, invalidateActiveWork, practice.currentSessionItemId]);

  useEffect(() => {
    if (!practice.sessionId) return;
    const key = sessionAttempts
      .map(
        (attempt) =>
          `${attempt.id}:${attempt.session_item_id ?? ""}:${attempt.completed_at ?? "x"}`,
      )
      .join("|");
    if (key === attemptsKeyRef.current) return;
    attemptsKeyRef.current = key;
    dispatch(setSessionAttempts(attemptsByItem));
  }, [attemptsByItem, dispatch, practice.sessionId, sessionAttempts]);

  useEffect(() => {
    attemptsKeyRef.current = "";
  }, [practice.sessionId]);

  useEffect(() => {
    patientAudioBank.revokeAll();
    setIsWarmingPack(false);
    warmupAbortRef.current?.abort();
    prefetchAbortRef.current?.abort();
    playAbortRef.current?.abort();
    playAbortRef.current = null;
    playTokenRef.current += 1;
    autoPlayedOnceRef.current = null;
  }, [patientAudioBank, practice.sessionId]);

  useEffect(() => {
    return () => {
      invalidateActiveWork();
      patientAudioBank.revokeAll();
      warmupAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
      playAbortRef.current?.abort();
    };
  }, [invalidateActiveWork, patientAudioBank]);

  useEffect(() => {
    setPatientSpeaking(false);
    setCanRecord(practiceMode === "standard");
    setOpenAiAccessIssue(null);
    setTranscriptExpanded(false);
    playTokenRef.current += 1;
    autoPlayedOnceRef.current = null;
    playAbortRef.current?.abort();
    playAbortRef.current = null;
    if (patientAudioRef.current) {
      stopPatientAudio(patientAudioRef.current);
    }
  }, [currentExampleId, patientAudioBank, practiceMode, stopPatientAudio]);

  useEffect(() => {
    if (practiceMode !== "real_time") return;
    if (patientAudioStatus === "error") {
      setCanRecord(true);
    }
  }, [patientAudioStatus, practiceMode]);

  useEffect(() => {
    if (practiceMode === "real_time") return;
    warmupAbortRef.current?.abort();
    prefetchAbortRef.current?.abort();
    setIsWarmingPack(false);
  }, [practiceMode]);

  useEffect(() => {
    if (practiceMode !== "real_time" || !taskId || !currentExampleId) return;
    const controller = new AbortController();
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = controller;

    const runPrefetch = async () => {
      setCanRecord(false);
      await ensurePatientAudioReady(taskId, currentExampleId, {
        signal: controller.signal,
      });
    };

    runPrefetch().catch(() => {
      if (!controller.signal.aborted) {
        setCanRecord(true);
      }
    });
    return () => {
      controller.abort();
    };
  }, [currentExampleId, ensurePatientAudioReady, practiceMode, taskId]);

  useEffect(() => {
    if (practiceMode !== "real_time" || !taskId || packTotalCount === 0) {
      setIsWarmingPack(false);
      warmupAbortRef.current?.abort();
      return;
    }

    const controller = new AbortController();
    warmupAbortRef.current?.abort();
    warmupAbortRef.current = controller;
    setIsWarmingPack(true);

    const runWarmup = async () => {
      await warmupPatientAudio(
        { [taskId]: sessionStatementIds },
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setIsWarmingPack(false);
      }
    };

    runWarmup().catch(() => {
      if (!controller.signal.aborted) {
        setIsWarmingPack(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [
    packTotalCount,
    warmupPatientAudio,
    practiceMode,
    sessionStatementIds,
    taskId,
  ]);

  useEffect(() => {
    if (practiceMode !== "real_time") return;
    if (!autoPlayPatientAudio) return;
    if (patientAudioStatus !== "ready" || !patientAudioUrl?.startsWith("blob:"))
      return;
    if (!patientAudioRef.current) return;
    if (!taskId || !currentExampleId) return;
    if (autoPlayedOnceRef.current === patientKey) return;
    const controller = new AbortController();
    playAbortRef.current?.abort();
    playAbortRef.current = controller;
    const token = (playTokenRef.current += 1);
    autoPlayedOnceRef.current = patientKey;
    playPatientAudio(taskId, currentExampleId, patientAudioRef.current, {
      signal: controller.signal,
      shouldPlay: () => playTokenRef.current === token,
    }).catch(() => null);
  }, [
    autoPlayPatientAudio,
    currentExampleId,
    patientAudioStatus,
    patientAudioUrl,
    playPatientAudio,
    patientKey,
    practiceMode,
    taskId,
  ]);

  const beginTranscription = useCallback(
    async (blob: Blob, mimeType?: string | null) => {
      if (!currentItem) return null;
      const transcriptionId = `${currentItem.session_item_id}:${Date.now()}`;
      transcriptionRequestRef.current = transcriptionId;
      setTranscriptionStatus("transcribing");
      setTranscriptionError(null);
      setOpenAiAccessIssue(null);
      setEvaluationStatus("idle");
      setError(null);
      setResponseErrors(null);
      setNextDifficulty(null);
      setRequestId(null);
      setScoreTrust(null);
      dispatch(setEvaluation(undefined));
      let localFailureMessage: string | undefined;
      const promise = (async () => {
        let result: PracticeRunResponse | null = null;
        if (settings.aiMode !== "openai_only") {
          try {
            const gatewayOrigin = resolveLocalRuntimeGatewayOrigin({
              baseUrl: settings.localAiBaseUrl,
              sttUrl: settings.localEndpoints.stt,
              llmUrl: settings.localEndpoints.llm,
            });
            const token = requireLocalRuntimePairingKey(gatewayOrigin);
            const health = await checkLocalRuntimeHealth(gatewayOrigin);
            if (health.status !== "ready") {
              throw new Error(
                t("practice.error.localRuntimeStatus", {
                  status: health.status,
                }),
              );
            }
            const transcription = await transcribeWithLocalRuntime({
              baseUrl: gatewayOrigin,
              token,
              audio: blob,
              language: task?.language,
            });
            if (transcriptionRequestRef.current !== transcriptionId)
              return null;
            const preparation = await prepareLocalPractice({
              session_item_id: currentItem.session_item_id,
              input_mode: "audio",
              transcript: {
                text: transcription.text,
                model: transcription.model,
                duration_ms: transcription.durationMs,
              },
            }).unwrap();
            if (transcriptionRequestRef.current !== transcriptionId)
              return null;
            localAttemptRef.current = {
              preparation,
              context: attemptContext,
              inputMode: "audio",
              sessionItemId: currentItem.session_item_id,
              transcriptText: transcription.text,
              transcription,
              token,
              llmBaseUrl: gatewayOrigin,
            };
            result = {
              requestId: preparation.requestId,
              attemptId: preparation.attemptId,
              score_trust: "local_unverified",
              transcript: {
                text: transcription.text,
                provider: { kind: "local", model: transcription.model },
                duration_ms: transcription.durationMs,
              },
            };
          } catch (caught) {
            if (transcriptionRequestRef.current !== transcriptionId)
              return null;
            localAttemptRef.current = null;
            const pairingRejected =
              caught instanceof LocalRuntimeRequestError &&
              caught.status === 401;
            if (
              settings.aiMode === "local_only" ||
              !settings.hasOpenAiKey ||
              pairingRejected
            ) {
              localFailureMessage = isLocalRuntimePairingError(caught)
                ? t("practice.localRuntime.pairAgain")
                : t("practice.localRuntime.transcriptionUnavailable");
              throw caught;
            }
          }
        }
        if (!result) {
          const base64 = await blobToBase64(
            blob,
            t("practice.error.readAudio"),
          );
          if (transcriptionRequestRef.current !== transcriptionId) return null;
          result = await runPractice({
            session_item_id: currentItem.session_item_id,
            audio: base64,
            audio_mime: mimeType ?? undefined,
            mode: "openai_only",
            ...attemptContext,
            skip_scoring: true,
          }).unwrap();
        }
        if (transcriptionRequestRef.current !== transcriptionId) {
          return null;
        }
        // The promise only represents work in flight. Keep the durable
        // attempt separately so a partial response cannot be retried as a
        // successful transcription or reuse an earlier attempt identifier.
        transcriptionPromiseRef.current = null;
        if (
          !result.attemptId ||
          !result.transcript?.text.trim() ||
          result.errors?.some(({ stage }) => stage === "db")
        ) {
          pendingResultRef.current = null;
          setTranscriptionStatus("error");
          setTranscriptionError(t("practice.error.transcriptionFailed"));
          setRequestId(result.requestId ?? null);
          setResponseErrors(result.errors ?? null);
          setOpenAiAccessIssue(readOpenAiAccessIssue(result));
          dispatch(setRecordingState("ready"));
          return null;
        }
        pendingResultRef.current = {
          context: attemptContext,
          sessionItemId: currentItem.session_item_id,
          inputMode: "audio",
          result,
        };
        attemptInputModesRef.current[result.attemptId] = "audio";
        dispatch(
          setAttemptForItem({
            sessionItemId: currentItem.session_item_id,
            transcript: result.transcript?.text,
            attemptId: result.attemptId,
            scoreTrust: result.score_trust ?? "cloud_trusted",
          }),
        );
        setRequestId(result.requestId ?? null);
        setScoreTrust(result.score_trust ?? "cloud_trusted");
        setTranscriptionStatus("ready");
        dispatch(setRecordingState("ready"));
        return result;
      })().catch((err: unknown) => {
        if (transcriptionRequestRef.current !== transcriptionId) {
          return null;
        }
        transcriptionPromiseRef.current = null;
        if (
          err &&
          typeof err === "object" &&
          "data" in err &&
          err.data &&
          typeof err.data === "object" &&
          "requestId" in err.data &&
          typeof err.data.requestId === "string"
        ) {
          setRequestId(err.data.requestId);
        }
        setTranscriptionStatus("error");
        setOpenAiAccessIssue(readOpenAiAccessIssue(err));
        setTranscriptionError(
          localFailureMessage ?? t("practice.error.transcriptionFailed"),
        );
        dispatch(setRecordingState("ready"));
        return null;
      });
      transcriptionPromiseRef.current = promise;
      return promise;
    },
    [
      attemptContext,
      currentItem,
      dispatch,
      prepareLocalPractice,
      runPractice,
      settings.aiMode,
      settings.hasOpenAiKey,
      settings.localAiBaseUrl,
      settings.localEndpoints.llm,
      settings.localEndpoints.stt,
      task?.language,
      t,
    ],
  );

  const beginEvaluation = useCallback(
    async (result: PracticeRunResponse, context: typeof attemptContext) => {
      if (!currentItem) return null;
      const evaluationId = `${currentItem.session_item_id}:${Date.now()}`;
      evaluationRequestRef.current = evaluationId;
      setEvaluationStatus("evaluating");
      setOpenAiAccessIssue(null);
      setError(null);
      setResponseErrors(null);
      const transcriptText =
        result?.transcript?.text ?? practice.transcript ?? "";
      const attemptId = result?.attemptId ?? practice.currentAttemptId;
      if (!transcriptText || !attemptId) {
        setEvaluationStatus("error");
        return null;
      }
      const promise = (async () => {
        const attemptInputMode =
          result?.transcript?.input_mode ??
          attemptInputModesRef.current[attemptId] ??
          (practice.audioBlobRef ? "audio" : "typed");
        let evaluationResult: PracticeRunResponse | null = null;
        let localFallbackMessage: string | null = null;
        const localAttempt =
          localAttemptRef.current?.preparation.attemptId === attemptId
            ? localAttemptRef.current
            : null;
        const isPreparedLocalAttempt =
          result?.score_trust === "local_unverified" ||
          practice.scoreTrust === "local_unverified";

        if (localAttempt) {
          let localEvaluation;
          try {
            localEvaluation = await evaluateWithLocalRuntime({
              baseUrl: localAttempt.llmBaseUrl,
              token: localAttempt.token,
              task: localAttempt.preparation.task,
              example: localAttempt.preparation.example,
              attemptId,
              transcript: transcriptText,
            });
          } catch (caught) {
            if (isLocalRuntimePairingError(caught)) {
              throw new Error(t("practice.localRuntime.pairAgain"), {
                cause: caught,
              });
            }
            if (settings.aiMode === "local_only" || !settings.hasOpenAiKey) {
              const detail =
                caught instanceof Error ? caught.message : String(caught);
              throw new Error(
                t("practice.error.localEvaluationFailed", { detail }),
                {
                  cause: caught,
                },
              );
            }
            localFallbackMessage = t(
              "practice.localRuntime.spokenCloudFallback",
            );
            evaluationResult = await runPractice({
              session_item_id: currentItem.session_item_id,
              attempt_id: attemptId,
              transcript_text: transcriptText,
              input_mode: attemptInputMode,
              mode: "openai_only",
              ...context,
            }).unwrap();
          }
          if (localEvaluation) {
            evaluationResult = await commitLocalPractice({
              attempt_id: attemptId,
              input_mode: localAttempt.inputMode,
              transcript:
                localAttempt.inputMode === "typed"
                  ? { text: transcriptText }
                  : {
                      text: transcriptText,
                      model: localAttempt.transcription!.model,
                      duration_ms: localAttempt.transcription!.durationMs,
                    },
              evaluation: localEvaluation.evaluation,
              llm: {
                model: localEvaluation.model,
                duration_ms: localEvaluation.durationMs,
              },
              ...context,
            }).unwrap();
          }
        } else {
          if (isPreparedLocalAttempt && settings.aiMode === "local_only") {
            throw new Error(t("practice.error.localContextExpired"));
          }
          evaluationResult = await runPractice({
            session_item_id: currentItem.session_item_id,
            attempt_id: attemptId,
            transcript_text: transcriptText,
            input_mode: attemptInputMode,
            mode: "openai_only",
            ...context,
          }).unwrap();
        }
        if (!evaluationResult) {
          throw new Error(t("practice.error.evaluateFailed"));
        }
        if (evaluationRequestRef.current !== evaluationId) {
          return evaluationResult;
        }
        setOpenAiAccessIssue(readOpenAiAccessIssue(evaluationResult));
        setRequestId(evaluationResult.requestId ?? null);
        setResponseErrors(
          evaluationResult.errors ??
            (localFallbackMessage
              ? [{ stage: "evaluation", message: localFallbackMessage }]
              : null),
        );
        setNextDifficulty(evaluationResult.next_recommended_difficulty ?? null);
        setScoreTrust(evaluationResult.score_trust ?? "cloud_trusted");
        dispatch(
          setAttemptForItem({
            sessionItemId: currentItem.session_item_id,
            transcript: transcriptText,
            evaluation: evaluationResult.scoring?.evaluation,
            scoringProvider: evaluationResult.scoring?.provider,
            attemptId: evaluationResult.attemptId ?? attemptId,
            scoreTrust: evaluationResult.score_trust ?? "cloud_trusted",
          }),
        );
        setEvaluationStatus(
          evaluationResult.scoring?.evaluation ? "ready" : "error",
        );
        return evaluationResult;
      })();
      evaluationPromiseRef.current = promise;
      return promise.catch((err) => {
        if (evaluationRequestRef.current !== evaluationId) {
          throw err;
        }
        setOpenAiAccessIssue(readOpenAiAccessIssue(err));
        setEvaluationStatus("error");
        throw err;
      });
    },
    [
      currentItem,
      commitLocalPractice,
      dispatch,
      practice.currentAttemptId,
      practice.audioBlobRef,
      practice.scoreTrust,
      practice.transcript,
      runPractice,
      settings.aiMode,
      settings.hasOpenAiKey,
      t,
    ],
  );

  const startRecording = () => {
    if (!currentItem || micStartInFlightRef.current) return;
    setError(null);
    setResponseErrors(null);
    setNextDifficulty(null);
    setRequestId(null);
    setTranscriptionStatus("idle");
    setTranscriptionError(null);
    setEvaluationStatus("idle");
    transcriptionPromiseRef.current = null;
    transcriptionRequestRef.current = null;
    evaluationPromiseRef.current = null;
    evaluationRequestRef.current = null;
    pendingResultRef.current = null;
    localAttemptRef.current = null;
    setScoreTrust(null);
    dispatch(setEvaluation(undefined));
    if (practiceMode === "real_time" && !canRecord) {
      setError(t("practice.error.waitForPatient"));
      return;
    }
    if (
      !micRecorder.capabilities.hasMediaRecorder ||
      !micRecorder.capabilities.hasGetUserMedia
    ) {
      setError(t("practice.error.recordingUnsupported"));
      return;
    }
    const transitionGeneration = transitionGenerationRef.current;
    micStartInFlightRef.current = true;
    void micRecorder
      .startFromUserGesture()
      .then((started) => {
        if (transitionGeneration !== transitionGenerationRef.current) return;
        dispatch(setRecordingState(started ? "recording" : "ready"));
      })
      .catch((err) => {
        if (transitionGeneration !== transitionGenerationRef.current) return;
        const classified = classifyMicError(err);
        setError(
          classified.recommendedAction ?? t("practice.error.microphoneAccess"),
        );
        dispatch(setRecordingState("ready"));
      })
      .finally(() => {
        if (transitionGeneration === transitionGenerationRef.current) {
          micStartInFlightRef.current = false;
        }
      });
  };

  const stopRecording = () => {
    if (micRecorder.state === "requesting_permission") {
      cancelMicRecorder();
      dispatch(setRecordingState("ready"));
      return;
    }
    const transitionGeneration = transitionGenerationRef.current;
    dispatch(setRecordingState("processing"));
    void micRecorder.stop().then((recorded) => {
      if (
        !recorded ||
        transitionGeneration !== transitionGenerationRef.current
      ) {
        return;
      }
      const url = URL.createObjectURL(recorded.blob);
      if (practice.audioBlobRef) {
        URL.revokeObjectURL(practice.audioBlobRef);
      }
      dispatch(setAudioBlobRef({ url, mimeType: recorded.mimeType }));
      if (usingStudioCredits) {
        dispatch(setRecordingState("ready"));
        return;
      }
      void beginTranscription(recorded.blob, recorded.mimeType)
        .then((result) => {
          if (result) {
            void beginEvaluation(result, attemptContext).catch(() => null);
          }
        })
        .catch(() => null);
    });
  };

  const rememberCreditRequest = (
    key: string,
    request: StudioCreditRequest | null,
  ) => {
    storeCreditRequest(key, request);
    setCreditRequests((previous) => ({ ...previous, [key]: request }));
  };

  const showPaidFeedback = (result: PracticeRunResponse) => {
    if (!currentItem || !userId || !result.credit_receipt || !result.scoring)
      return false;
    dispatch(
      setAttemptForItem({
        sessionItemId: currentItem.session_item_id,
        transcript: result.transcript?.text ?? "",
        evaluation: result.scoring.evaluation,
        scoringProvider: result.scoring.provider,
        attemptId: result.attemptId,
        scoreTrust: result.score_trust ?? "cloud_trusted",
      }),
    );
    setCreditCharge({
      sessionItemId: currentItem.session_item_id,
      micros: result.credit_receipt.chargedMicros,
    });
    setRequestId(result.requestId);
    setNextDifficulty(result.next_recommended_difficulty ?? null);
    setScoreTrust(result.score_trust ?? "cloud_trusted");
    setError(null);
    setTranscriptionStatus("ready");
    setEvaluationStatus("ready");
    if (practice.sessionId)
      withLocalStorage((storage) =>
        clearPracticeDraft(
          storage,
          userId,
          practice.sessionId ?? "",
          currentItem.session_item_id,
        ),
      );
    return true;
  };

  const recoverPaidFeedback = async () => {
    if (
      !currentItem ||
      !creditStorageKey ||
      !storedCreditRequest?.pending ||
      creditSubmitInFlight.current
    )
      return;
    const activeIndex = transitionGenerationRef.current;
    creditSubmitInFlight.current = true;
    try {
      const recovery = await checkCreditFeedback({
        id: storedCreditRequest.id,
        sessionItemId: currentItem.session_item_id,
      }).unwrap();
      if (activeIndex !== transitionGenerationRef.current) return;
      if (recovery.status === "pending") {
        setError(t("credits.requestPending"));
        return;
      }
      if (recovery.status === "saved") {
        rememberCreditRequest(creditStorageKey, {
          ...storedCreditRequest,
          pending: false,
        });
        if (!recovery.response || !showPaidFeedback(recovery.response))
          setError(t("credits.alreadySaved"));
      } else {
        rememberCreditRequest(creditStorageKey, null);
        setError(t("credits.feedbackFailed"));
      }
    } catch {
      if (activeIndex === transitionGenerationRef.current)
        setError(t("credits.statusUnavailable"));
    } finally {
      creditSubmitInFlight.current = false;
    }
  };

  const submitCreditFeedback = async (
    mode: CreditInputMode,
    response: string,
  ) => {
    if (
      !currentItem ||
      !userId ||
      !creditStorageKey ||
      !creditWallet ||
      !canPayForFeedback ||
      creditSubmitInFlight.current ||
      !response
    )
      return;
    const activeIndex = transitionGenerationRef.current;
    creditSubmitInFlight.current = true;
    setEvaluationStatus("evaluating");
    setOpenAiAccessIssue(null);
    setError(null);
    setResponseErrors(null);
    let request: StudioCreditRequest | null = null;
    try {
      let answer = response;
      if (mode === "audio") {
        try {
          const blob = await fetch(response).then((result) => result.blob());
          answer = await blobToBase64(
            await prepareCreditRecording(blob),
            t("credits.recordingInvalid"),
          );
        } catch {
          if (activeIndex === transitionGenerationRef.current) {
            setError(t("credits.recordingInvalid"));
            setEvaluationStatus("error");
          }
          return;
        }
      }
      if (activeIndex !== transitionGenerationRef.current) return;
      const maximum = creditWallet.ceilingMicros[mode];
      const fingerprint = await creditRequestFingerprint(
        currentItem.session_item_id,
        mode,
        answer,
        creditWallet.rateVersion,
        maximum,
      );
      if (activeIndex !== transitionGenerationRef.current) return;
      request = {
        id:
          storedCreditRequest?.fingerprint === fingerprint
            ? storedCreditRequest.id
            : crypto.randomUUID(),
        fingerprint,
        pending: true,
      };
      rememberCreditRequest(creditStorageKey, request);
      const result = await runPractice({
        session_item_id: currentItem.session_item_id,
        attempt_id: request.id,
        input_mode: mode,
        ...(mode === "audio"
          ? { audio: answer, audio_mime: "audio/wav" }
          : { transcript_text: answer }),
        practice_mode: practiceMode,
        credit_consent: {
          rateVersion: creditWallet.rateVersion,
          maxMicros: maximum,
        },
      }).unwrap();
      if (activeIndex !== transitionGenerationRef.current) return;
      if (!showPaidFeedback(result)) throw new Error(t("credits.requestError"));
      rememberCreditRequest(creditStorageKey, { ...request, pending: false });
    } catch (caught) {
      if (activeIndex !== transitionGenerationRef.current) return;
      const code = readCreditError(caught);
      if (request && code && code !== "CREDIT_PRACTICE_PENDING") {
        rememberCreditRequest(
          creditStorageKey,
          code === "CREDIT_FEEDBACK_SAVED"
            ? { ...request, pending: false }
            : null,
        );
      }
      const keys: Record<string, string> = {
        CREDIT_BALANCE_INSUFFICIENT: "credits.insufficient",
        CREDIT_ACCOUNT_BLOCKED: "credits.blocked",
        CREDIT_PRACTICE_PENDING: "credits.requestPending",
        CREDIT_PRACTICE_BUSY: "credits.requestPending",
        CREDIT_QUOTE_CHANGED: "credits.quoteChanged",
        CREDIT_FEEDBACK_SAVED: "credits.alreadySaved",
        CREDIT_AUDIO_INVALID: "credits.recordingInvalid",
        CREDIT_FEEDBACK_FAILED: "credits.feedbackFailed",
        CREDIT_PRACTICE_RETRY: "credits.feedbackFailed",
      };
      setError(t((code && keys[code]) || "credits.requestError"));
      setEvaluationStatus("error");
    } finally {
      creditSubmitInFlight.current = false;
    }
  };

  const runEvaluation = async (transcriptOnly = false) => {
    const audioUrl = practice.audioBlobRef;
    if (!currentItem || !audioUrl || isPracticeTransitionLocked) return;
    if (usingStudioCredits) {
      if (transcriptOnly) return;
      await submitCreditFeedback("audio", audioUrl);
      return;
    }
    const transitionGeneration = transitionGenerationRef.current;
    try {
      setError(null);
      setResponseErrors(null);
      dispatch(setRecordingState("processing"));
      const prepared = pendingResultRef.current;
      const pendingTranscription = transcriptionPromiseRef.current;
      let context = attemptContext;
      let result: PracticeRunResponse | null;
      if (
        prepared?.inputMode === "audio" &&
        prepared.sessionItemId === currentItem.session_item_id
      ) {
        result = prepared.result;
        context = prepared.context;
      } else if (pendingTranscription) {
        result = await pendingTranscription;
      } else {
        const response = await fetch(audioUrl);
        const blob = await response.blob();
        if (transitionGeneration !== transitionGenerationRef.current) return;
        if (!blob.size) {
          setError(t("practice.error.noAudio"));
          return;
        }
        result = await beginTranscription(blob, practice.audioMime);
      }
      if (result && transitionGeneration === transitionGenerationRef.current) {
        if (transcriptOnly) setTranscriptExpanded(true);
        else await beginEvaluation(result, context);
      }
    } catch (err) {
      if (transitionGeneration !== transitionGenerationRef.current) return;
      const message =
        typeof err === "object" &&
        err &&
        "data" in err &&
        (err as { data?: { error?: string } }).data
          ? (err as { data?: { error?: string } }).data?.error
          : null;
      const errorData =
        typeof err === "object" && err && "data" in err
          ? (
              err as {
                data?: {
                  requestId?: string;
                  errors?: Array<{ stage: string; message: string }>;
                };
              }
            ).data
          : undefined;
      if (errorData?.requestId) {
        setRequestId(errorData.requestId);
      }
      if (errorData?.errors) {
        setResponseErrors(errorData.errors);
      }
      setError(message ?? t("practice.error.evaluateFailed"));
    } finally {
      if (transitionGeneration === transitionGenerationRef.current) {
        dispatch(setRecordingState("ready"));
      }
    }
  };

  const submitTypedResponse = async () => {
    if (!currentItem || isPracticeTransitionLocked) return;
    const transitionGeneration = transitionGenerationRef.current;
    const transcriptText = typedResponse.trim();
    if (usingStudioCredits) {
      await submitCreditFeedback("typed", transcriptText);
      return;
    }
    if (!transcriptText) {
      setError(t("practice.typed.required"));
      return;
    }

    setError(null);
    setResponseErrors(null);
    setOpenAiAccessIssue(null);
    setEvaluationStatus("evaluating");
    setTranscriptionStatus("ready");
    setRequestId(null);
    setNextDifficulty(null);
    setScoreTrust(null);
    dispatch(setEvaluation(undefined));
    try {
      let localError: unknown;
      if (settings.aiMode !== "openai_only") {
        let preparedLocalAttempt =
          localAttemptRef.current?.inputMode === "typed" &&
          localAttemptRef.current.sessionItemId ===
            currentItem.session_item_id &&
          localAttemptRef.current.transcriptText === transcriptText
            ? localAttemptRef.current
            : null;
        try {
          if (!preparedLocalAttempt) {
            const gatewayOrigin = resolveLocalRuntimeGatewayOrigin({
              baseUrl: settings.localAiBaseUrl,
              sttUrl: settings.localEndpoints.stt,
              llmUrl: settings.localEndpoints.llm,
            });
            const token = requireLocalRuntimePairingKey(gatewayOrigin);
            const health = await checkLocalRuntimeHealth(gatewayOrigin);
            if (health.status !== "ready") {
              throw new Error(
                t("practice.error.localRuntimeStatus", {
                  status: health.status,
                }),
              );
            }
            const preparation = await prepareLocalPractice({
              session_item_id: currentItem.session_item_id,
              input_mode: "typed",
              transcript: { text: transcriptText },
            }).unwrap();
            preparedLocalAttempt = {
              preparation,
              context: attemptContext,
              inputMode: "typed",
              sessionItemId: currentItem.session_item_id,
              transcriptText,
              token,
              llmBaseUrl: gatewayOrigin,
            };
            localAttemptRef.current = preparedLocalAttempt;
          }
        } catch (caught) {
          localError = caught;
          localAttemptRef.current = null;
          if (isLocalRuntimePairingError(caught)) {
            throw new Error(t("practice.localRuntime.pairAgain"), {
              cause: caught,
            });
          }
          if (settings.aiMode === "local_only" || !settings.hasOpenAiKey) {
            const detail =
              caught instanceof Error ? caught.message : String(caught);
            throw new Error(t("practice.typed.localUnavailable", { detail }), {
              cause: caught,
            });
          }
        }
        if (preparedLocalAttempt) {
          const { preparation } = preparedLocalAttempt;
          attemptInputModesRef.current[preparation.attemptId] = "typed";
          const preparedResult: PracticeRunResponse = {
            requestId: preparation.requestId,
            attemptId: preparation.attemptId,
            score_trust: "local_unverified",
            transcript: {
              text: transcriptText,
              input_mode: "typed",
              provider: null,
              duration_ms: null,
            },
          };
          dispatch(
            setAttemptForItem({
              sessionItemId: currentItem.session_item_id,
              transcript: transcriptText,
              attemptId: preparation.attemptId,
              scoreTrust: "local_unverified",
            }),
          );
          const completedResult = await beginEvaluation(
            preparedResult,
            preparedLocalAttempt.context,
          );
          if (userId && completedResult?.scoring?.evaluation) {
            withLocalStorage((storage) =>
              clearPracticeDraft(
                storage,
                userId,
                practice.sessionId ?? "",
                currentItem.session_item_id,
              ),
            );
          }
          return;
        }
      }

      const prepared = pendingResultRef.current;
      const retryAttemptId =
        prepared?.inputMode === "typed" &&
        prepared.sessionItemId === currentItem.session_item_id &&
        prepared.result.transcript?.text === transcriptText
          ? prepared.result.attemptId
          : undefined;
      if (prepared?.inputMode === "typed" && !retryAttemptId) {
        pendingResultRef.current = null;
      }
      const context =
        retryAttemptId && prepared ? prepared.context : attemptContext;
      const result = await runPractice({
        session_item_id: currentItem.session_item_id,
        attempt_id: retryAttemptId,
        input_mode: "typed",
        transcript_text: transcriptText,
        mode: "openai_only",
        ...context,
      }).unwrap();
      if (transitionGeneration !== transitionGenerationRef.current) return;
      pendingResultRef.current =
        result.attemptId &&
        !result.scoring &&
        result.errors?.some(({ stage }) => stage === "scoring") &&
        !result.errors.some(({ stage }) => stage === "db")
          ? {
              sessionItemId: currentItem.session_item_id,
              inputMode: "typed",
              context,
              result,
            }
          : null;
      setOpenAiAccessIssue(readOpenAiAccessIssue(result));
      dispatch(
        setAttemptForItem({
          sessionItemId: currentItem.session_item_id,
          transcript: transcriptText,
          evaluation: result.scoring?.evaluation,
          scoringProvider: result.scoring?.provider,
          attemptId: result.attemptId,
          scoreTrust: result.score_trust ?? "cloud_trusted",
        }),
      );
      setRequestId(result.requestId ?? null);
      setNextDifficulty(result.next_recommended_difficulty ?? null);
      setScoreTrust(result.score_trust ?? "cloud_trusted");
      setResponseErrors(
        result.errors ??
          (localError
            ? [
                {
                  stage: "evaluation",
                  message: t("practice.typed.localFallback"),
                },
              ]
            : null),
      );
      setEvaluationStatus(result.scoring?.evaluation ? "ready" : "error");
      if (result.scoring?.evaluation) {
        if (userId) {
          withLocalStorage((storage) =>
            clearPracticeDraft(
              storage,
              userId,
              practice.sessionId ?? "",
              currentItem.session_item_id,
            ),
          );
        }
      }
    } catch (caught) {
      if (transitionGeneration !== transitionGenerationRef.current) return;
      setOpenAiAccessIssue(readOpenAiAccessIssue(caught));
      setEvaluationStatus("error");
      const detail =
        typeof caught === "object" && caught && "data" in caught
          ? (caught as { data?: { error?: string } }).data?.error
          : undefined;
      setError(
        detail ??
          (caught instanceof Error
            ? caught.message
            : t("practice.error.evaluateFailed")),
      );
    }
  };

  const handleNextExample = () => {
    if (isPracticeTransitionLocked) return;
    const nextIndex = practice.currentIndex + 1;
    if (nextIndex < practice.sessionItems.length) {
      invalidateActiveWork();
      dispatch(setCurrentIndex(nextIndex));
      setResponseErrors(null);
      setRequestId(null);
      setNextDifficulty(null);
    }
  };

  const handlePreviousExample = () => {
    if (isPracticeTransitionLocked) return;
    const prevIndex = practice.currentIndex - 1;
    if (prevIndex >= 0) {
      invalidateActiveWork();
      dispatch(setCurrentIndex(prevIndex));
      setResponseErrors(null);
      setRequestId(null);
      setNextDifficulty(null);
    }
  };

  const handlePracticeModeChange = (mode: "standard" | "real_time") => {
    if (isPracticeTransitionLocked || mode === practiceMode) return;
    if (mode === "standard") stopPatientAudio(patientAudioRef.current);
    // This switch only affects playback. In-flight submissions and
    // microphone changes already lock it, so keep any prepared response.
    setPracticeMode(mode);
  };

  const quietSwitch = () => {
    if (
      isResponseModeLocked ||
      isPracticeTransitionLocked ||
      checkingPreviousCredit
    )
      return;
    if (responseInputMode === "spoken") {
      handlePracticeModeChange("standard");
      focusTypedResponse.current = true;
      setResponseInputMode("typed");
    } else {
      setResponseInputMode("spoken");
      document.getElementById("practice-response")?.focus();
    }
  };
  const feedbackOptions = (practice.evaluation?.criterion_scores ?? [])
    .map((score) => criterionMap.get(score.criterion_id))
    .filter((option): option is NonNullable<typeof option> => Boolean(option));
  const transcriptionFailed =
    transcriptionStatus === "error" && responseInputMode === "spoken";
  const retryFeedback = evaluationStatus === "error" && !usingStudioCredits;
  if (missingSession && !isLoadingSessions && !sessionsUnavailable) {
    return (
      <section className="studio-card space-y-4 p-6">
        <h1>{task?.title ?? t("history.title")}</h1>
        <p role="alert">{t("review.sessionMissing")}</p>
        <div className="flex flex-wrap items-center gap-4">
          <button
            className="studio-secondary"
            type="button"
            onClick={() => void refetchSessions()}
          >
            {t("history.retry")}
          </button>
          <Link
            className="text-sm font-semibold text-teal-300 underline"
            to="/history"
          >
            {t("history.title")}
          </Link>
        </div>
      </section>
    );
  }
  return (
    <div className="practice-page space-y-8">
      <div className="studio-hero">
        {origin && (
          <Link
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-300 hover:underline"
            to={origin.path}
          >
            <Icon name="back" size={18} />
            {t(origin.label)}
          </Link>
        )}
        <p className="studio-eyebrow">{t("studio.practice.kicker")}</p>
        <h1 className="studio-heading mt-3 text-3xl sm:text-4xl">
          {task?.title ?? t("practice.loadingExercise")}
        </h1>
        <PracticeNavigation locked={isPracticeTransitionLocked} />
        {sessionsUnavailable && !practice.sessionId && (
          <div role="alert" className="practice-connect">
            <p>{t("firstPractice.historyError")}</p>
            <button type="button" onClick={() => void refetchSessions()}>
              {t("firstPractice.retry")}
            </button>
          </div>
        )}
        {sessionFailure === route && (
          <div role="alert" className="practice-connect practice-recovery">
            <p>{t("practice.error.sessionFailed")}</p>
            <button
              type="button"
              disabled={isPracticeTransitionLocked}
              onClick={() => void startNewSession()}
            >
              {t("rehearse.retrySession")}
            </button>
          </div>
        )}
        {taskError && (
          <div role="alert" className="practice-connect practice-recovery">
            <p>{t("rehearse.connection")}</p>
            <button type="button" onClick={() => void reloadTask()}>
              {t("rehearse.retryConnection")}
            </button>
          </div>
        )}
        <PracticeGuide active={practice.evaluation ? 2 : 1} />
      </div>
      <PracticeColumns>
        <div className="min-w-0 space-y-6" key="reference">
          <details className="group rounded-3xl border border-white/10 bg-slate-900/60 p-6">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-lg font-semibold text-white">
              <span>{task?.title ?? t("practice.loadingExercise")}</span>
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-lg text-slate-200 transition group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="mt-5 space-y-4 text-sm text-slate-300">
              {task?.description && (
                <p className="text-sm text-slate-200">{task.description}</p>
              )}
              {task?.general_objective && (
                <p className="text-xs text-slate-400">
                  {task.general_objective}
                </p>
              )}
              <div className="flex flex-wrap gap-2 text-xs text-slate-300">
                <span className="rounded-full border border-white/10 bg-slate-900/60 px-3 py-1">
                  {t("practice.baseDifficulty", {
                    difficulty: task?.base_difficulty ?? "--",
                  })}
                </span>
                {task?.skill_domain && (
                  <span className="rounded-full border border-white/10 bg-slate-900/60 px-3 py-1">
                    {task.skill_domain}
                  </span>
                )}
                {(task?.tags ?? []).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/10 bg-slate-900/60 px-3 py-1"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </details>
          <div
            id="practice-criteria"
            role="region"
            tabIndex={-1}
            aria-label={t("practice.taskCriteria")}
            className="rounded-3xl border border-white/10 bg-slate-900/60 p-6"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <p className="text-xs uppercase tracking-[0.3em] text-teal-300">
                  {t("practice.taskCriteria")}
                </p>
                <JumpBack toPrompt />
              </div>
              <div className="mt-4 space-y-3">
                {task?.criteria?.map((criterion, index) => (
                  <div
                    key={criterion.id}
                    className="relative rounded-2xl border border-white/10 bg-slate-900/50 p-4"
                  >
                    {practice.evaluation && (
                      <button
                        type="button"
                        onClick={scrollToScoringMatrix}
                        className={`absolute right-3 top-3 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] transition hover:scale-[1.02] ${scoreTone(
                          scoreMap.get(criterion.id)?.score,
                        )}`}
                      >
                        {scoreMap.get(criterion.id)?.score ?? "--"}/4
                      </button>
                    )}
                    <div className={practice.evaluation ? "pr-16" : ""}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-teal-300/40 bg-teal-400/10 text-xs font-semibold text-teal-200 shadow-[0_0_12px_rgba(196,170,250,0.35)]">
                          {index + 1}
                        </span>
                        <p className="text-sm font-semibold text-white">
                          {criterion.label}
                        </p>
                      </div>
                      <p className="mt-2 text-xs text-slate-300">
                        {criterion.description}
                      </p>
                    </div>
                  </div>
                ))}
                {!task?.criteria?.length && (
                  <p className="text-xs text-slate-400">
                    {t("practice.noCriteria")}
                  </p>
                )}
              </div>
              {practice.evaluation && (
                <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-white">
                      {t("practice.overallScore")}
                    </p>
                    <button
                      type="button"
                      onClick={scrollToScoringMatrix}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.25em] transition hover:scale-[1.02] ${scoreTone(
                        overallScore,
                      )}`}
                    >
                      {overallScore ?? "--"}/4
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-300">
                    {practice.evaluation.overall.pass
                      ? t("practice.onTrack")
                      : t("practice.needsRefinement")}
                  </p>
                  {scoreTrust === "local_unverified" && (
                    <p className="mt-3 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs leading-5 text-amber-100">
                      {t("practice.localScoreNotice")}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-slate-900/60 p-6">
            <h2 className="text-lg font-semibold">
              {t("practice.presentationMode.title")}
            </h2>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                className={`rounded-full px-4 py-2 text-sm font-semibold ${
                  practiceMode === "standard"
                    ? "bg-teal-400 text-slate-950"
                    : "border border-white/20 text-slate-200"
                }`}
                onClick={() => handlePracticeModeChange("standard")}
                disabled={isPracticeTransitionLocked}
              >
                {t("practice.presentationMode.text")}
              </button>
              <button
                type="button"
                className={`rounded-full px-4 py-2 text-sm font-semibold ${
                  practiceMode === "real_time"
                    ? "bg-teal-400 text-slate-950"
                    : "border border-white/20 text-slate-200"
                }`}
                onClick={() => handlePracticeModeChange("real_time")}
                disabled={isPracticeTransitionLocked}
              >
                {t("practice.presentationMode.audio")}
              </button>
            </div>
            {practiceMode === "real_time" && (
              <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-200">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoPlayPatientAudio}
                    onChange={(event) =>
                      setAutoPlayPatientAudio(event.target.checked)
                    }
                  />
                  {t("practice.presentationMode.autoPlay")}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={hidePatientText}
                    onChange={(event) =>
                      setHidePatientText(event.target.checked)
                    }
                  />
                  {t("practice.presentationMode.hideText")}
                </label>
              </div>
            )}
          </div>
          <details className="group rounded-3xl border border-white/10 bg-slate-900/60 p-6">
            <summary className="flex cursor-pointer items-center justify-between gap-3 text-lg font-semibold text-white">
              <span>{t("practice.sessions.title")}</span>
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-lg text-slate-200 transition group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="mt-4 space-y-3">
              {activeSession && (
                <div className="rounded-2xl border border-teal-400/40 bg-teal-500/10 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">
                      {t("practice.sessions.label", {
                        id: activeSession.id.slice(0, 6).toUpperCase(),
                      })}
                    </p>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${
                        isActiveSessionCorrupted
                          ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
                          : "border-white/10 bg-white/5 text-slate-300"
                      }`}
                    >
                      {isActiveSessionCorrupted
                        ? t("practice.sessions.needsReset")
                        : activeSession.completed_count >=
                            activeSession.item_count
                          ? t("practice.sessions.completed")
                          : t("practice.sessions.inProgress")}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    <span>
                      {formatDate.format(new Date(activeSession.created_at))}
                    </span>
                    <span>
                      {t("practice.sessions.progress", {
                        completed: activeSession.completed_count,
                        total: activeSession.item_count,
                      })}
                    </span>
                  </div>
                </div>
              )}
              {!activeSession && isLoadingSessions && (
                <p className="text-sm text-slate-400">
                  {t("practice.sessions.loading")}
                </p>
              )}
              {!activeSession && !isLoadingSessions && (
                <p className="text-sm text-slate-400">
                  {t("practice.sessions.empty")}
                </p>
              )}
              {hasCorruptedSessions && (
                <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100">
                  {t("practice.sessions.corrupted")}
                </div>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-300">
                {t("practice.sessions.helper")}
              </p>
              <button
                type="button"
                className="rounded-full bg-teal-400 px-4 py-2 text-xs font-semibold text-slate-950"
                onClick={startNewSession}
                disabled={isPracticeTransitionLocked}
              >
                {t("practice.sessions.new")}
              </button>
            </div>
            <div className="mt-4 max-h-[320px] space-y-3 overflow-y-auto pr-2">
              {isLoadingSessions && sessionHistory.length === 0 && (
                <p className="text-sm text-slate-400">
                  {t("practice.sessions.loading")}
                </p>
              )}
              {!isLoadingSessions && sessionHistory.length === 0 && (
                <p className="text-sm text-slate-400">
                  {t("practice.sessions.empty")}
                </p>
              )}
              {sessionHistory.map((session) => {
                const isActive = session.id === practice.sessionId;
                const isCorrupted = corruptedSessionIds.has(session.id);
                return (
                  <div
                    key={session.id}
                    className={`flex w-full items-start gap-3 rounded-2xl border transition ${
                      isActive
                        ? "border-teal-400/70 bg-teal-500/10"
                        : "border-white/10 bg-slate-900/40"
                    }`}
                  >
                    <button
                      type="button"
                      className="flex-1 px-4 py-3 text-left transition hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-60"
                      onClick={() => {
                        if (
                          requestedSessionId &&
                          requestedSessionId !== session.id
                        ) {
                          const nextParams = new URLSearchParams(searchParams);
                          nextParams.set("session", session.id);
                          setSearchParams(nextParams, {
                            replace: true,
                            state: { learningReturn: origin?.path },
                          });
                        }
                        loadSession(session);
                      }}
                      disabled={isCorrupted || isPracticeTransitionLocked}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">
                          {t("practice.sessions.label", {
                            id: session.id.slice(0, 6).toUpperCase(),
                          })}
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${
                            isCorrupted
                              ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
                              : "border-white/10 bg-white/5 text-slate-300"
                          }`}
                        >
                          {isCorrupted
                            ? t("practice.sessions.needsReset")
                            : session.completed_count >= session.item_count
                              ? t("practice.sessions.completed")
                              : t("practice.sessions.inProgress")}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span>
                          {formatDate.format(new Date(session.created_at))}
                        </span>
                        <span>
                          {t("practice.sessions.progress", {
                            completed: session.completed_count,
                            total: session.item_count,
                          })}
                        </span>
                      </div>
                      {isCorrupted && (
                        <p className="mt-2 text-xs text-rose-200">
                          {t("practice.sessions.missingExamples")}
                        </p>
                      )}
                    </button>
                    <div className="pr-3 pt-3">
                      <button
                        type="button"
                        className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-white/70 transition hover:border-rose-300/60 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40"
                        onClick={() => setPendingDeleteSessionId(session.id)}
                        disabled={
                          isDeletingSession || isPracticeTransitionLocked
                        }
                      >
                        {t("practice.sessions.delete")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        </div>
        <PatientInteraction
          key="patient"
          narration={{
            audio: patientAudioRef,
            bankSource: currentAudioEntry?.blobUrl,
            cue: currentItem?.patient_text,
            textVisible: !hidePatientText,
            language: task?.language ?? "",
            source: patientAudioUrl,
            audioMode: practiceMode === "real_time",
            autoPlay: autoPlayPatientAudio,
            failed: patientAudioStatus === "error",
            locked: isPracticeTransitionLocked || !currentItem,
            switchMode: handlePracticeModeChange,
          }}
        >
          <PatientAvatar
            speaking={practiceMode === "real_time" && patientSpeaking}
          />
          {practiceMode === "standard" ? (
            <div
              id="current-prompt"
              tabIndex={-1}
              role="region"
              aria-label={t("practice.patientPrompt")}
              className="relative rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/80 via-slate-950/90 to-slate-900/70 p-6 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.8)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-teal-300">
                    {t("practice.patientPrompt")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={t("practice.previousExample")}
                    className="group flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.03)] transition hover:border-white/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={handlePreviousExample}
                    disabled={!hasPreviousExample || isPracticeTransitionLocked}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 transition group-hover:-translate-x-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>
                  <span className="rounded-full border border-white/10 bg-white/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.25em] text-slate-200 shadow-[0_0_15px_rgba(196,170,250,0.25)]">
                    {t("practice.itemProgress", {
                      index: practice.currentIndex + 1,
                      total: practice.sessionItems.length || 0,
                    })}
                  </span>
                  <button
                    type="button"
                    aria-label={t("practice.nextExample")}
                    className={`group relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-teal-400/30 via-white/5 to-transparent text-slate-100 shadow-[0_0_15px_rgba(196,170,250,0.35)] transition hover:border-teal-200/80 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 ${
                      nextArrowAttention
                        ? "animate-[pulse_3s_ease-in-out_infinite] motion-reduce:animate-none"
                        : ""
                    }`}
                    onClick={handleNextExample}
                    disabled={!hasNextExample || isPracticeTransitionLocked}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 transition group-hover:translate-x-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                    {nextArrowAttention && (
                      <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-teal-300 shadow-[0_0_8px_rgba(196,170,250,0.8)]" />
                    )}
                  </button>
                </div>
              </div>
              <p className="mt-6 text-2xl font-light leading-relaxed text-slate-100 md:text-3xl">
                {currentItem?.patient_text ?? t("practice.loadingScenario")}
              </p>
            </div>
          ) : (
            <div
              id="current-prompt"
              tabIndex={-1}
              role="region"
              aria-label={t("practice.patientAudio")}
              className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/80 via-slate-950/90 to-slate-900/70 p-6 shadow-[0_20px_60px_-30px_rgba(15,23,42,0.8)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-teal-300">
                    {t("practice.patientAudio")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={t("practice.previousPatientTurn")}
                    className="group flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.03)] transition hover:border-white/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={handlePreviousExample}
                    disabled={!hasPreviousExample || isPracticeTransitionLocked}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 transition group-hover:-translate-x-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>
                  <span className="rounded-full border border-white/10 bg-white/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.25em] text-slate-200 shadow-[0_0_15px_rgba(196,170,250,0.25)]">
                    {t("practice.itemProgress", {
                      index: practice.currentIndex + 1,
                      total: practice.sessionItems.length || 0,
                    })}
                  </span>
                  <button
                    type="button"
                    aria-label={t("practice.nextPatientTurn")}
                    className={`group relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-teal-400/30 via-white/5 to-transparent text-slate-100 shadow-[0_0_15px_rgba(196,170,250,0.35)] transition hover:border-teal-200/80 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 ${
                      nextArrowAttention
                        ? "animate-[pulse_3s_ease-in-out_infinite] motion-reduce:animate-none"
                        : ""
                    }`}
                    onClick={handleNextExample}
                    disabled={!hasNextExample || isPracticeTransitionLocked}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5 transition group-hover:translate-x-0.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                    {nextArrowAttention && (
                      <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-teal-300 shadow-[0_0_8px_rgba(196,170,250,0.8)]" />
                    )}
                  </button>
                </div>
              </div>
              {!hidePatientText && (
                <p className="mt-6 text-2xl font-light leading-relaxed text-slate-100 md:text-3xl">
                  {currentItem?.patient_text ?? t("practice.loadingScenario")}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs uppercase text-slate-400">
                <button
                  type="button"
                  className="rounded-full border border-white/20 px-3 py-1 text-xs hover:border-white/40"
                  onClick={() => setHidePatientText((prev) => !prev)}
                >
                  {hidePatientText
                    ? t("practice.voice.showText")
                    : t("practice.voice.hideText")}
                </button>
                {patientSpeaking && (
                  <span className="text-amber-200">
                    {t("practice.patientSpeaking")}
                  </span>
                )}
              </div>
              {/* Keep pack progress inline so the learner can still use the prompt. */}
              <div className="mt-5 space-y-4 [&>.fixed]:contents">
                {/*<TalkingPatientCanvas*/}
                {/*  text={patientLine}*/}
                {/*  play={patientPlay}*/}
                {/*  reaction={practice.patientReaction}*/}
                {/*  onDone={() => setPatientPlay(false)}*/}
                {/*/>*/}
                {showWarmupRing && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm transition-opacity">
                    <div
                      role="status"
                      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-slate-950/80 px-4 py-3 shadow-[0_0_30px_rgba(196,170,250,0.35)]"
                    >
                      <svg
                        className="h-12 w-12 -rotate-90"
                        viewBox="0 0 42 42"
                        aria-hidden="true"
                      >
                        <circle
                          cx="21"
                          cy="21"
                          r="18"
                          fill="none"
                          stroke="rgba(148,163,184,0.3)"
                          strokeWidth="4"
                        />
                        <circle
                          cx="21"
                          cy="21"
                          r="18"
                          fill="none"
                          stroke="rgb(196 170 250)"
                          strokeWidth="4"
                          strokeDasharray={`${2 * Math.PI * 18}`}
                          strokeDashoffset={`${
                            (1 - packProgressPercent / 100) * 2 * Math.PI * 18
                          }`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div>
                        <p className="text-xs uppercase tracking-[0.3em] text-teal-200">
                          {t("practice.warmingAudio")}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-100">
                          {t("practice.audioProgress", {
                            ready: packReadyCount,
                            total: packTotalCount,
                            percent: packProgressPercent,
                          })}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {patientAudioError && (
                  <p className="text-sm font-light text-rose-300">
                    {patientAudioError}
                  </p>
                )}
                {patientAudioUrl && (
                  <div className="space-y-3">
                    <audio
                      ref={patientAudioRef}
                      aria-label={t("practice.patientAudio")}
                      className="audio-player w-full"
                      controls
                      preload="auto"
                      playsInline
                      src={patientAudioUrl}
                      onError={() => {
                        setPatientSpeaking(false);
                        setCanRecord(true);
                      }}
                      onPlay={() => {
                        keepPatientSource();
                        playTokenRef.current += 1;
                        playAbortRef.current?.abort();
                        playAbortRef.current = null;
                        setPatientSpeaking(true);
                        setCanRecord(false);
                        if (taskId && currentExampleId) {
                          patientAudioBank.updateEntry(
                            taskId,
                            currentExampleId,
                            {
                              status: "playing",
                              error: undefined,
                            },
                          );
                        }
                      }}
                      onPause={() => {
                        playTokenRef.current += 1;
                        playAbortRef.current?.abort();
                        playAbortRef.current = null;
                        setPatientSpeaking(false);
                        setCanRecord(true);
                        if (taskId && currentExampleId) {
                          patientAudioBank.updateEntry(
                            taskId,
                            currentExampleId,
                            {
                              status: "ready",
                            },
                          );
                        }
                      }}
                      onEnded={() => {
                        if (patientAudioRef.current) {
                          patientAudioRef.current.currentTime = 0;
                        }
                        setPatientSpeaking(false);
                        setCanRecord(true);
                        playTokenRef.current += 1;
                        playAbortRef.current?.abort();
                        playAbortRef.current = null;
                        if (taskId && currentExampleId) {
                          patientAudioBank.updateEntry(
                            taskId,
                            currentExampleId,
                            {
                              status: "ready",
                            },
                          );
                        }
                      }}
                    />
                    <p className="text-xs text-slate-400">
                      {t("practice.generatedVoiceDisclosure")}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
          <div
            id="practice-response"
            role="region"
            tabIndex={-1}
            aria-label={t("practice.responseLabel")}
            className="rounded-3xl border border-white/10 bg-slate-900/40 p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <p className="text-xs uppercase tracking-[0.3em] text-teal-300">
                {t("practice.responseLabel")}
              </p>
              <JumpBack toPrompt={false} />
              {responseInputMode === "spoken" && currentItem && (
                <button
                  type="button"
                  className="open-sound-check"
                  disabled={!canCheckSound}
                  onClick={() => setCheckingItem(currentItem.session_item_id)}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <rect x="9" y="2" width="6" height="13" rx="3" />
                    <path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3" />
                  </svg>
                  {t("soundCheck.open")}
                </button>
              )}
            </div>
            <PracticeTarget
              reminder
              options={task?.criteria ?? []}
              value={targetId}
              change={chooseTarget}
            />
            {currentItem &&
              !isResponseModeLocked &&
              !isPracticeTransitionLocked &&
              !checkingPreviousCredit && (
                <div className="practice-connect">
                  <p>
                    {t(
                      responseInputMode === "spoken"
                        ? "rehearse.quietHint"
                        : "rehearse.speakHint",
                    )}
                  </p>
                  <button type="button" onClick={quietSwitch}>
                    {t(
                      responseInputMode === "spoken"
                        ? "rehearse.quiet"
                        : "rehearse.speak",
                    )}
                  </button>
                </div>
              )}
            {canCheckSound && checkingItem === currentItem.session_item_id && (
              <SoundCheck
                onClose={closeSoundCheck}
                onType={() => {
                  focusTypedResponse.current = true;
                  setResponseInputMode("typed");
                }}
              />
            )}
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-white">
                {t("practice.inputMode.legend")}
              </legend>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(["spoken", "typed"] as const).map((mode) => (
                  <label
                    key={mode}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm transition focus-within:ring-2 focus-within:ring-teal-300 ${
                      responseInputMode === mode
                        ? "border-teal-300/70 bg-teal-400/10 text-white"
                        : "border-white/10 bg-slate-950/40 text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="practice-response-input"
                      value={mode}
                      checked={responseInputMode === mode}
                      onChange={() => setResponseInputMode(mode)}
                      disabled={isResponseModeLocked}
                    />
                    <span>
                      <span className="block font-semibold">
                        {t(`practice.inputMode.${mode}.label`)}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-400">
                        {t(`practice.inputMode.${mode}.helper`)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {responseInputMode === "spoken" &&
              settings.aiMode === "local_prefer" &&
              settings.hasOpenAiKey && (
                <p className="mt-2 text-xs text-slate-400">
                  {t("practice.localRuntime.audioFallbackNotice")}
                </p>
              )}
            {responseInputMode === "spoken" &&
              practiceMode === "real_time" &&
              !canRecord && (
                <p className="mt-2 text-xs text-slate-400">
                  {t("practice.listenBeforeRecording")}
                </p>
              )}
            {usingStudioCredits &&
              (checkingPreviousCredit && !isEvaluating ? (
                <div className="credit-practice-note">
                  <p>{t("credits.recoveryNote")}</p>
                  <button
                    type="button"
                    className="min-h-11 underline underline-offset-4"
                    disabled={
                      checkingCreditFeedback || isPracticeTransitionLocked
                    }
                    onClick={() => void recoverPaidFeedback()}
                  >
                    {t(
                      checkingCreditFeedback
                        ? "credits.checkingStatus"
                        : "credits.checkStatus",
                    )}
                  </button>
                </div>
              ) : (
                <PracticeCreditQuote
                  wallet={creditWallet}
                  refresh={
                    settings.studioCreditsAvailable && !refreshingQuote && userId
                      ? () => void refreshCreditQuote()
                      : undefined
                  }
                  inputMode={creditInputMode}
                  unavailable={
                    creditWalletError || !settings.studioCreditsAvailable
                  }
                  receiptMicros={
                    creditCharge?.sessionItemId === currentItem?.session_item_id
                      ? creditCharge?.micros
                      : undefined
                  }
                />
              ))}
            {responseInputMode === "typed" ? (
              <div className="mt-4 space-y-3">
                <label
                  htmlFor="typed-practice-response"
                  className="block text-sm font-semibold text-slate-100"
                >
                  {t("practice.typed.label")}
                </label>
                <textarea
                  id="typed-practice-response"
                  value={typedResponse}
                  onChange={(event) => {
                    const value = event.target.value;
                    writtenDraft.current = { key: draftKey, value };
                    setTypedResponse(value);
                    if (currentItem && practice.sessionId && userId) {
                      const saved = withLocalStorage((storage) => {
                        savePracticeDraft(
                          storage,
                          userId,
                          practice.sessionId!,
                          currentItem.session_item_id,
                          value,
                        );
                        return true;
                      });
                      setUnsavedDraftKey(saved ? null : draftKey);
                    }
                  }}
                  maxLength={20_000}
                  rows={7}
                  disabled={isEvaluating || isStartingSession || !currentItem}
                  aria-describedby="typed-practice-response-help"
                  className="min-h-40 w-full resize-y rounded-2xl border border-white/15 bg-slate-950/60 px-4 py-3 text-base leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-teal-300 focus:ring-2 focus:ring-teal-300/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder={t("practice.typed.placeholder")}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p
                    id="typed-practice-response-help"
                    className="text-xs text-slate-400"
                  >
                    {unsavedDraftKey === draftKey &&
                    typedResponse &&
                    !practice.evaluation ? (
                      <span role="status">{t("practice.typed.temporary")}</span>
                    ) : (
                      t("practice.typed.helper")
                    )}
                  </p>
                  <span className="text-xs tabular-nums text-slate-500">
                    {typedResponse.length.toLocaleString()}/20,000
                  </span>
                </div>
                <button
                  type="button"
                  className="min-h-11 rounded-full bg-teal-400 px-6 py-2 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-200 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => void submitTypedResponse()}
                  disabled={
                    !typedResponse.trim() ||
                    !canPayForFeedback ||
                    isEvaluating ||
                    isStartingSession ||
                    !currentItem
                  }
                >
                  <span className="flex items-center gap-2">
                    {isEvaluating && <Spinner size="sm" tone="slate" />}
                    {isEvaluating
                      ? t("practice.evaluating")
                      : usingStudioCredits
                        ? t("credits.submitTyped", { amount: creditLabel })
                        : t("practice.typed.submit")}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-3">
                {practice.recordingState !== "recording" ? (
                  <button
                    className="rounded-full bg-teal-400 px-6 py-2 text-sm font-semibold text-slate-950"
                    onClick={startRecording}
                    disabled={!canStartRecording}
                  >
                    <span className="flex items-center gap-2">
                      {transcriptionStatus === "transcribing" && (
                        <Spinner size="sm" tone="slate" />
                      )}
                      {transcriptionStatus === "transcribing"
                        ? t("practice.status.transcribing")
                        : t("practice.startRecording")}
                    </span>
                  </button>
                ) : (
                  <button
                    className="rounded-full bg-rose-400 px-6 py-2 text-sm font-semibold text-slate-950"
                    onClick={stopRecording}
                  >
                    {t("practice.stopRecording")}
                  </button>
                )}
                <button
                  className="rounded-full border border-white/20 px-6 py-2 text-sm"
                  onClick={() => void runEvaluation()}
                  disabled={
                    !practice.audioBlobRef ||
                    !canPayForFeedback ||
                    !currentItem ||
                    isPracticeTransitionLocked
                  }
                >
                  <span className="flex items-center gap-2">
                    {isEvaluating && <Spinner size="sm" tone="slate" />}
                    {isEvaluating
                      ? t("practice.evaluating")
                      : usingStudioCredits
                        ? t("credits.submitAudio", { amount: creditLabel })
                        : transcriptionStatus === "error"
                          ? t("practice.retryTranscription")
                          : t("practice.runEvaluation")}
                  </span>
                </button>
              </div>
            )}
            {!usingStudioCredits &&
              currentItem &&
              !isPracticeTransitionLocked &&
              (transcriptionFailed && practice.audioBlobRef ? (
                <div
                  role="status"
                  className="practice-connect practice-recovery"
                >
                  <p>{t("rehearse.audioKept")}</p>
                  <button
                    type="button"
                    onClick={() => void runEvaluation(true)}
                  >
                    {t("rehearse.transcriptOnly")}
                  </button>
                </div>
              ) : retryFeedback &&
                (responseInputMode === "typed" || practice.audioBlobRef) ? (
                <div
                  role="status"
                  className="practice-connect practice-recovery"
                >
                  <p>
                    {t(
                      responseInputMode === "typed"
                        ? "rehearse.draftKept"
                        : "rehearse.transcriptKept",
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={
                      responseInputMode === "typed" && !typedResponse.trim()
                    }
                    onClick={() =>
                      void (responseInputMode === "typed"
                        ? submitTypedResponse()
                        : runEvaluation())
                    }
                  >
                    {t("rehearse.retryFeedback")}
                  </button>
                </div>
              ) : null)}
            {evaluationStatus === "evaluating" && (
              <p className="studio-guidance" role="status">
                {t("studio.practice.wait")}
              </p>
            )}
            {(transcriptionStatus === "transcribing" ||
              evaluationStatus === "evaluating" ||
              evaluationStatus === "error") && (
              <div className="mt-3 flex flex-wrap gap-2 text-[10px] uppercase tracking-[0.2em]">
                {transcriptionStatus === "transcribing" && (
                  <StatusPill
                    label={t("practice.status.transcribing")}
                    showSpinner
                  />
                )}
                {evaluationStatus === "evaluating" && (
                  <StatusPill
                    label={t("practice.status.evaluationRunning")}
                    tone="warning"
                    showSpinner
                    spinnerTone="amber"
                  />
                )}
                {evaluationStatus === "error" && (
                  <StatusPill
                    label={t("practice.status.evaluationIssue")}
                    tone="danger"
                  />
                )}
              </div>
            )}
            {responseInputMode === "spoken" && practice.audioBlobRef && (
              <audio
                className="audio-player mt-4 w-full"
                controls
                src={practice.audioBlobRef}
              />
            )}
            <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/50 p-4 shadow-[0_0_30px_rgba(15,23,42,0.2)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-400">
                    {t("practice.transcriptTitle")}
                  </p>
                  {transcriptionStatus === "transcribing" && (
                    <StatusPill
                      label={t("practice.status.transcribing")}
                      showSpinner
                    />
                  )}
                  {transcriptionStatus === "error" && (
                    <StatusPill
                      label={t("practice.status.issue")}
                      tone="danger"
                    />
                  )}
                  {evaluationStatus === "evaluating" && (
                    <StatusPill
                      label={t("practice.evaluating")}
                      tone="warning"
                      showSpinner
                      spinnerTone="amber"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="rounded-full border border-white/20 px-3 py-1 text-xs text-slate-200 transition hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() =>
                      practice.transcript &&
                      navigator.clipboard.writeText(practice.transcript)
                    }
                    disabled={!practice.transcript}
                  >
                    {t("practice.copyTranscript")}
                  </button>
                  <button
                    type="button"
                    className="rounded-full border border-white/20 px-3 py-1 text-xs text-slate-200 transition hover:border-white/40"
                    onClick={() => setTranscriptExpanded((prev) => !prev)}
                  >
                    {transcriptExpanded
                      ? t("practice.hideTranscript")
                      : t("practice.showTranscript")}
                  </button>
                </div>
              </div>
              {transcriptionError && (
                <p role="alert" className="mt-3 text-xs text-rose-300">
                  {transcriptionError}
                </p>
              )}
              {transcriptExpanded && (
                <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/40 p-3 text-sm text-slate-200">
                  <p className="whitespace-pre-wrap">
                    {practice.transcript ?? t("practice.transcriptPlaceholder")}
                  </p>
                </div>
              )}
              {requestId && (
                <p className="mt-3 text-xs font-light text-slate-400">
                  {t("practice.requestId", { id: requestId })}
                </p>
              )}
            </div>
            {micErrorMessage && (
              <p className="mt-3 text-sm font-light text-rose-300">
                {micErrorMessage}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm font-light text-rose-300">{error}</p>
            )}
          </div>
          {practice.evaluation && (
            <div className="studio-card studio-feedback p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {t("practice.coachFeedback")}
                </h3>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] ${scoreTone(
                    practice.evaluation.overall.score,
                  )}`}
                >
                  {t("practice.overallScoreValue", {
                    score: practice.evaluation.overall.score,
                  })}
                </span>
              </div>
              <p className="mt-3 text-sm text-slate-300">
                {practice.evaluation.overall.summary_feedback}
              </p>
              <p className="mt-5 text-sm font-semibold text-teal-100">
                {t("studio.practice.next")}
              </p>
              <ol className="studio-next">
                {practice.evaluation.overall.what_to_improve_next.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ol>
              <PracticeTarget
                options={feedbackOptions}
                value={targetId}
                change={chooseTarget}
              />
              <div className="mt-5 border-t border-white/10 pt-4 text-xs text-slate-300">
                <p>
                  {scoreTrust === "local_unverified"
                    ? t("studio.practice.local")
                    : t("studio.practice.cloud")}
                </p>
                {practice.scoringProvider && (
                  <p className="mt-1 break-all">
                    {t("studio.practice.evaluator", {
                      model: practice.scoringProvider.model,
                    })}
                  </p>
                )}
              </div>
              {typeof nextDifficulty === "number" && (
                <p className="mt-3 text-xs text-slate-400">
                  {t("practice.recommendedDifficulty", {
                    difficulty: nextDifficulty,
                  })}
                </p>
              )}
              <button
                type="button"
                className="mt-4 rounded-full border border-white/20 px-4 py-2 text-sm"
                onClick={handleNextExample}
                disabled={
                  practice.currentIndex + 1 >= practice.sessionItems.length ||
                  isPracticeTransitionLocked
                }
              >
                {practiceMode === "real_time"
                  ? t("practice.nextPatientTurn")
                  : t("practice.nextExample")}
              </button>
            </div>
          )}
          {(responseErrors?.length ?? 0) > 0 && (
            <div className="rounded-3xl border border-rose-400/30 bg-rose-500/10 p-6">
              <h3 className="text-lg font-semibold text-rose-100">
                {t("practice.snagTitle")}
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-rose-100">
                {responseErrors?.map((entry, index) => (
                  <li key={`${entry.stage}-${index}`}>
                    <span className="font-semibold uppercase text-xs">
                      {entry.stage}
                    </span>
                    : {entry.message}
                  </li>
                ))}
              </ul>
              {requestId && (
                <p className="mt-3 text-xs text-rose-100/80">
                  {t("practice.requestId", { id: requestId })}
                </p>
              )}
            </div>
          )}
        </PatientInteraction>
      </PracticeColumns>

      {practice.evaluation && (
        <section
          id="practice-scoring-matrix"
          className="rounded-3xl border border-white/10 bg-slate-900/40 p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="text-lg font-semibold">
              {t("practice.scoringTitle")}
            </h3>
            {scoreTrust === "local_unverified" && (
              <span className="rounded-full border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-100">
                {t("practice.localScoreBadge")}
              </span>
            )}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {practice.evaluation.criterion_scores.map((score) => {
              const criterion = criterionMap.get(score.criterion_id);
              return (
                <div
                  key={score.criterion_id}
                  className="rounded-2xl border border-white/10 p-4"
                >
                  <p className="text-sm font-semibold">
                    {criterion?.label ??
                      t("practice.criterionLabel", { id: score.criterion_id })}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {t("practice.scoreLabel", { score: score.score })}
                  </p>
                  <p className="mt-2 text-sm text-slate-200">
                    {score.rationale_short}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <OpenAiAccessDialog
        issue={openAiAccessIssue}
        onClose={() => setOpenAiAccessIssue(null)}
      />
      <DeleteSessionConfirmDialog
        open={Boolean(pendingDeleteSessionId)}
        sessionLabel={
          pendingDeleteSession
            ? t("minigameUi.sessionCode", {
                code: pendingDeleteSession.id.slice(0, 6).toUpperCase(),
              })
            : undefined
        }
        onConfirm={confirmDeleteSession}
        onCancel={() => setPendingDeleteSessionId(null)}
      />
    </div>
  );
};
