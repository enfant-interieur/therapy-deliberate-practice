import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Portrait } from "./Portrait";
import { Icon } from "./Icon";

const destinations = [
  ["profile", "user"],
  ["settings", "settings"],
  ["history", "clock"],
  ["help", "help"],
] as const;

type Props = {
  portrait?: number | null;
  displayName: string;
  email?: string | null;
  logout: () => void;
};
export function AccountMenu({ portrait, displayName, email, logout }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef(0);
  const panelId = useId();
  const items = () =>
    Array.from(
      wrapper.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
  useEffect(() => {
    if (!open) return;
    items().at(first.current)?.focus();
    const outside = (event: Event) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("focusin", outside);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("focusin", outside);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  const handleKeys = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (!open && ["Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) {
      first.current = event.key === "ArrowUp" ? -1 : 0;
      setOpen(true);
      return;
    }
    const list = items();
    const i = list.findIndex((element) => element === document.activeElement);
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? -1
          : (i + (event.key === "ArrowDown" ? 1 : -1) + list.length) %
            list.length;
    list.at(index)?.focus();
  };
  return (
    <div className="relative" ref={wrapper} onKeyDown={handleKeys}>
      <button
        type="button"
        className="qt-icon-button qt-profile"
        aria-label={t("appShell.nav.profile")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        ref={trigger}
        onClick={() => {
          first.current = 0;
          setOpen(!open);
        }}
      >
        <Portrait id={portrait} />
      </button>
      {open && (
        <div className="qt-account absolute right-0 mt-3 w-60 rounded-2xl p-2">
          <div className="px-3 py-2">
            <p className="text-sm font-semibold">{displayName}</p>
            {email && email !== displayName && (
              <p className="text-xs text-slate-400">{email}</p>
            )}
          </div>
          <div className="my-2 h-px bg-white/10" />
          <div id={panelId} role="menu" aria-label={t("appShell.nav.profile")}>
            {destinations.map(([name, icon]) => (
              <NavLink
                key={name}
                to={"/" + name}
                role="menuitem"
                tabIndex={-1}
                onClick={() => setOpen(false)}
              >
                <Icon name={icon} size={18} />
                {t("appShell.nav." + name)}
              </NavLink>
            ))}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                logout();
              }}
            >
              <Icon name="logout" size={18} />
              {t("appShell.nav.logout")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
