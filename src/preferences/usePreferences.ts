import { useCallback, useEffect, useState } from "react";
import { type Change, type Preferences, validatePreferences } from "./preferences.ts";
import { loadPreferences, persist } from "./storage.ts";

export function usePreferences() {
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [temporary, setTemporary] = useState(false);
  const change = useCallback<Change>((patch: Partial<Preferences>) => {
    setPrefs(previous => validatePreferences({ ...previous, ...patch }));
  }, []);

  useEffect(() => {
    const save = () => setTemporary(!persist(prefs));
    const timer = window.setTimeout(save, 180);
    const flushIfHidden = () => { if (document.hidden) save(); };
    document.addEventListener("visibilitychange", flushIfHidden);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", flushIfHidden);
      window.removeEventListener("pagehide", save);
    };
  }, [prefs]);

  return { prefs, change, temporary };
}
