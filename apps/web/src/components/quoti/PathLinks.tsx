import "./Paths.css";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { PracticePath } from "../../practice/catalogue";
import { Icon } from "./Icon";

export function PathLinks({
  paths,
  preview = false,
}: {
  paths: PracticePath[];
  preview?: boolean;
}) {
  const { t } = useTranslation();
  const Heading = preview ? "h3" : "h2";
  if (!paths.length) return null;
  return (
    <div className={preview ? "path-links" : "path-links path-links-full"}>
      {paths.map(({ key, image, tasks }) => (
        <Link key={key} to={"/paths/" + key} className="path-link">
          <img
            width="112"
            height="108"
            src={"/quoti/art/" + image + ".webp"}
            alt=""
            loading={preview ? "eager" : "lazy"}
          />
          <div>
            <p className="studio-eyebrow">
              {t("paths." + key + ".label")} ·{" "}
              {t("paths.steps", { count: tasks.length })}
            </p>
            <Heading>{t("paths." + key + ".title")}</Heading>
            {!preview && <p>{t("paths." + key + ".description")}</p>}
          </div>
          <Icon name="arrow" />
        </Link>
      ))}
    </div>
  );
}
