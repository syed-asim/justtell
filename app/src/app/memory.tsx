/**
 * What the assistant knows about the person: what they said about themselves, what their
 * own tasks show, and one switch for all of it. Everything it uses is on this page, and
 * everything on this page can be taken away here.
 */
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { factsOf, formatChatTime, formatTime, habitsOf, offsetLabel } from '@justtell/core';
import { useApp, useData, useNow } from '../state/app';
import { Group, Row, Switch, T, Tap } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { TopBar } from '../ui/top-bar';
import { MAX_WIDTH, useTheme } from '../ui/theme';

export default function MemoryScreen() {
  const { t, language } = useApp();
  const { c, font } = useTheme();
  const { ask } = useOverlay();
  const client = useData();
  const now = useNow();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const settings = client.settings();
  const on = settings.memory !== false;
  const facts = factsOf(settings);
  const { hours, lead } = habitsOf(client.tasks.getTasks(), now);
  const seen = [
    hours ? t('memory.hours', { from: formatTime(hours.from), to: formatTime(hours.to) }) : '',
    lead ? t('memory.lead', { span: offsetLabel(lead, language) }) : '',
  ].filter(Boolean);

  const toggle = async (next: boolean) => {
    if (next) { client.setSetting('memory', true); return; }
    // Off means gone: what was remembered is deleted with it, and the person is asked first when there is something to lose.
    if (facts.length && !(await ask({ title: t('memory.offAsk'), confirm: t('memory.off'), danger: true }))) return;
    client.setSetting('facts', []);
    client.setSetting('memory', false);
  };
  const forget = (id: string) => client.setSetting('facts', facts.filter((f) => f.id !== id));

  return (
    <View style={{ flex: 1, backgroundColor: c.sunken }}>
      <TopBar title={t('memory.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      <ScrollView testID="memory" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 32, gap: 18, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
        <Group>
          <Row testID="memory-switch" title={t('memory.switch')} detail={t('memory.hint')} right={<Switch value={on} onChange={(next) => { void toggle(next); }} label={t('memory.switch')} />} last />
        </Group>

        {on ? (
          <>
            <Group title={t('memory.told')}>
              {facts.length ? facts.map((f, i) => (
                <View key={f.id} testID="fact" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: i === facts.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={font(500)}>{f.text}</T>
                    <T color="muted" style={{ fontSize: 14 }}>{formatChatTime(f.at, now)}</T>
                  </View>
                  <Tap testID="forget" onPress={() => forget(f.id)} accessibilityLabel={`${t('memory.forget')}: ${f.text}`} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: c.surface2 }}>
                    <T color="text2" style={[{ fontSize: 15 }, font(600)]}>{t('memory.forget')}</T>
                  </Tap>
                </View>
              )) : <T testID="no-facts" color="text2" style={{ paddingVertical: 14, paddingHorizontal: 16, fontSize: 15 }}>{t('memory.none')}</T>}
            </Group>

            <Group title={t('memory.seen')}>
              {seen.length
                ? seen.map((line, i) => <T key={line} testID="habit" style={{ paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: i === seen.length - 1 ? 0 : 1, borderBottomColor: c.border }}>{line}</T>)
                : <T color="text2" style={{ paddingVertical: 14, paddingHorizontal: 16, fontSize: 15 }}>{t('memory.seenNone')}</T>}
            </Group>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
