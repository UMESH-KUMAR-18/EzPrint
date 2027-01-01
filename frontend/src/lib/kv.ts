import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Encrypted key-value storage on device (expo-secure-store); localStorage on web. */
export const kv = {
  /** Blocking read, for the few values needed before the first frame (the saved theme). */
  getSync(key: string): string | null {
    try {
      if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
      return SecureStore.getItem(key);
    } catch {
      return null;
    }
  },
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    }
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};
