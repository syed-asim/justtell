import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/app';
import { Icon, type IconName } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export default function TabsLayout() {
  const { t } = useApp();
  const { c, font } = useTheme();
  const insets = useSafeAreaInsets();
  const tab = (key: string, icon: IconName) => ({
    title: t(key),
    tabBarButtonTestID: key,
    tabBarIcon: ({ color, focused }: { color: unknown; focused: boolean }) => <Icon name={icon} size={23} color={String(color)} stroke={focused ? 2.2 : 1.8} />,
  });
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.accentInk, tabBarInactiveTintColor: c.faint, tabBarHideOnKeyboard: true, sceneStyle: { backgroundColor: c.bg }, tabBarLabelPosition: 'below-icon',
      tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, borderTopWidth: 1, elevation: 0, height: 64 + insets.bottom, paddingTop: 5, paddingBottom: insets.bottom + 5 }, tabBarLabelStyle: { fontSize: 11, lineHeight: 17, ...font(500) },
    }}>
      <Tabs.Screen name="index" options={tab('tab.assistant', 'chat')} />
      <Tabs.Screen name="tasks" options={tab('tab.tasks', 'tasks')} />
      <Tabs.Screen name="settings" options={tab('tab.settings', 'settings')} />
    </Tabs>
  );
}
