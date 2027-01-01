import { TherapyIcon } from "./TherapyIcon";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { useTheme } from "../../hooks/useTheme";
import { Icon } from "./Icon";

const logo = "/quoti/mark.svg";

export function Wordmark({ onClick }: { onClick?: () => void }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      className="studio-brand-lockup"
      onClick={onClick}
      aria-label={t("appShell.title")}
    >
      <img width="52" height="52" src={logo} alt="" fetchPriority="high" />
      <span className="studio-brand">
        {t("quoti.first")}
        <span>{t("quoti.second")}</span>
      </span>
    </Link>
  );
}

const family = [
  ["therapy", logo, null],
  ["learn", "/quoti/family/quotilearn.svg", "https://quotilearn.com/"],
  ["psy", "/quoti/family/quotipsy-mark.webp", "https://www.quotipsy.com/"],
  ["doc", "/quoti/family/quotidoc-mark.webp", "https://www.quotidoc.com/"],
] as const;

function FamilyLinks({ siblingsOnly = false }: { siblingsOnly?: boolean }) {
  const { t } = useTranslation();
  return (
    <ul className="qt-family">
      {family.map(([key, src, href]) => {
        if (siblingsOnly && !href) return null;
        const name = t("quoti." + key + ".name");
        const content = (
          <>
            <img
              alt=""
              width="40"
              height="40"
              src={src}
              loading={siblingsOnly ? "lazy" : "eager"}
            />
            <span>
              <strong>{name}</strong>
              <small>{t("quoti." + key + ".description")}</small>
            </span>
            <Icon name={href ? "open" : "check"} size={16} />
          </>
        );
        return (
          <li key={key}>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                {content}
                <span className="sr-only">{t("quoti.newTab")}</span>
              </a>
            ) : (
              <div aria-current="true">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function FamilyFooter() {
  const { t } = useTranslation();
  return (
    <nav className="qt-family-footer" aria-label={t("quoti.family")}>
      <h2>
        {t("quoti.first")}
        <span>{t("quoti.familySuffix")}</span>
      </h2>
      <FamilyLinks siblingsOnly />
    </nav>
  );
}

export function FamilyMenu() {
  const { t } = useTranslation();
  return (
    <nav className="family-inline" aria-label={t("quoti.family")}>
      <h2>
        {t("quoti.first")}
        <span>{t("quoti.familySuffix")}</span>
      </h2>
      <FamilyLinks siblingsOnly />
    </nav>
  );
}

export function ThemeControl({
  dark,
  toggle,
  label,
}: ReturnType<typeof useTheme>) {
  return (
    <button
      type="button"
      className="qt-icon-button qt-theme"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      <TherapyIcon name={dark ? "sun" : "moon"} size={25} />
    </button>
  );
}
