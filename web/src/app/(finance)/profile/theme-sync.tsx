"use client";

import { useEffect } from "react";
import { applyTheme, readThemePreference } from "./theme-preference";

/** Applies the selected web theme after the shell mounts. Mount once from the finance layout. */
export function ThemeSync() {
  useEffect(() => {
    try {
      readThemePreference(window.localStorage, document.documentElement);
    } catch {
      applyTheme("system", document.documentElement);
    }
  }, []);
  return null;
}
