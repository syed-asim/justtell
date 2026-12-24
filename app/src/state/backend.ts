import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { createApi, type Api } from '@justtell/core';

function serverUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  // While developing: port 4000 of the computer that runs Expo.
  const host = Platform.OS === 'web' ? globalThis.location?.hostname : Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host || 'localhost'}:4000`;
}

export function createBackend(getToken: () => string | null): Api {
  // The preview page has no server; this branch and its file are left out of every other build.
  if (process.env.EXPO_PUBLIC_PREVIEW) return (require('./preview') as typeof import('./preview')).createPreviewBackend(getToken);
  return createApi({ baseUrl: serverUrl(), getToken });
}
