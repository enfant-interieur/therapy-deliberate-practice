import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { resolveSetupGateway } from "../inference/setup";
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

type Screen = "choose" | "options" | "key" | "local";
type SetupIssue =
  | "save"
  | "rejected"
  | "rate_limited"
  | "models_unavailable"
  | "unavailable"
  | "gateway"
  | "pairing"
  | "origin";

type Props = {
  settings: UserSettings;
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

export const AiSetupModal = ({ settings, onClose, onComplete }: Props) => {
  const { t } = useTranslation();
  const [screen, setScreen] = useState<Screen>("choose");
  const [screenOrigin, setScreenOrigin] = useState<"choose" | "options">(
    "choose",
  );
  const [credential, setCredential] = useState("");
  const [localOrigin, setLocalOrigin] = useState(() =>
    getInitialGateway(settings),
  );
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<SetupIssue | null>(null);
  const [updateSettings] = useUpdateMeSettingsMutation();
  const activeRequest = useRef<AbortController | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const hintId = useId();
  const inputId = useId();
  const addressId = useId();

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

  const showScreen = (next: Screen) => {
    if (next === "key" || next === "local") {
      setScreenOrigin(screen === "options" ? "options" : "choose");
    }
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
    } catch {
      if (!controller.signal.aborted) setIssue("save");
    } finally {
      activeRequest.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const useCloud = () =>
    void connect(() => updateSettings({ aiMode: "openai_only" }).unwrap());

  const useCredits = () =>
    void connect(() =>
      updateSettings({ aiMode: STUDIO_CREDITS_MODE }).unwrap(),
    );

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

  const prefersLocal = settings.aiMode === "local_only";
  const hasCloud = settings.hasOpenAiKey;
  const mainMode = prefersLocal
    ? "local"
    : settings.studioCreditsAvailable && !settings.hasPersonalOpenAiKey
      ? "credits"
      : hasCloud
        ? "cloud"
        : "key";
  const cloudAction = settings.hasPersonalOpenAiKey
    ? t("aiSetup.choose.savedKey")
    : t("aiSetup.choose.studio");
  const title =
    screen === "choose"
      ? t("aiSetup.choose.title")
      : t(`aiSetup.${screen}.title`);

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
            {title}
          </h2>
          <p id={hintId}>
            {screen === "choose"
              ? t(`aiSetup.choose.${mainMode}Description`)
              : t(`aiSetup.${screen}.description`)}
          </p>
        </header>

        {issue && (
          <p className="ai-setup-error" role="alert">
            {t(`aiSetup.error.${issue}`)}
          </p>
        )}

        {screen === "choose" && (
          <div className="ai-setup-actions">
            {mainMode === "credits" || mainMode === "cloud" ? (
              <button
                type="button"
                className="ai-setup-primary"
                onClick={mainMode === "credits" ? useCredits : useCloud}
                disabled={busy}
              >
                {busy
                  ? t("aiSetup.working")
                  : mainMode === "credits"
                    ? t("credits.setupAction")
                    : cloudAction}
              </button>
            ) : (
              <button
                type="button"
                className="ai-setup-primary"
                onClick={() => showScreen(mainMode)}
              >
                {t(`aiSetup.choose.${mainMode}`)}
              </button>
            )}
            <div className="ai-setup-secondary">
              <button
                type="button"
                onClick={() => showScreen("options")}
                disabled={busy}
              >
                {t("aiSetup.choose.otherOptions")}
              </button>
              <button type="button" onClick={close} disabled={busy}>
                {t("aiSetup.skip")}
              </button>
            </div>
          </div>
        )}

        {screen === "options" && (
          <>
            <div className="ai-setup-options">
              {settings.studioCreditsAvailable && mainMode !== "credits" && (
                <button type="button" onClick={useCredits} disabled={busy}>
                  <strong>{t("credits.setupAction")}</strong>
                  <small>{t("aiSetup.choose.creditsDescription")}</small>
                </button>
              )}
              {prefersLocal && hasCloud && (
                <button type="button" onClick={useCloud} disabled={busy}>
                  <strong>{busy ? t("aiSetup.working") : cloudAction}</strong>
                  <small>{t("aiSetup.choose.cloudDescription")}</small>
                </button>
              )}
              <button
                type="button"
                onClick={() => showScreen("key")}
                disabled={busy}
              >
                <strong>{t("aiSetup.options.key")}</strong>
                <small>{t("aiSetup.options.keyDetail")}</small>
              </button>
              <button
                type="button"
                onClick={() => showScreen("local")}
                disabled={busy}
              >
                <strong>{t("aiSetup.options.local")}</strong>
                <small>{t("aiSetup.options.localDetail")}</small>
              </button>
            </div>
            <details className="ai-setup-details">
              <summary>{t("aiSetup.options.accountLinking")}</summary>
              <ul>
                <li>{t("aiSetup.options.chatgpt")}</li>
                <li>{t("aiSetup.options.claude")}</li>
                <li>{t("aiSetup.options.mistral")}</li>
              </ul>
            </details>
            <button
              type="button"
              className="ai-setup-back"
              onClick={() => showScreen("choose")}
              disabled={busy}
            >
              {t("aiSetup.back")}
            </button>
          </>
        )}

        {(screen === "key" || screen === "local") && (
          <form
            className="ai-setup-form"
            onSubmit={screen === "key" ? connectKey : connectLocal}
          >
            <label htmlFor={inputId}>
              {t(
                screen === "key" ? "aiSetup.key.label" : "aiSetup.local.label",
              )}
            </label>
            <input
              id={inputId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              required
              minLength={screen === "key" ? 20 : 32}
              maxLength={512}
              value={credential}
              onChange={(event) => {
                setCredential(event.target.value);
                setIssue(null);
              }}
              disabled={busy}
            />
            {screen === "local" && (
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
            )}
            <button type="submit" className="ai-setup-primary" disabled={busy}>
              {busy ? t("aiSetup.working") : t(`aiSetup.${screen}.connect`)}
            </button>
            <div className="ai-setup-secondary">
              <button
                type="button"
                onClick={() => showScreen(screenOrigin)}
                disabled={busy}
              >
                {t("aiSetup.back")}
              </button>
              {screen === "key" ? (
                <a
                  href="https://platform.openai.com/api-keys"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("aiSetup.key.create")}
                </a>
              ) : (
                <a href="/help/local-suite" target="_blank" rel="noreferrer">
                  {t("aiSetup.local.install")}
                </a>
              )}
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
};
