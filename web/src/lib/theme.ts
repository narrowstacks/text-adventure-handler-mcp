import { useEffect } from "react";
import { usePref } from "./hooks";

export type ThemePref = "system" | "light" | "dark";

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function apply(pref: ThemePref) {
  const theme = pref === "system" ? (media().matches ? "dark" : "light") : pref;
  document.documentElement.dataset.theme = theme;
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = usePref<ThemePref>("theme", "system");
  useEffect(() => {
    apply(pref);
    if (pref !== "system") return;
    const mq = media();
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);
  return [pref, setPref];
}
