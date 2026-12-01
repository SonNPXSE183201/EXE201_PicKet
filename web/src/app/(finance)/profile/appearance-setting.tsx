"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Notice, SegmentedControl } from "@/core/ui/kit";
import { applyTheme, getVolatileThemePreference, readThemePreference, saveThemePreference, setVolatileThemePreference, type ThemePreference } from "./theme-preference";

const THEME_CHANGED_EVENT = "picket-theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(THEME_CHANGED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(THEME_CHANGED_EVENT, onChange);
  };
}

function browserPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem("picket-theme");
    if (stored === "system" || stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    return getVolatileThemePreference() ?? "system";
  }
  return getVolatileThemePreference() ?? "system";
}

const options: Array<{ value: ThemePreference; label: string }> = [
  { value: "system", label: "Theo hệ thống" },
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
];

export function AppearanceSetting() {
  const preference = useSyncExternalStore(subscribe, browserPreference, () => "system");
  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      readThemePreference(window.localStorage, document.documentElement);
    } catch {
      applyTheme("system", document.documentElement);
    }
  }, []);

  function choose(next: ThemePreference) {
    try {
      const saved = saveThemePreference(next, window.localStorage, document.documentElement);
      setVolatileThemePreference(saved ? null : next);
      setMessage(saved ? "Đã cập nhật giao diện trên trình duyệt này." : "Đã đổi giao diện, nhưng trình duyệt không lưu được lựa chọn.");
    } catch {
      applyTheme(next, document.documentElement);
      setVolatileThemePreference(next);
      setMessage("Đã đổi giao diện, nhưng trình duyệt không lưu được lựa chọn.");
    }
    window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
  }

  return (
    <div className="pf-appearance">
      <SegmentedControl label="Chọn giao diện">
        {options.map((option) => <button key={option.value} type="button" aria-pressed={preference === option.value} onClick={() => choose(option.value)}>{option.label}</button>)}
      </SegmentedControl>
      <p>Áp dụng cho PicKet trên trình duyệt này.</p>
      {message ? <Notice tone="success">{message}</Notice> : null}
    </div>
  );
}
