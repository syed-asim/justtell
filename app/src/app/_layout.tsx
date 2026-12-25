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
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startReminders } from '../reminders';
import { AppProvider, useApp } from '../state/app';
import { OverlayProvider } from '../ui/overlay';
import { useTheme } from '../ui/theme';

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  return <SafeAreaProvider><AppProvider><OverlayProvider><Screens /></OverlayProvider></AppProvider></SafeAreaProvider>;
}

function Screens() {
  const { phase, again, client, language, rtl } = useApp();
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
    return startReminders({ client, language: () => lang.current, open: (id) => router.push({ pathname: '/task', params: { id } }) });
  }, [client, phase, router]);

  if (!shown) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const inside = phase === 'ready' && !again;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} {...(Platform.OS === 'web' ? { dir: rtl ? 'rtl' : 'ltr' } : {})}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={inside}>
          <Stack.Screen name="(tabs)" />
          {/* Not a system modal: iPhones can't show our own questions on top of one. */}
          <Stack.Screen name="task" />
          <Stack.Screen name="task-form" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="conversation" />
          <Stack.Screen name="did" />
          <Stack.Screen name="stages" />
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
