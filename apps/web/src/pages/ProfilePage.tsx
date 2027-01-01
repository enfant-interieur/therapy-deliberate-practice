import { useActivity } from "../progress/activity";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { signOut } from "../auth/client";
import { useAppSelector } from "../store/hooks";
import { PortraitPicker } from "../components/profile/PortraitPicker";
import { AccountSecurity } from "../components/profile/AccountSecurity";
import {
  type UserProfile,
  useGetMeQuery,
  useGetPersonalProfileQuery,
  useUpdateMeProfileMutation,
} from "../store/api";
import { ProfileInsightsSection } from "../components/profile/ProfileInsightsSection";

const ReloadProfile = ({
  message,
  reload,
}: {
  message: string;
  reload?: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-4" role="alert">
      <p className="text-sm text-rose-300">{message}</p>
      <button
        type="button"
        className="studio-secondary"
        onClick={reload ?? (() => window.location.reload())}
      >
        {t("profile.reload")}
      </button>
    </div>
  );
};

export const ProfilePage = () => {
  const { t } = useTranslation();
  const owner = useAppSelector((state) => state.auth.userId);
  const {
    currentData: data,
    isFetching,
    error,
    refetch,
  } = useGetMeQuery(owner ?? "", { skip: !owner });
  const changed =
    (data && data.id !== owner) ||
    (error && "status" in error && [401, 403].includes(Number(error.status)));
  if (changed || !data) {
    return (
      <header className="space-y-4">
        <h1 className="studio-heading text-4xl">{t("profile.title")}</h1>
        {!error && !data ? (
          <p role="status">{t("profile.loading")}</p>
        ) : (
          <ReloadProfile
            message={t(changed ? "profile.accountChanged" : "profile.error")}
          />
        )}
      </header>
    );
  }
  // A connection failure during a portrait refresh must not unmount a pending draft.
  return (
    <ProfileEditor
      key={owner}
      data={data}
      refreshing={isFetching}
      retry={error ? () => void refetch() : undefined}
    />
  );
};

