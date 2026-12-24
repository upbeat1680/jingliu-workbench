import { defaults, validatePreferences, type Preferences } from "./preferences.ts";

export const key = "scriptureflow.preferences.v1";
type StoragePort = Pick<Storage, "getItem" | "setItem">;

export function loadPreferences(storage?: StoragePort) {
  try {
    const raw = (storage ?? window.localStorage).getItem(key);
    return raw ? validatePreferences(JSON.parse(raw)) : defaults;
  } catch {
    return defaults;
  }
}

export function persist(value: Preferences, storage?: StoragePort): boolean {
  try {
    (storage ?? window.localStorage).setItem(key, JSON.stringify(validatePreferences(value)));
    return true;
  } catch {
    return false;
  }
}
