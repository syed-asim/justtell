/** The pieces of a conversation with the assistant, shared by the first screen and the conversation. */
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { isRTL, MAX_MESSAGE, type ActionLog, type Message, type Task } from '@justtell/core';
import { useApp, useData } from '../state/app';
import { Icon, type IconName } from '../ui/icons';
import { Center, hintDirection, T, Tap } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { radius, useTheme, type Colors } from '../ui/theme';
import { TaskRow } from './task-row';

const LOG: Record<ActionLog['type'], [IconName, keyof Colors]> = { ADDED: ['plus', 'successInk'], UPDATED: ['edit', 'accentInk'], COMPLETED: ['check', 'successInk'], REOPENED: ['undo', 'accentInk'], DELETED: ['trash', 'dangerInk'], RESTORED: ['undo', 'successInk'] };
const FILTERS: Record<string, string> = { today: 'today', tomorrow: 'tomorrow', overdue: 'overdue' };

/** Sending a message: the text being written, whether an answer is on its way, and the answer. */
export function useSend() {
  const { errorText } = useApp();
  const { notify } = useOverlay();
  const client = useData();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<Message | null>, typed = ''): Promise<Message | null> => {
    if (busy) return null;
    setBusy(true);
    try { return await work(); } catch (e) { if (typed) setText((now) => now || typed); notify({ text: errorText(e) }); return null; } finally { setBusy(false); }
  };
  const send = (raw: string) => { const value = raw.trim(); if (!value || busy) return Promise.resolve(null); setText(''); return run(() => client.sendMessage(value), value); };
  /** The Undo button next to a reply. */
  const undo = () => run(() => client.undo());
  return { text, setText, busy, send, undo };
}

export function Bubble({ message: m, now, onUndo }: { message: Message; now: Date; onUndo?: () => void }) {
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

export const Card = ({ children }: { children: React.ReactNode }) => { const { c } = useTheme(); return <View style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.l, overflow: 'hidden' }}>{children}</View>; };

/** What the assistant did. Tasks that still exist are shown as they are now. */
export function LogCard({ log, now }: { log: ActionLog[]; now: Date }) {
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

export function Results({ ids, total, filter, now, tasks }: { ids: string[]; total: number; filter: string; now: Date; tasks: Task[] }) {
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

export function Thinking({ text }: { text?: string }) {
  const { t } = useApp();
  return <View style={{ paddingHorizontal: 4, paddingTop: 14 }}><T color="muted" accessibilityLiveRegion="polite">{text || t('chat.thinking')}</T></View>;
}

/** The message box. `onTalk`: a microphone takes the place of Send while nothing is typed. `onMore`: a “+” for a photo or a pasted text. */
export function Composer({ value, onChange, onSend, busy, onTalk, onMore }: { value: string; onChange: (v: string) => void; onSend: () => void; busy: boolean; onTalk?: () => void; onMore?: () => void }) {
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
  const talk = onTalk && !value.trim() ? onTalk : null;
  return (
    <Center style={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, borderRadius: 26, borderWidth: 1.5, borderColor: focus ? c.accent : c.borderStrong, backgroundColor: c.surface, paddingStart: onMore ? 5 : 18, paddingEnd: 5, paddingVertical: 5 }}>
        {onMore ? (
          <Tap testID="more" onPress={onMore} disabled={busy} accessibilityLabel={t('read.more')} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={22} color={busy ? c.faint : c.text2} stroke={2.1} />
          </Tap>
        ) : null}
        <TextInput testID="message" {...hintDirection(rtl, value)} value={value} onChangeText={onChange} onKeyPress={key} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onContentSizeChange={(e) => setHeight(Math.min(120, Math.max(24, e.nativeEvent.contentSize.height)))}
          placeholder={t('chat.placeholder')} accessibilityLabel={t('chat.placeholder')} placeholderTextColor={c.faint} selectionColor={c.accent} multiline maxLength={MAX_MESSAGE} maxFontSizeMultiplier={1.5} submitBehavior={Platform.OS === 'web' ? undefined : 'submit'} returnKeyType="send" onSubmitEditing={Platform.OS === 'web' ? undefined : onSend}
          style={[{ flex: 1, fontSize: 16, lineHeight: 22, color: c.text, textAlign: align, paddingTop: 9, paddingBottom: 9, maxHeight: 130 }, Platform.OS === 'web' ? ({ height: value ? height : 40, outlineStyle: 'none', resize: 'none' } as object) : { minHeight: 40 }, font(400)]} />
        {talk ? (
          <Tap testID="talk" onPress={talk} disabled={busy} accessibilityLabel={t('voice.talk')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: busy ? c.surface3 : c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" size={20} color={busy ? c.muted : c.onAccent} stroke={2.2} />
          </Tap>
        ) : (
          <Tap testID="send" onPress={onSend} disabled={!ready} accessibilityLabel={t('chat.send')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ready ? c.accent : c.surface3, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="up" size={20} color={ready ? c.onAccent : c.muted} stroke={2.4} />
          </Tap>
        )}
      </View>
    </Center>
  );
}
