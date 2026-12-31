import { PORTRAIT_COUNT } from "@deliberate/shared";
import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function Portrait({
  id,
  fallback,
  size = 44,
}: {
  id?: number | null;
  fallback?: ReactNode;
  size?: number;
}) {
  if (id == null || !Number.isInteger(id) || id < 0 || id >= PORTRAIT_COUNT)
    return (
      <>{fallback ?? <Icon name="user" size={Math.round(size * 0.52)} />}</>
    );
  return (
    <img
      className="qt-portrait"
      alt=""
      src={"/quoti/portraits/" + id + ".webp"}
      width={size}
      height={size}
    />
  );
}
