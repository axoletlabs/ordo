/**
 * Persistence layer.
 * - Secrets (auth tokens, folder unlock tokens) → expo-secure-store (Keychain/Keystore).
 * - Non-secret UI prefs (server URL, theme, amoled) → AsyncStorage.
 *
 * All functions are fail-safe: they resolve to null/void instead of throwing,
 * so a storage hiccup never crashes the app.
 */
import { recordDiagnosticOperation } from "./local-diagnostics";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

/**
 * expo-secure-store is a no-op stub on web (its web module exports `{}`), so
 * sessions silently vanish on every reload. Mirror the secure keys into
 * localStorage there — same keys, same JSON envelopes — so sign-in survives
 * a refresh. Browsers sandbox per-origin, which is the web-app equivalent of
 * the keychain's app scoping.
 */
function webSecureGet(key: string): string | null {
  try {
    return window.localStorage.getItem(`secure.${key}`);
  } catch {
    return null;
  }
}

function webSecureSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(`secure.${key}`, value);
    return true;
  } catch {
    return false;
  }
}

function webSecureDelete(key: string): void {
  try {
    window.localStorage.removeItem(`secure.${key}`);
  } catch {
    /* ignore */
  }
}

const isWeb = Platform.OS === "web";

/** Read a JSON-serializable value from the secure store. */
export async function secureGet<T = any>(key: string): Promise<T | null> {
  try {
    const raw = isWeb ? webSecureGet(key) : await SecureStore.getItem(key);
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Write a JSON-serializable value to the secure store. */
export async function secureSet(key: string, value: unknown): Promise<void> {
  const started = performance.now();
  try {
    if (isWeb) {
      if (!webSecureSet(key, JSON.stringify(value))) throw new Error("Storage unavailable");
    } else {
      await SecureStore.setItemAsync(key, JSON.stringify(value), {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }
    recordDiagnosticOperation("storage", "ok", performance.now() - started);
  } catch {
    recordDiagnosticOperation("storage", "failed", performance.now() - started);
  }
}

/** Delete a secure-store key. */
export async function secureDelete(key: string): Promise<void> {
  try {
    if (isWeb) {
      webSecureDelete(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    /* ignore */
  }
}

/** Read a JSON value from preferences (AsyncStorage). */
export async function prefsGet<T = any>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Write a JSON value to preferences. */
export async function prefsSet(key: string, value: unknown): Promise<void> {
  const started = performance.now();
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    recordDiagnosticOperation("storage", "ok", performance.now() - started);
  } catch {
    recordDiagnosticOperation("storage", "failed", performance.now() - started);
  }
}

/** Delete a preferences key. */
export async function prefsDelete(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Storage keys, centralised so they never drift. */
export const StorageKeys = {
  AUTH: "ordo.auth",
  SETTINGS: "ordo.settings",
  FOLDER_TOKENS: "ordo.folderTokens",
  NATIVE_UPDATE: "ordo.nativeUpdate",
  CHANGELOG: "ordo.changelog",
  CHANGELOG_SEEN_BUILD: "ordo.changelogSeenBuild",
  IMPORT_JOB: "ordo.importJob",
  REMINDER_FIRED: "ordo.reminderFired",
  REMINDER_ARMED: "ordo.reminderArmed",
  REMINDER_ACTIONS_REV: "ordo.reminderActionsRev",
  REMINDER_EXACT_ALARM_ASKED: "ordo.reminderExactAlarmAsked",
  /** Leftover from the removed recovery-key prompt; wiped on hydrate. */
  RECOVERY_KEY: "ordo.recoveryKey",
  /** Leftover from the removed install telemetry (install id and counters); wiped on hydrate. */
  TELEMETRY: "ordo.telemetry",
} as const;
