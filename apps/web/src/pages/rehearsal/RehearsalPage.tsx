import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAppSelector } from "../../store/hooks";
import { Rehearsal } from "./Rehearsal";

export default function RehearsalPage() {
  const { t } = useTranslation();
  const sessionId = useAppSelector((state) => state.auth.sessionId);
  const { state } = useLocation();
  const back = (state as { libraryReturnTo?: unknown } | null)?.libraryReturnTo;
  const library =
    typeof back === "string" && back.startsWith("/?") ? back : "/";
  return (
    <Rehearsal sessionId={sessionId}>
      <Link to={library} className="rehearsal-link">
        <svg
          width="17"
          height="17"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="M17 10H3l6-6M3 10l6 6" />
        </svg>
        {t("rehearsal3d.back")}
      </Link>
    </Rehearsal>
  );
}
