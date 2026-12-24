/** The assistant: say what you need to do. */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { formatChatTime, formatNumber, isRTL, MAX_MESSAGE, type ActionLog, type Message, type Task } from '@justtell/core';
import { SyncBar } from '../../features/sync-bar';
import { TaskRow } from '../../features/task-row';
import { useApp, useData, useNow } from '../../state/app';
import { Icon, type IconName } from '../../ui/icons';
import { Center, Header, hintDirection, IconButton, T, Tap } from '../../ui/kit';
import { useOverlay } from '../../ui/overlay';
import { radius, useTheme, type Colors } from '../../ui/theme';

const LOG: Record<ActionLog['type'], [IconName, keyof Colors]> = { ADDED: ['plus', 'successInk'], UPDATED: ['edit', 'accentInk'], COMPLETED: ['check', 'successInk'], REOPENED: ['undo', 'accentInk'], DELETED: ['trash', 'dangerInk'], RESTORED: ['undo', 'successInk'] };
const FILTERS: Record<string, string> = { today: 'today', tomorrow: 'tomorrow', overdue: 'overdue' };

export default function AssistantScreen() {
  const { t, user, errorText } = useApp();
  const { ask, notify } = useOverlay();
  const { c } = useTheme();
  const client = useData();
  const now = useNow();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const messages = client.messages();
  const newestFirst = useMemo(() => [...messages].reverse(), [messages.length, messages.at(-1)?.id]);

  const send = async (raw: string) => {
    const value = raw.trim();
    if (!value || busy) return;
    setText(''); setBusy(true);
    try { await client.sendMessage(value); } catch (e) { setText((now_) => now_ || value); notify({ text: errorText(e) }); } finally { setBusy(false); }
  };
  const clear = async () => { if (await ask({ title: t('chat.clear'), body: t('chat.clearAsk'), confirm: t('chat.clear') })) client.clearChat(); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <Header title={messages.length ? t('tab.assistant') : ''}>{messages.length ? <IconButton testID="clear-chat" icon="trash" label={t('chat.clear')} color="muted" onPress={clear} /> : null}</Header>
      <SyncBar />
      {messages.length ? (
        <FlatList testID="chat" inverted data={newestFirst} keyExtractor={(m) => m.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' }}
          ListHeaderComponent={busy ? <Thinking /> : undefined}
          renderItem={({ item, index }) => {
            const older = newestFirst[index + 1];
            const gap = !older || Date.parse(item.createdAt) - Date.parse(older.createdAt) > 30 * 60_000;
            return (
              <View style={{ gap: 14 }}>
                {gap ? <T kind="caption" color="muted" center>{formatChatTime(item.createdAt, now)}</T> : null}
                <Bubble message={item} now={now} onUndo={index === 0 && !busy && client.undoable() === item.id ? () => send(t('undo')) : undefined} />
              </View>
            );
          }} />
      ) : <Welcome name={user?.name || ''} now={now} onPick={send} onTry={setText} />}
      <Composer value={text} onChange={setText} onSend={() => send(text)} busy={busy} />
    </KeyboardAvoidingView>
  );
}

function Welcome({ name, now, onPick, onTry }: { name: string; now: Date; onPick: (text: string) => void; onTry: (text: string) => void }) {
  const { t, language } = useApp();
  const { c, dark } = useTheme();
  const router = useRouter();
  const client = useData();
  const s = client.tasks.getDailySummary(now);
  const cards: [string, number, keyof Colors, string][] = [['sum.today', s.dueToday, 'text', 'today'], ['sum.overdue', s.overdue, s.overdue ? 'dangerInk' : 'text', 'overdue'], ['sum.open', s.pending, 'text', 'any']];
  const tasks = client.tasks.getTasks();
  const any = tasks.length > 0;
  // With tasks on the list: how to report on them. These only fill the message box, so nothing happens before "send".
  const [first, second] = tasks.filter((x) => x.status === 'pending' && x.title.length <= 28);
  const examples: [string, string, (text: string) => void][] = first
    ? [['done', t('ex.done', { title: first.title }), onTry], ['doing', t('ex.doing', { title: (second || first).title }), onTry], ['3', t('ex.3'), onPick]]
    : ['1', '2', '3'].map((n) => [n, t(`ex.${n}`), onPick]);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
      <Center style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16, gap: 28 }}>
        <View style={{ gap: 6 }}>
          <T kind="hero" color="muted">{t('chat.hello', { name: name.split(' ')[0] || name })}</T>
          <T kind="hero" accessibilityRole="header">{t('chat.intro')}</T>
        </View>
        {any ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {cards.map(([key, n, color, filter]) => (
              <Tap key={key} testID={key} accessibilityLabel={`${t(key)}: ${n}`} onPress={() => router.navigate({ pathname: '/tasks', params: { filter, at: String(Date.now()) } })} style={{ flex: 1, backgroundColor: dark ? c.surface : c.sunken, borderRadius: radius.l, padding: 14, gap: 2 }}>
                <T kind="title" color={color}>{formatNumber(n, language)}</T>
                <T kind="small" color="muted">{t(key)}</T>
              </Tap>
            ))}
          </View>
        ) : null}
        <View style={{ gap: 10, alignItems: 'flex-start' }}>
          {examples.map(([key, text, pick]) => <Tap key={key} testID={`example-${key}`} onPress={() => pick(text)} accessibilityLabel={text} style={{ borderWidth: 1, borderColor: c.borderStrong, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}><T style={{ fontSize: 15 }} color="text2">{text}</T></Tap>)}
        </View>
      </Center>
    </ScrollView>
  );
}

