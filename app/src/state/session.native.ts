import * as SecureStore from 'expo-secure-store';
import type { User } from '@justtell/core';
import { kv } from './kv';

export interface Session { token: string; user: User }

const KEY = 'session';
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

/** The sign-in token is kept in the phone's keychain, never in the database. */
export async function loadSession(): Promise<Session | null> {
  try {
    // An iPhone keeps keychain items when an app is deleted. After a new install, start fresh.
    if (!kv.get('installed')) { await SecureStore.deleteItemAsync(KEY, options); kv.set('installed', '1'); return null; }
    return JSON.parse((await SecureStore.getItemAsync(KEY, options)) || 'null');
  } catch { return null; }
}
export async function saveSession(session: Session | null): Promise<void> {
  if (session) await SecureStore.setItemAsync(KEY, JSON.stringify(session), options);
  else await SecureStore.deleteItemAsync(KEY, options);
}
