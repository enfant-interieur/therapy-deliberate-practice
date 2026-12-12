import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useLocation } from "react-router-dom";
import { ExerciseDestination } from "./ExerciseDestination";
import { useTranslation } from "react-i18next";
import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { canBuyStudioCredits, resolveSetupGateway } from "../inference/setup";
import {
  checkLocalRuntimeHealth,
  getLocalRuntimeDetails,
  isLocalRuntimePairingError,
  loadLocalRuntimePairingKey,
  normalizeLocalRuntimeBaseUrl,
  removeLocalRuntimePairingKey,
  saveLocalRuntimePairingKey,
} from "../localRuntime/client";
import { useUpdateMeSettingsMutation, type UserSettings } from "../store/api";
import { StudioArtwork } from "./StudioArtwork";
import "./AiSetupModal.css";

type Screen = "choose" | "key" | "local";
type SetupIssue =
  | "save"
  | "connectionChanged"
  | "rejected"
  | "rate_limited"
  | "models_unavailable"
  | "unavailable"
  | "gateway"
  | "pairing"
  | "origin";

type Props = {
  settings: UserSettings;
  resumeLocal?: boolean;
  onClose: () => void;
  onComplete: (settings: UserSettings) => void;
};

const getInitialGateway = (settings: UserSettings) => {
  try {
    return resolveSetupGateway(settings);
  } catch {
    return settings.localAiBaseUrl || "http://127.0.0.1:8484";
  }
};

const getKeyIssue = (code: unknown): SetupIssue => {
  switch (code) {
    case "rejected":
    case "rate_limited":
    case "models_unavailable":
    case "unavailable":
      return code;
    default:
      return "save";
  }
};

