import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isOneLine } from '../features/capture';
import { useRead } from '../features/read';
import { clearShared, takeShared } from '../features/shared';
import { startReminders } from '../reminders';
import { AppProvider, useApp, useData } from '../state/app';
import { OverlayProvider } from '../ui/overlay';
import { useTheme } from '../ui/theme';

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  return <SafeAreaProvider><AppProvider><OverlayProvider><Screens /></OverlayProvider></AppProvider></SafeAreaProvider>;
}

function Screens() {
  const { phase, again, client, language, rtl, ai } = useApp();
  const { c, dark } = useTheme();
  const router = useRouter();
  const [loaded, failed] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const shown = phase !== 'loading' && (loaded || Boolean(failed));

  useEffect(() => { if (shown) SplashScreen.hide(); }, [shown]);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c.bg]);

  const lang = useRef(language);
  lang.current = language;
  useEffect(() => {
    if (!client || phase !== 'ready') return undefined;
    return startReminders({ client, language: () => lang.current, ai: () => ai, open: (id) => router.push({ pathname: '/task', params: { id } }), home: () => router.navigate('/') });
  }, [client, phase, router, ai]);

  if (!shown) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const inside = phase === 'ready' && !again;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} {...(Platform.OS === 'web' ? { dir: rtl ? 'rtl' : 'ltr' } : {})}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {inside && client ? <Incoming /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={inside}>
          <Stack.Screen name="(tabs)" />
          {/* Not a system modal: iPhones can't show our own questions on top of one. */}
          <Stack.Screen name="task" />
          <Stack.Screen name="task-form" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="conversation" />
          <Stack.Screen name="did" />
          <Stack.Screen name="stages" />
          <Stack.Screen name="memory" />
        </Stack.Protected>
        <Stack.Protected guard={!inside && phase !== 'needsName'}>
          <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={phase === 'needsName' && !again}>
          <Stack.Screen name="name" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </View>
  );
}

/**
 * What another app shared with JustTell ("Share → JustTell"), picked up when the app opens or
 * comes back to the front. A text or a picture is read for things to do, and what is found
 * waits on the first screen for a yes. Without a model, one short line is simply told to the
 * assistant, as if typed.
 */
function Incoming() {
  const { ai } = useApp();
  const client = useData();
  const read = useRead();
  const router = useRouter();
  const now = useRef({ ai, client, read, router });
  now.current = { ai, client, read, router };
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let working = false;
    const look = async () => {
      if (working) return;
      working = true;
      try {
        const shared = await takeShared();
        if (!shared) return;
        const { ai: model, client: data, read: reader, router: go } = now.current;
        go.navigate('/');
        try {
          if ('uri' in shared) await reader.picture(shared.uri);
          else if (!(model && data.status().online !== false) && isOneLine(shared.text)) await data.sendMessage(shared.text);
          else await reader.text(shared.text);
        } finally { clearShared(); }
      } catch (e) {
        console.warn('Taking what was shared failed', e instanceof Error ? e.message : '');
      } finally { working = false; }
    };
    void look();
    // Once more a moment later: the phone may hand it over just after the app is in front.
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') { void look(); setTimeout(() => void look(), 800); } });
    return () => active.remove();
  }, []);
  return null;
}
