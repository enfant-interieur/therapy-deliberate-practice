import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  rememberEnvironment,
  useEnvironment,
} from "../components/patient-avatar/environments";
import { withLocalStorage } from "../utils/optionalStorage";

const themeKey = "quoti.therapy.theme";
export function useTheme() {
  const { t } = useTranslation();
  const scene = useEnvironment();
  const [night, setNight] = useState(
    () => withLocalStorage((s) => s.getItem(themeKey)) === "night",
  );
  const dark = night || Boolean(scene?.match);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "night" : "day";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#1b1626" : "#fdfbf8");
  }, [dark]);
  const toggle = () => {
    if (scene?.match) rememberEnvironment(scene.id, false);
    setNight(!dark);
    withLocalStorage((s) => s.setItem(themeKey, dark ? "day" : "night"));
  };
  const label = t(
    scene?.match ? "quoti.leaveScene" : dark ? "quoti.light" : "quoti.dark",
  );
  return { dark, toggle, label };
}
