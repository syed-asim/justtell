import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withInfoPlist } from 'expo/config-plugins';

// Change these once, before the first release: stores never let you change them later.
const APP_ID = process.env.APP_ID || 'com.justtell.app';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// What the phone shows when it asks. Asked only at the moment the microphone or the camera is first used.
const MICROPHONE = 'JustTell listens only while the Listening screen is open, to turn what you say into tasks.';
const CAMERA = 'JustTell takes a photo of a note or a letter to find the things to do in it.';
const PHOTOS = 'JustTell reads the photo you choose to find the things to do in it.';

// A build made by Expo's build service takes its settings from eas.json: app/.env stays on your computer.
// Without the server's address the app would install and then reach nothing, so such a build stops here instead.
// (The development build needs none: it uses the computer that runs `npm run app`.)
const profile = process.env.EAS_BUILD_PROFILE;
if (profile && profile !== 'development' && !/^https:\/\/[^/\s]+/.test(process.env.EXPO_PUBLIC_API_URL || '')) {
  throw new Error(`The "${profile}" build needs your server's address. In app/eas.json, under build → base → env, set EXPO_PUBLIC_API_URL to it; it has to start with https://`);
}

// Answers to reminders are carried out in the background on Android only (src/reminders/background.native.ts).
// The library for that asks iPhones for "background fetch" all the same; the app doesn't use it there.
const withoutBackgroundFetch = (config: ExpoConfig): ExpoConfig => withInfoPlist(config, (c) => {
  const modes = (c.modResults.UIBackgroundModes || []).filter((mode) => mode !== 'fetch');
  if (modes.length) c.modResults.UIBackgroundModes = modes; else delete c.modResults.UIBackgroundModes;
  return c;
});

// `config` is what app.json holds: `eas init` writes the build service's project id there.
export default ({ config }: ConfigContext): ExpoConfig => withoutBackgroundFetch({
  ...config,
  name: 'JustTell',
  slug: 'justtell',
  scheme: 'justtell',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: APP_ID,
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: APP_ID,
    adaptiveIcon: { foregroundImage: './assets/android-icon.png', monochromeImage: './assets/android-icon-mono.png', backgroundColor: '#3150e6' },
    allowBackup: false, // the server has the data; copies elsewhere would only be a risk
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
    blockedPermissions: ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE'].map((p) => `android.permission.${p}`), // added by default, not used
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    ['expo-localization', { supportsRTL: true }],
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 96, backgroundColor: '#ffffff', dark: { image: './assets/splash-icon.png', backgroundColor: '#121215' } }],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: '#3150e6', sounds: ['./assets/alarm.wav'], enableRemoteNotifications: false }],
    'expo-secure-store',
    'expo-sqlite',
    // Recording only while the Listening screen is open: nothing in the background, so no background services or modes.
    ['expo-audio', { microphonePermission: MICROPHONE, recordAudioAndroid: true, enableBackgroundRecording: false, enableBackgroundPlayback: false }],
    // The same microphone text as above: `false` here would take the microphone away from the whole app.
    ['expo-image-picker', { cameraPermission: CAMERA, photosPermission: PHOTOS, microphonePermission: MICROPHONE }],
    // "Share → JustTell" from other apps: a text or one picture. Links to pages are not offered on iPhones, and never fetched.
    ['expo-sharing', { ios: { enabled: true, activationRule: { supportsText: true, supportsImageWithMaxCount: 1 } }, android: { enabled: true, singleShareMimeTypes: ['text/plain', 'image/*'] } }],
    ...(iosClientId ? [['@react-native-google-signin/google-signin', { iosUrlScheme: `com.googleusercontent.apps.${iosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}` }] as [string, object]] : []),
  ],
  experiments: { typedRoutes: false },
});
