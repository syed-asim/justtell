import type { ExpoConfig } from 'expo/config';

// Change these once, before the first release: stores never let you change them later.
const APP_ID = process.env.APP_ID || 'com.justtell.app';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

const config: ExpoConfig = {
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
    ...(iosClientId ? [['@react-native-google-signin/google-signin', { iosUrlScheme: `com.googleusercontent.apps.${iosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}` }] as [string, object]] : []),
  ],
  experiments: { typedRoutes: false },
};

export default config;
