/** Everything the assistant changed, with the reason, and the way to take it back. */
import { useRouter } from 'expo-router';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatChatTime } from '@justtell/core';
import { useSend } from '../features/chat';
import { useApp, useData, useNow } from '../state/app';
import { T, Tap } from '../ui/kit';
import { TopBar } from '../ui/top-bar';
import { MAX_WIDTH, useTheme } from '../ui/theme';

export default function DidScreen() {
  const { t } = useApp();
  const { c, font } = useTheme();
  const client = useData();
  const now = useNow();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { busy, undo } = useSend();
  const messages = client.messages();
  const byId = new Map(messages.map((m) => [m.id, m]));
  const rows = messages.filter((m) => m.role === 'assistant' && m.log.length).reverse();
  const undoable = busy ? null : client.undoable();
  const intro = <T color="text2" style={{ paddingTop: 2, paddingBottom: 8 }}>{t(rows.length ? 'did.intro' : 'did.empty')}</T>;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={t('did.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <FlatList testID="did" data={rows} keyExtractor={(m) => m.id} ListHeaderComponent={intro} contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}
        renderItem={({ item: m }) => {
          const asked = m.replyTo ? byId.get(m.replyTo)?.text : null;
          const why = [m.replyTo ? (asked ? t('today.youSaid', { text: `“${asked}”` }) : '') : t('did.suggestion'), formatChatTime(m.createdAt, now)].filter(Boolean).join(' · ');
          return (
            <View testID="did-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T style={font(500)}>{m.text}</T>
                <T color="muted" style={{ fontSize: 14.5 }}>{why}</T>
              </View>
              {undoable === m.id ? (
                <Tap testID="undo" onPress={() => void undo()} accessibilityLabel={t('undo')} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: c.accentSoft }}>
                  <T color="accentInk" style={[{ fontSize: 15 }, font(600)]}>{t('undo')}</T>
                </Tap>
              ) : null}
            </View>
          );
        }} />
    </View>
  );
}
