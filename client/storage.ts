import { NativeModules, Platform, TurboModuleRegistry } from "react-native";

// Clears what earlier versions kept on the device: localStorage on web and desktop, the app's
// AsyncStorage TurboModule on phones. Best effort; a missing module just means nothing to clear.

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const localStorage: { removeItem(key: string): void } | undefined;

type AsyncStorageModule = { multiRemove?(keys: string[], callback: (errors: unknown) => void): void };

function asyncStorage(): AsyncStorageModule | null {
  try {
    return (TurboModuleRegistry.get("RNCAsyncStorage") as AsyncStorageModule | null) ?? (NativeModules.RNCAsyncStorage as AsyncStorageModule | undefined) ?? null;
  } catch {
    return null;
  }
}

export function removeItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(key);
    } catch {
      // Storage disabled.
    }
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const storage = asyncStorage();
    if (!storage?.multiRemove) return resolve();
    try {
      storage.multiRemove([key], () => resolve());
    } catch {
      resolve();
    }
  });
}
