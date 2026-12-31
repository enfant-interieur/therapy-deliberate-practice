import { useState } from "react";
import { withLocalStorage } from "../../utils/optionalStorage";

const preference = "quoti.therapy.catalogueView";
export type View = "list" | "cards";

export function useCatalogueView() {
  const [view, setView] = useState<View>(() =>
    withLocalStorage((s) => s.getItem(preference)) === "cards"
      ? "cards"
      : "list",
  );
  function choose(next: View) {
    setView(next);
    withLocalStorage((s) => s.setItem(preference, next));
  }
  return { view, choose };
}