const ProfileEditor = ({
  data,
  refreshing,
  retry,
}: {
  data: UserProfile;
  refreshing: boolean;
  retry?: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const earn = useActivity();
  const {
    currentData: analyticsResponse,
    isFetching: isInsightsLoading,
    isError: insightsError,
    refetch: refreshInsights,
  } = useGetPersonalProfileQuery(data.id);
  const [updateProfile, updateState] = useUpdateMeProfileMutation();
  // Keep the exact server values this draft started with, even if a portrait
  // change triggers a background refresh of the profile.
  const [saved, setSaved] = useState(() => ({
    displayName: data.display_name,
    bio: data.bio ?? null,
    isPublicProfile: Boolean(data.is_profile_public),
  }));
  const [displayName, setDisplayName] = useState(saved.displayName);
  const [bio, setBio] = useState(saved.bio ?? "");
  const [isProfilePublic, setIsProfilePublic] = useState(saved.isPublicProfile);
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "copied" | "error">(
    "idle",
  );
  const copyTimeoutRef = useRef<number | null>(null);

  const savedVisibility = saved.isPublicProfile;
  const dirty =
    saved.displayName !== displayName ||
    (saved.bio ?? "") !== bio ||
    savedVisibility !== isProfilePublic;
  const error = updateState.error;
  const status = error && "status" in error ? error.status : undefined;
  const blocked = status === 401 || status === 403;
  const conflict =
    status === 409 ||
    (!refreshing &&
      (data.display_name !== saved.displayName ||
        (data.bio ?? null) !== saved.bio ||
        Boolean(data.is_profile_public) !== savedVisibility));
  const locked = updateState.isLoading || conflict || blocked;
  const canSave = !locked && !refreshing && !retry;

  useEffect(
    () => () => {
      if (copyTimeoutRef.current) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    },
    [],
  );

  const [logoutFailed, setLogoutFailed] = useState(false);
  const handleLogout = async () => {
    setLogoutFailed(false);
    try {
      await signOut();
    } catch {
      setLogoutFailed(true);
    }
  };

  const handleProfileSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;
    const result = await updateProfile({
      owner: data.id,
      expected: saved,
      displayName: displayName.trim(),
      bio: bio.trim() || null,
      ...(isProfilePublic !== savedVisibility
        ? { isPublicProfile: isProfilePublic }
        : {}),
    });
    if (!result.data) return;
    const next = result.data;
    earn("profile");
    setSaved({
      displayName: next.display_name,
      bio: next.bio,
      isPublicProfile: next.is_profile_public,
    });
    setDisplayName(next.display_name);
    setBio(next.bio ?? "");
    setIsProfilePublic(next.is_profile_public);
  };

  const publicProfileUrl = useMemo(() => {
    if (blocked || conflict || !savedVisibility || !data.is_profile_public)
      return null;
    if (typeof window === "undefined") return null;
    return `${window.location.origin}/profiles/${encodeURIComponent(data.id)}`;
  }, [blocked, conflict, savedVisibility, data.id, data.is_profile_public]);

  const handleCopyLink = async () => {
    if (!publicProfileUrl) return;
    try {
      if (!navigator.clipboard) {
        throw new Error("clipboard_unavailable");
      }
      await navigator.clipboard.writeText(publicProfileUrl);
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("error");
    }
    if (copyTimeoutRef.current) {
      window.clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = window.setTimeout(
      () => setCopyFeedback("idle"),
      2400,
    );
  };

  const privacyToggleLabel = isProfilePublic
    ? t("profile.privacy.toggleOn")
    : t("profile.privacy.toggleOff");

  if (blocked)
    return (
      <header className="space-y-4">
        <h1 className="studio-heading text-4xl">{t("profile.title")}</h1>
        <ReloadProfile message={t("profile.accountChanged")} />
      </header>
    );

  return (
    <div className="space-y-8">
      <PortraitPicker current={data.portrait} name={saved.displayName} />
      <section className="studio-card p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="studio-heading text-3xl">
              {t("profile.profileTitle")}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {t("profile.profileSubtitle")}
            </p>
          </div>
          {updateState.isSuccess && !dirty && !conflict && (
            <span className="rounded-full border border-teal-400/40 bg-teal-400/10 px-3 py-1 text-xs font-semibold text-teal-200">
              {t("profile.profileSaved")}
            </span>
          )}
        </div>
        <form
          className="mt-6 grid gap-6 md:grid-cols-2"
          onSubmit={handleProfileSubmit}
        >
          <label className="block text-sm text-slate-200">
            <span className="text-sm font-semibold">
              {t("profile.displayNameLabel")}
            </span>
            <input
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-400/30"
              readOnly={locked}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={t("profile.displayNamePlaceholder")}
              maxLength={40}
              required
            />
          </label>
          <label className="block text-sm text-slate-200">
            <span className="text-sm font-semibold">
              {t("profile.bioLabel")}
            </span>
            <textarea
              className="mt-2 min-h-[96px] w-full resize-y rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-400/30"
              readOnly={locked}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder={t("profile.bioPlaceholder")}
              maxLength={160}
            />
          </label>
          <div className="md:col-span-2 rounded-2xl border border-white/10 bg-gradient-to-r from-slate-950 via-slate-900/80 to-slate-950 p-5 shadow-[0_25px_80px_-60px_rgba(15,23,42,0.9)]">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm font-semibold text-white">
                  {t("profile.privacy.title")}
                </p>
                <p className="mt-1 text-sm text-slate-300">
                  {t("profile.privacy.subtitle")}
                </p>
              </div>
              <button
                type="button"
                disabled={locked}
                role="switch"
                aria-checked={isProfilePublic}
                aria-label={t("profile.privacy.ariaLabel")}
                onClick={() => setIsProfilePublic((prev) => !prev)}
                className={`inline-flex items-center rounded-full border px-2 py-1 transition ${
                  isProfilePublic
                    ? "border-teal-400/70 bg-teal-400/10"
                    : "border-white/10 bg-white/5"
                }`}
              >
                <span
                  className={`relative inline-flex h-9 w-16 items-center rounded-full transition ${
                    isProfilePublic ? "bg-teal-500/80" : "bg-slate-800/80"
                  }`}
                >
                  <span
                    className={`h-7 w-7 rounded-full bg-white text-sm font-semibold text-slate-900 shadow transition ${
                      isProfilePublic ? "translate-x-8" : "translate-x-1"
                    }`}
                  />
                </span>
                <span className="ml-3 text-xs font-semibold uppercase tracking-[0.2em] text-slate-200">
                  {privacyToggleLabel}
                </span>
              </button>
            </div>
            {conflict || retry ? (
              <div className="mt-3">
                <ReloadProfile
                  message={t(
                    conflict ? "profile.conflict" : "profile.refreshError",
                  )}
                  reload={conflict ? undefined : retry}
                />
              </div>
            ) : (
              <>
                <p className="mt-3 text-xs text-slate-400">
                  {savedVisibility
                    ? t("profile.privacy.helperOn")
                    : t("profile.privacy.helperOff")}
                </p>
                {isProfilePublic && publicProfileUrl ? (
                  <div className="mt-4 space-y-2">
                    <p className="text-xs uppercase tracking-[0.3em] text-slate-400">
                      {t("profile.privacy.linkLabel")}
                    </p>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1 break-all rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-white">
                        {publicProfileUrl}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="rounded-full border border-teal-400/40 px-5 py-2 text-sm font-semibold text-teal-200 transition hover:border-teal-300/70"
                      >
                        {copyFeedback === "copied"
                          ? t("profile.privacy.copied")
                          : copyFeedback === "error"
                            ? t("profile.privacy.copyError")
                            : t("profile.privacy.copyLink")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 rounded-2xl border border-white/5 bg-slate-950/40 px-4 py-3 text-xs text-slate-400">
                    {t(
                      isProfilePublic !== savedVisibility
                        ? "profile.privacy.unsaved"
                        : "profile.privacy.privateHint",
                    )}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <button
              className="studio-primary"
              type="submit"
              disabled={!canSave}
            >
              {updateState.isLoading
                ? t("profile.profileSaving")
                : t("profile.profileSave")}
            </button>
            {updateState.isError && !conflict && (
              <span role="alert" className="text-sm text-rose-300">
                {t("profile.profileError")}
              </span>
            )}
          </div>
        </form>
      </section>
      <details className="studio-card profile-account">
        <summary>{t("profile.accountDetails")}</summary>
        <dl>
          <div>
            <dt>{t("profile.identity")}</dt>
            <dd>{data.email ?? t("profile.emailUnavailable")}</dd>
            <dd>{t("profile.userIdLabel", { id: data.id })}</dd>
          </div>
          <div>
            <dt>{t("profile.accountCreated")}</dt>
            <dd>
              {data.created_at
                ? new Date(data.created_at).toLocaleString(i18n.language)
                : t("profile.unknown")}
            </dd>
            <dd>
              {t("profile.openAiKeyLabel", {
                status: data.hasOpenAiKey
                  ? t("profile.openAiKeyConnected")
                  : t("profile.openAiKeyNotConnected"),
              })}
            </dd>
          </div>
        </dl>
      </details>
      <AccountSecurity />
      <ProfileInsightsSection
        insights={analyticsResponse?.profile.insights}
        loading={isInsightsLoading}
        failed={insightsError}
        retry={() => void refreshInsights()}
      />
      <section className="studio-card p-5 sm:p-8">
        <h2 className="studio-heading text-3xl">{t("profile.actionsTitle")}</h2>
        <p className="mt-2 text-sm text-slate-300">
          {t("profile.actionsSubtitle")}
        </p>
        {logoutFailed && (
          <p role="alert" className="mt-3 text-sm text-rose-300">
            {t("auth.errors.signOut")}
          </p>
        )}
        <button
          className="mt-4 rounded-full border border-white/10 px-6 py-2 text-sm font-semibold text-slate-200 transition hover:border-white/20"
          onClick={handleLogout}
        >
          {t("profile.logout")}
        </button>
      </section>
    </div>
  );
};