function Bubble({ message: m, now, onUndo }: { message: Message; now: Date; onUndo?: () => void }) {
  const { t } = useApp();
  const { c } = useTheme();
  const client = useData();
  const web = Platform.OS === 'web';
  // Each message is laid out in its own language's direction.
  const side = isRTL(m.lang) || /^[^\p{L}]*[\u0590-\u08ff]/u.test(m.text);
  const direction = web ? { dir: side ? 'rtl' : 'ltr' } : {};
  const aligned = web ? { textAlign: side ? ('right' as const) : ('left' as const) } : { writingDirection: side ? ('rtl' as const) : ('ltr' as const), textAlign: 'auto' as const };
  if (m.role === 'user') {
    return <View style={{ alignSelf: 'flex-end', maxWidth: '84%', backgroundColor: c.accent, borderRadius: 20, borderBottomEndRadius: 6, paddingHorizontal: 15, paddingVertical: 9 }}><T selectable {...direction} style={[{ color: c.onAccent }, aligned]}>{m.text}</T></View>;
  }
  return (
    <View testID="reply" style={{ gap: 10 }}>
      <T selectable {...direction} style={[{ paddingHorizontal: 4 }, aligned]}>{m.text}</T>
      {m.log.length ? <LogCard log={m.log} now={now} /> : null}
      {m.queries.map((q, i) => <Results key={i} ids={q.ids} total={q.total} filter={q.filter} now={now} tasks={client.tasks.getTasks()} />)}
      {onUndo ? (
        <Tap testID="undo" onPress={onUndo} accessibilityLabel={t('undo')} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 4 }}>
          <Icon name="undo" size={15} color={c.accentInk} stroke={2.2} />
          <T kind="label" color="accentInk">{t('undo')}</T>
        </Tap>
      ) : null}
    </View>
  );
}

const Card = ({ children }: { children: React.ReactNode }) => { const { c } = useTheme(); return <View style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.l, overflow: 'hidden' }}>{children}</View>; };

/** What the assistant did. Tasks that still exist are shown as they are now. */
function LogCard({ log, now }: { log: ActionLog[]; now: Date }) {
  const { t } = useApp();
  const { c } = useTheme();
  const router = useRouter();
  const { tasks } = useData();
  const [all, setAll] = useState(false);
  const last = log.filter((a, i) => log.findIndex((b, j) => j > i && b.taskId === a.taskId) === -1);
  return (
    <Card>
      {(all ? last : last.slice(0, SHOWN)).map((a, i) => {
        const task = a.type === 'DELETED' ? null : tasks.getTask(a.taskId);
        const [icon, color] = LOG[a.type] || LOG.UPDATED;
        // What was changed: "In progress", "Friday". A new task shows that itself.
        const what = a.type === 'UPDATED' ? [...new Set(log.filter((b) => b.taskId === a.taskId && b.type === 'UPDATED' && b.detail).map((b) => b.detail))].join(' · ') : '';
        return (
          <View key={`${a.taskId}${i}`} style={i ? { borderTopWidth: 1, borderTopColor: c.border } : null}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 10 }}>
              <Icon name={icon} size={13} color={c[color]} stroke={2.4} />
              <T kind="caption" color={color}>{t(`log.${a.type}`)}</T>
              {what ? <T kind="caption" color="text2" numberOfLines={1} style={{ flexShrink: 1 }}>{what}</T> : null}
            </View>
            {task ? <TaskRow task={task} now={now} last onOpen={() => router.push({ pathname: '/task', params: { id: task.id } })} />
              : <T color="muted" style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, fontSize: 15.5, textDecorationLine: 'line-through' }}>{a.title}</T>}
          </View>
        );
      })}
      {!all && last.length > SHOWN ? <ShowAll n={last.length} onPress={() => setAll(true)} /> : null}
    </Card>
  );
}

