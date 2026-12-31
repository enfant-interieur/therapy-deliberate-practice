import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import { useGetMeSettingsQuery } from "../../../store/api";
import { useAppSelector } from "../../../store/hooks";
import { Icon } from "../../../components/quoti/Icon";
import { Link, useOutletContext } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Callout } from "../components/Callout";
import { PageHeader } from "../components/PageHeader";
import { Section } from "../components/Section";

type HelpContext = {
  openAiSetup?: () => void;
};

export const GettingStarted = () => {
  const { openAiSetup } = useOutletContext<HelpContext>();
  const { t } = useTranslation();

  const signedIn = useAppSelector((state) => state.auth.isAuthenticated);
  const { currentData: settings } = useGetMeSettingsQuery(undefined, {
    skip: !signedIn,
  });
  const credits =
    settings?.studioCreditsAvailable && settings.aiMode === STUDIO_CREDITS_MODE;
  const shortcuts = [
    ["/today", "anchor", "today"],
    ["/paths", "dialogue", "paths"],
    ["/plan", "origami", "plan"],
    ["/history", "voice", "history"],
    ["/profile", "bridge", "profile"],
    credits
      ? ["/credits", "shell", "credits"]
      : ["/settings", "compass", "settings"],
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        kicker={t("help.gettingStarted.header.kicker")}
        title={t("help.gettingStarted.header.title")}
        subtitle={t("help.gettingStarted.header.subtitle")}
        actions={
          <>
            <Link to="/rehearsal" className="studio-primary gap-2">
              <Icon name="cube" size={18} />
              {t("rehearsal3d.entry")}
            </Link>
            {openAiSetup && (
              <button
                type="button"
                onClick={openAiSetup}
                className="studio-secondary"
              >
                {t(
                  signedIn
                    ? "help.gettingStarted.actions.launchSetup"
                    : "help.gettingStarted.actions.signIn",
                )}
              </button>
            )}
          </>
        }
      />

      <Section
        title={t("help.gettingStarted.quickStart.title")}
        subtitle={t("help.gettingStarted.quickStart.subtitle")}
      >
        <ol className="qt-start-steps">
          {["chooseTask", "configureAi", "practiceReview"].map(
            (step, index) => (
              <li key={step}>
                <h3>
                  <span aria-hidden="true">{index + 1}</span>
                  {t("help.gettingStarted.quickStart.steps." + step + ".title")}
                </h3>
                <p>
                  {t(
                    "help.gettingStarted.quickStart.steps." +
                      step +
                      ".description",
                  )}
                </p>
              </li>
            ),
          )}
        </ol>
      </Section>
      <Section title={t("help.shortcuts.title")}>
        <div className="qt-help-links">
          {shortcuts.map(([href, art, key]) => (
            <Link key={key} to={href}>
              <img
                src={"/quoti/art/" + art + ".webp"}
                width={56}
                height={56}
                alt=""
                loading="lazy"
              />
              <div>
                <h3>
                  {t("help.shortcuts." + key + ".title")}{" "}
                  <Icon name="arrow" size={16} />
                </h3>
                <p>{t("help.shortcuts." + key + ".body")}</p>
              </div>
            </Link>
          ))}
        </div>
      </Section>

      <Section
        title={t("help.gettingStarted.troubleshooting.title")}
        subtitle={t("help.gettingStarted.troubleshooting.subtitle")}
      >
        <div className="space-y-4">
          <Callout
            variant="note"
            title={t(
              "help.gettingStarted.troubleshooting.localEndpoints.title",
            )}
          >
            {t("help.gettingStarted.troubleshooting.localEndpoints.body")}
          </Callout>
          <Callout
            variant="warning"
            title={t(
              "help.gettingStarted.troubleshooting.missingOpenAiKey.title",
            )}
          >
            {t("help.gettingStarted.troubleshooting.missingOpenAiKey.body")}
          </Callout>
          <Callout
            variant="tip"
            title={t(
              "help.gettingStarted.troubleshooting.workingOffline.title",
            )}
          >
            {t("help.gettingStarted.troubleshooting.workingOffline.body")}
          </Callout>
        </div>
      </Section>
    </div>
  );
};
