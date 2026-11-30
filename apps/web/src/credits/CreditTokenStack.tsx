import type { CSSProperties } from "react";
import { creditSprite } from "./creditPresentation";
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
      <img
        key={index}
        src={creditSprite}
        alt=""
        width="416"
        height="277"
        draggable={false}
        style={{ "--counter-layer": index } as CSSProperties}
      />
    ))}
  </span>
);
