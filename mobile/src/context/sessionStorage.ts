import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Web: localStorage. Native: the OS keychain/keystore via expo-secure-store.
// All calls are best-effort; storage failures must never break login.
const hasLocalStorage = () => Platform.OS === 'web' && typeof localStorage !== 'undefined';

export async function readItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return hasLocalStorage() ? localStorage.getItem(key) : null;
    return await SecureStore.getItemAsync(key);
  } catch (err) {
    console.warn(`sessionStorage: read ${key} failed`, err);
    return null;
  }
}

export async function writeItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (hasLocalStorage()) localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch (err) {
    console.warn(`sessionStorage: write ${key} failed`, err);
  }
}

export async function removeItem(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (hasLocalStorage()) localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch (err) {
    console.warn(`sessionStorage: remove ${key} failed`, err);
  }
}