export const AiSetupModal = ({
  settings,
  resumeLocal,
  onClose,
  onComplete,
}: Props) => {
  const { t } = useTranslation();
  const location = useLocation();
  const [screen, setScreen] = useState<Screen>(
    resumeLocal ? "local" : "choose",
  );
  const [localReturn, setLocalReturn] = useState<"choose" | "key">("choose");
  const [replacingKey, setReplacingKey] = useState(false);
  const [credential, setCredential] = useState("");
  const [localOrigin, setLocalOrigin] = useState(() =>
    getInitialGateway(settings),
  );
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<SetupIssue | null>(null);
  const [updateSettings] = useUpdateMeSettingsMutation();
  const activeRequest = useRef<AbortController | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const inputId = useId();
  const addressId = useId();
  const studioDescriptionId = useId();
  const customDescriptionId = useId();

  const close = () => {
    if (!activeRequest.current) onClose();
  };
  const { dialogRef, titleId } = useAccessibleDialog<HTMLDialogElement>(
    true,
    close,
  );

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      activeRequest.current?.abort();
      dialog?.close();
    };
  }, [dialogRef]);

  useLayoutEffect(() => {
    dialogRef.current?.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, [dialogRef, screen]);

  useLayoutEffect(() => {
    if (screen === "key" && replacingKey) keyInputRef.current?.focus();
  }, [replacingKey, screen]);

  const showScreen = (next: Screen) => {
    if (next === "local") setLocalReturn(screen === "key" ? "key" : "choose");
    if (next === "choose") setReplacingKey(false);
    setIssue(null);
    setCredential("");
    setScreen(next);
  };

  const connect = async (
    operation: (signal: AbortSignal) => Promise<UserSettings | SetupIssue>,
  ) => {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setIssue(null);
    try {
      const outcome = await operation(controller.signal);
      if (controller.signal.aborted) return;
      if (typeof outcome === "string") setIssue(outcome);
      else onComplete(outcome);
    } catch (error) {
      if (!controller.signal.aborted) {
        const status =
          error && typeof error === "object" && "status" in error
            ? error.status
            : undefined;
        setIssue(status === 409 ? "connectionChanged" : "save");
      }
    } finally {
      activeRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const studioAccess = canBuyStudioCredits(settings)
    ? "prepaid"
    : settings.hasServerOpenAiKey && !settings.hasPersonalOpenAiKey
      ? "shared"
      : "unavailable";
  const studioTitle = t(
    studioAccess === "shared"
      ? "aiSetup.choose.sharedTitle"
      : "aiSetup.choose.studio",
  );

  const useStudio = () => {
    if (studioAccess === "unavailable") return;
    void connect(() =>
      updateSettings(
        studioAccess === "prepaid"
          ? { aiMode: STUDIO_CREDITS_MODE }
          : { aiMode: "openai_only", openAiKeySource: "studio" },
      ).unwrap(),
    );
  };

  const useSavedKey = () => {
    void connect(() =>
      updateSettings({
        aiMode: "openai_only",
        openAiKeySource: "personal",
      }).unwrap(),
    );
  };

  const connectKey = (event: FormEvent) => {
    event.preventDefault();
    void connect(async (signal) => {
      const openaiApiKey = credential.trim();
      if (!openaiApiKey.startsWith("sk-") || openaiApiKey.length < 20)
        return "rejected";
      const response = await fetch("/api/v1/me/openai-key/connect", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ openaiApiKey }),
        redirect: "error",
        signal,
      });
      if (response.status === 429) return "rate_limited";
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          code?: unknown;
        };
        return getKeyIssue(body.code);
      }
      const connected = (await response.json()) as UserSettings;
      return connected.aiMode === "openai_only" &&
        connected.hasPersonalOpenAiKey
        ? connected
        : "save";
    });
  };

  const connectLocal = (event: FormEvent) => {
    event.preventDefault();
    void connect(async (signal) => {
      let origin: string;
      try {
        origin = normalizeLocalRuntimeBaseUrl(localOrigin);
      } catch {
        return "origin";
      }
      const pairingKey = credential.trim();
      if (pairingKey.length < 32) return "pairing";
      try {
        const health = await checkLocalRuntimeHealth(origin);
        if (health.status !== "ready") return "gateway";
        signal.throwIfAborted();
        const details = await getLocalRuntimeDetails(origin, pairingKey);
        if (details.status !== "ready") return "gateway";
      } catch (error) {
        return isLocalRuntimePairingError(error) ? "pairing" : "gateway";
      }
      signal.throwIfAborted();
      const previousKey = loadLocalRuntimePairingKey(origin);
      saveLocalRuntimePairingKey(origin, pairingKey);
      try {
        return await updateSettings({
          aiMode: "local_only",
          localAiBaseUrl: origin,
        }).unwrap();
      } catch (error) {
        if (loadLocalRuntimePairingKey(origin) === pairingKey) {
          if (previousKey) saveLocalRuntimePairingKey(origin, previousKey);
          else removeLocalRuntimePairingKey(origin);
        }
        throw error;
      }
    });
  };

  const keyIsSaved = Boolean(settings.hasPersonalOpenAiKey && !replacingKey);
  const studioDescription = t(`aiSetup.choose.${studioAccess}`);

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={hintId}
      className="ai-setup-dialog"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      {screen === "choose" && (
        <StudioArtwork
          scene="horizon"
          className="ai-setup-art"
          sizes="(min-width: 650px) 600px, calc(100vw - 32px)"
        />
      )}
      <div className="ai-setup-content">
        {screen !== "choose" && (
          <button
            type="button"
            className="ai-setup-close"
            aria-label={t("aiSetup.close")}
            onClick={close}
            disabled={busy}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
        <header className="ai-setup-heading">
          <h2 ref={titleRef} id={titleId} tabIndex={-1} data-dialog-autofocus>
            {t(`aiSetup.${screen}.title`)}
          </h2>
          <p id={hintId}>{t(`aiSetup.${screen}.description`)}</p>
        </header>

        <ExerciseDestination destination={location.pathname} inDialog />
        {issue && (
          <p className="ai-setup-error" role="alert">
            {t(`aiSetup.error.${issue}`)}
          </p>
        )}

        {screen === "choose" && (
          <>
            <div className="ai-setup-paths">
              {studioAccess === "unavailable" ? (
                <div className="ai-setup-path ai-setup-path--unavailable">
                  <strong>{t("aiSetup.choose.studio")}</strong>
                  <span>{studioDescription}</span>
                </div>
              ) : (
                <button
                  type="button"
                  className="ai-setup-path ai-setup-path--primary"
                  aria-label={studioTitle}
                  aria-describedby={studioDescriptionId}
                  onClick={useStudio}
                  disabled={busy}
                >
                  <strong>{busy ? t("aiSetup.working") : studioTitle}</strong>
                  <span id={studioDescriptionId}>{studioDescription}</span>
                </button>
              )}
              <button
                type="button"
                className={
                  studioAccess === "unavailable"
                    ? "ai-setup-path ai-setup-path--primary"
                    : "ai-setup-path"
                }
                aria-label={t("aiSetup.choose.custom")}
                aria-describedby={customDescriptionId}
                onClick={() => showScreen("key")}
                disabled={busy}
              >
                <strong>{t("aiSetup.choose.custom")}</strong>
                <span id={customDescriptionId}>
                  {t("aiSetup.choose.customDetail")}
                </span>
              </button>
            </div>
            <div className="ai-setup-choice-footer">
              <p>{t("firstPractice.browse")}</p>
              <button
                type="button"
                className="ai-setup-back"
                onClick={close}
                disabled={busy}
              >
                {t("aiSetup.skip")}
              </button>
            </div>
          </>
        )}

        {screen === "key" && (
          <>
            {keyIsSaved ? (
              <div className="ai-setup-form">
                <button
                  type="button"
                  className="ai-setup-primary"
                  onClick={useSavedKey}
                  disabled={busy}
                >
                  {busy ? t("aiSetup.working") : t("aiSetup.key.saved")}
                </button>
                <button
                  type="button"
                  className="ai-setup-back"
                  disabled={busy}
                  onClick={() => {
                    setIssue(null);
                    setReplacingKey(true);
                  }}
                >
                  {t("aiSetup.key.replace")}
                </button>
              </div>
            ) : (
              <form className="ai-setup-form" onSubmit={connectKey}>
                <div className="ai-setup-key-label">
                  <label htmlFor={inputId}>{t("aiSetup.key.label")}</label>
                  <a
                    href="https://platform.openai.com/api-keys"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("aiSetup.key.create")}
                  </a>
                </div>
                <input
                  ref={keyInputRef}
                  id={inputId}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  minLength={20}
                  maxLength={512}
                  value={credential}
                  onChange={(event) => {
                    setCredential(event.target.value);
                    setIssue(null);
                  }}
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="ai-setup-primary"
                  disabled={busy}
                >
                  {busy ? t("aiSetup.working") : t("aiSetup.key.connect")}
                </button>
              </form>
            )}
            <div className="ai-setup-secondary ai-setup-screen-footer">
              <button
                type="button"
                onClick={() => showScreen("choose")}
                disabled={busy}
              >
                {t("aiSetup.back")}
              </button>
              <button
                type="button"
                onClick={() => showScreen("local")}
                disabled={busy}
              >
                {t("aiSetup.key.desktop")}
              </button>
            </div>
            <details className="ai-setup-details">
              <summary>{t("aiSetup.key.chatgpt")}</summary>
              <p>{t("aiSetup.key.chatgptDetail")}</p>
              <p>
                <a
                  className="ai-setup-help-link"
                  href="https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("aiSetup.key.creditEligibility")}
                </a>
              </p>
            </details>
          </>
        )}

        {screen === "local" && (
          <form className="ai-setup-form" onSubmit={connectLocal}>
            <label htmlFor={inputId}>{t("aiSetup.local.label")}</label>
            <input
              id={inputId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              required
              minLength={32}
              maxLength={512}
              value={credential}
              onChange={(event) => {
                setCredential(event.target.value);
                setIssue(null);
              }}
              disabled={busy}
            />
            <details className="ai-setup-details">
              <summary>{t("aiSetup.local.advanced")}</summary>
              <label htmlFor={addressId}>{t("aiSetup.local.address")}</label>
              <input
                id={addressId}
                type="url"
                value={localOrigin}
                onChange={(event) => setLocalOrigin(event.target.value)}
                disabled={busy}
              />
              <p>{t("aiSetup.local.patientVoice")}</p>
            </details>
            <button type="submit" className="ai-setup-primary" disabled={busy}>
              {busy ? t("aiSetup.working") : t("aiSetup.local.connect")}
            </button>
            <div className="ai-setup-secondary">
              <button
                type="button"
                onClick={() => showScreen(localReturn)}
                disabled={busy}
              >
                {t("aiSetup.back")}
              </button>
              <a href="/help/local-suite" target="_blank" rel="noreferrer">
                {t("aiSetup.local.install")}
              </a>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
};
