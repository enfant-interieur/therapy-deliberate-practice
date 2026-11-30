import type { CSSProperties } from "react";
import { creditSprite, creditSpriteFallback } from "./creditPresentation";
import "./PracticeCredits.css";

export const CreditTokenStack = ({
  count,
  className = "",
}: {
  count: number;
  className?: string;
}) => (
  <span
    className={`credit-counter-stack ${className}`}
    aria-hidden="true"
    style={{ "--counter-count": count } as CSSProperties}
  >
    {Array.from({ length: count }, (_, index) => (
      <picture key={index}>
        <source srcSet={creditSprite} type="image/webp" />
        <img
          src={creditSpriteFallback}
          alt=""
          width="416"
          height="277"
          draggable={false}
          style={{ "--counter-layer": index } as CSSProperties}
        />
      </picture>
    ))}
  </span>
);
