import type { ReactNode } from "react";
import "./IllustratedHeading.css";

type Scene = "journal" | "sound" | "bridge" | "tree";

export function IllustratedHeading({
  scene,
  eyebrow,
  title,
  summary,
  portrait,
  children,
}: {
  scene: Scene;
  eyebrow: string;
  title: string;
  summary: string;
  portrait?: ReactNode;
  children?: ReactNode;
}) {
  const panorama = scene === "journal" || scene === "sound";
  return (
    <header className="illustrated-heading" data-scene={scene}>
      <img
        className="illustrated-scene"
        alt=""
        src={
          panorama ? `/artwork/${scene}-600.webp` : `/quoti/art/${scene}.webp`
        }
        srcSet={
          panorama
            ? `/artwork/${scene}-600.webp 600w, /artwork/${scene}-1216.webp 1216w`
            : undefined
        }
        sizes={
          panorama
            ? "(max-width: 640px) 94vw, (max-width: 1280px) 51vw, 650px"
            : undefined
        }
        onError={(event) => {
          event.currentTarget.hidden = true;
        }}
      />
      <div className="illustrated-copy">
        {portrait}
        <div className="illustrated-title">
          <p className="studio-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
        </div>
        <div className="illustrated-details">
          <p>{summary}</p>
          {children}
        </div>
      </div>
    </header>
  );
}
