import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { useTheme } from "../../hooks/useTheme";
import { Icon } from "./Icon";

const logo = "/quoti/mark.webp";

export function Wordmark() {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      className="studio-brand-lockup"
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

export function FamilyMenu({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className={inline ? "family-inline" : "family-popover"} ref={panel}>
      {inline ? (
        <p className="studio-eyebrow">{t("quoti.family")}</p>
      ) : (
        <button
          type="button"
          ref={trigger}
          aria-expanded={open}
          className="qt-nav-link"
          onClick={() => setOpen(!open)}
        >
          {t("quoti.family")} <Icon name="chevron" size={14} />
        </button>
      )}
      {(open || inline) && (
        <ul className="qt-family">
          {family.map(([key, src, href]) => {
            const body = (
              <>
                <img alt="" width="40" height="40" src={src} />
                <span>
                  <strong>{t("quoti." + key + ".name")}</strong>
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
                    {body}
                  </a>
                ) : (
                  <div aria-current="true">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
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
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}
