export const THEME_STORAGE_KEY = "picket-theme";
export type ThemePreference = "system" | "light" | "dark";
let volatilePreference: ThemePreference | null = null;

export function setVolatileThemePreference(preference: ThemePreference | null) {
  volatilePreference = preference;
}

export function getVolatileThemePreference() {
  return volatilePreference;
}

type StoragePort = Pick<Storage, "getItem" | "setItem">;
type ThemeRoot = { dataset: DOMStringMap };

export function applyTheme(preference: ThemePreference, root: ThemeRoot) {
  if (preference === "system") delete root.dataset.theme;
  else root.dataset.theme = preference;
}

export function readThemePreference(storage: StoragePort, root: ThemeRoot): ThemePreference {
  let preference: ThemePreference = "system";
  try {
    const stored = storage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") preference = stored;
  } catch {
    preference = "system";
  }
  applyTheme(preference, root);
  return preference;
}

export function saveThemePreference(preference: ThemePreference, storage: StoragePort, root: ThemeRoot) {
  let saved = true;
  try {
    storage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    saved = false;
  }
  applyTheme(preference, root);
  return saved;
}