const SHOWN = 6;

function ShowAll({ n, onPress }: { n: number; onPress: () => void }) {
  const { t } = useApp();
  const { c } = useTheme();
  return <Tap accessibilityLabel={t('chat.showAll', { n })} onPress={onPress} style={{ borderTopWidth: 1, borderTopColor: c.border, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}><T kind="label" color="accentInk">{t('chat.showAll', { n })}</T></Tap>;
}

function Results({ ids, total, filter, now, tasks }: { ids: string[]; total: number; filter: string; now: Date; tasks: Task[] }) {
  const router = useRouter();
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const found = ids.map((id) => byId.get(id)).filter((x): x is Task => Boolean(x));
  if (!found.length) return null;
  return (
    <Card>
      {found.slice(0, SHOWN).map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === Math.min(found.length, SHOWN) - 1} onOpen={() => router.push({ pathname: '/task', params: { id: task.id } })} />)}
      {total > SHOWN ? <ShowAll n={total} onPress={() => router.navigate({ pathname: '/tasks', params: { filter: FILTERS[filter] || 'any', at: String(Date.now()) } })} /> : null}
    </Card>
  );
}

function Thinking() {
  const { t } = useApp();
  return <View style={{ paddingHorizontal: 4, paddingTop: 14 }}><T color="muted" accessibilityLiveRegion="polite">{t('chat.thinking')}</T></View>;
}

function Composer({ value, onChange, onSend, busy }: { value: string; onChange: (v: string) => void; onSend: () => void; busy: boolean }) {
  const { t } = useApp();
  const { c, font, align, rtl } = useTheme();
  const [focus, setFocus] = useState(false);
  const [height, setHeight] = useState(24);
  useEffect(() => { if (!value) setHeight(24); }, [value]);
  // On a keyboard, Enter sends and Shift+Enter starts a new line.
  const key = (e: TextInputKeyPressEvent) => {
    const native = e.nativeEvent as unknown as KeyboardEvent;
    if (Platform.OS === 'web' && native.key === 'Enter' && !native.shiftKey && !native.isComposing) { e.preventDefault(); onSend(); }
  };
  const ready = Boolean(value.trim()) && !busy;
  return (
    <Center style={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, borderRadius: 26, borderWidth: 1.5, borderColor: focus ? c.accent : c.borderStrong, backgroundColor: c.surface, paddingStart: 18, paddingEnd: 5, paddingVertical: 5 }}>
        <TextInput testID="message" {...hintDirection(rtl, value)} value={value} onChangeText={onChange} onKeyPress={key} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onContentSizeChange={(e) => setHeight(Math.min(120, Math.max(24, e.nativeEvent.contentSize.height)))}
          placeholder={t('chat.placeholder')} accessibilityLabel={t('chat.placeholder')} placeholderTextColor={c.faint} selectionColor={c.accent} multiline maxLength={MAX_MESSAGE} maxFontSizeMultiplier={1.5} submitBehavior={Platform.OS === 'web' ? undefined : 'submit'} returnKeyType="send" onSubmitEditing={Platform.OS === 'web' ? undefined : onSend}
          style={[{ flex: 1, fontSize: 16, lineHeight: 22, color: c.text, textAlign: align, paddingTop: 9, paddingBottom: 9, maxHeight: 130 }, Platform.OS === 'web' ? ({ height: value ? height : 40, outlineStyle: 'none', resize: 'none' } as object) : { minHeight: 40 }, font(400)]} />
        <Tap testID="send" onPress={onSend} disabled={!ready} accessibilityLabel={t('chat.send')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ready ? c.accent : c.surface3, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="up" size={20} color={ready ? c.onAccent : c.muted} stroke={2.4} />
        </Tap>
      </View>
    </Center>
  );
}
