import { View } from 'react-native';
import { useApp, useData } from '../state/app';
import { Icon } from '../ui/icons';
import { Center, T, Tap } from '../ui/kit';
import { radius, useTheme } from '../ui/theme';

/** Only shown when there is something to know: no connection, or signed out by the server. */
export function SyncBar() {
  const { c } = useTheme();
  const { t, startAgain } = useApp();
  const status = useData().status();
  if (!status.signedOut && status.online !== false) return null;
  const text = status.signedOut ? t('auth.expired') : status.waiting ? `${t('sync.offline')} ${t('sync.waiting', { n: status.waiting })}` : t('sync.offline');
  return (
    <Center style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
      <View testID="sync-bar" accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.warningSoft, borderRadius: radius.m, paddingHorizontal: 12, minHeight: 40 }}>
        <Icon name="offline" size={16} color={c.warningInk} />
        <T kind="small" color="warningInk" style={{ flex: 1, paddingVertical: 8 }}>{text}</T>
        {status.signedOut ? <Tap testID="again" onPress={startAgain} accessibilityLabel={t('auth.again')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}><T kind="label" color="warningInk" style={{ textDecorationLine: 'underline' }}>{t('auth.again')}</T></Tap> : null}
      </View>
    </Center>
  );
}
