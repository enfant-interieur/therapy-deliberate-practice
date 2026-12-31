import { useEffect, useState } from "react";
import { dayNumber } from "./schedule";

export function usePracticeDay() {
  const [day, setDay] = useState(() => dayNumber(new Date()));
  useEffect(() => {
    const refresh = () => setDay(dayNumber(new Date()));
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}
