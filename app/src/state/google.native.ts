import { Platform, TurboModuleRegistry } from 'react-native';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

type Module = typeof import('@react-native-google-signin/google-signin');
let loaded: Module | null | undefined;

/** Not part of the Expo Go app, so it is only loaded when it is there. */
function load(): Module | null {
  if (loaded === undefined) {
    if (!TurboModuleRegistry.get('RNGoogleSignin')) return (loaded = null);
    try {
      loaded = require('@react-native-google-signin/google-signin') as Module;
      loaded.GoogleSignin.configure({ webClientId, iosClientId });
    } catch { loaded = null; }
  }
  return loaded;
}

export const googleReady = (): boolean => Boolean(webClientId && (Platform.OS !== 'ios' || iosClientId) && load());

/** Opens Google's own sign-in. Returns null if the person closes it. */
export async function googleIdToken(): Promise<string | null> {
  const google = load();
  if (!google) throw new Error('Google sign-in is not part of this build');
  await google.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await google.GoogleSignin.signIn();
  if (result.type !== 'success') return null;
  if (!result.data.idToken) throw new Error('Google sent no token');
  return result.data.idToken;
}

/** So the next sign-in asks which account to use. */
export async function googleForget(): Promise<void> { if (googleReady()) await load()?.GoogleSignin.signOut().catch(() => {}); }
