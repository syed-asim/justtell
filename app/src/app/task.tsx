/** One task, as a sentence. Tap a part to change it; every other setting is behind "All settings". */
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskError, addDays, capital, formatDueLabel, formatTime, offsetLabel, parseDateKey, relativeDayLabel, repeatLabel, toDateKey, toTimeKey, type Repeat, type Task, type TaskInput } from '@justtell/core';
import { DraftCard } from '../features/draft-card';
import { useTaskActions } from '../features/task-row';
import { useApp, useData, useNow } from '../state/app';
import { localeFor } from '../state/device';
import { Calendar, TimePicker } from '../ui/dates';
import { Icon, type IconName } from '../ui/icons';
import { Button, Center, T, Tap } from '../ui/kit';
import { Sheet, useOverlay } from '../ui/overlay';
import { TopBar } from '../ui/top-bar';
import { useTheme } from '../ui/theme';

type Part = 'day' | 'time' | 'reminder' | 'repeat';
interface Choice { key: string; label: string; on?: boolean; icon?: IconName; run: () => void }
const TIMES = ['09:00', '12:00', '15:00', '18:00', '21:00'];
const OFFSETS = [0, 10, 30, 60, 1440];
const WORKDAYS = [1, 2, 3, 4, 5];

/** Which of the simple choices a repeat is, or "custom" for anything else. */
function repeatKind(r: Repeat | null): 'none' | 'day' | 'workdays' | 'week' | 'month' | 'custom' {
  if (!r) return 'none';
  if ((r.every || 1) !== 1 || r.from === 'completion' || r.until || r.limit) return 'custom';
  const days = [...(r.days || [])].sort().join();
  if (r.freq === 'day') return 'day';
  if (r.freq === 'week') return days === WORKDAYS.join() ? 'workdays' : (r.days || []).length <= 1 ? 'week' : 'custom';
  return r.freq === 'month' && (!r.monthBy || r.monthBy === 'date') ? 'month' : 'custom';
}

export default function TaskScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { t, language } = useApp();
  const { c, font, tall } = useTheme();
  const { ask, notify } = useOverlay();
  const { tasks: engine } = useData();
  const now = useNow();
  const { toggle, remove } = useTaskActions();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [part, setPart] = useState<Part | null>(null);
  const [sheet, setSheet] = useState<'date' | 'time' | null>(null);
  const [time, setTime] = useState('09:00');

  const task = params.id ? engine.getTask(params.id) : null;
  const seen = useRef(Boolean(task));
  const leaving = useRef(false);
  const close = () => { if (leaving.current) return; leaving.current = true; if (router.canGoBack()) router.back(); else router.replace('/'); };
  // Deleted from "All settings", or on another phone: there is nothing left to show.
  useEffect(() => { if (!task && seen.current) close(); });

  if (!params.id) return <Redirect href="/task-form" />;
  if (!task) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
        <T kind="heading" center>{t('error.gone')}</T><Button small kind="soft" title={t('back')} onPress={close} />
      </View>
    );
  }

  const done = task.status === 'completed';
  const today = toDateKey(now);
  const tomorrow = toDateKey(addDays(now, 1));
  const custom = task.reminderOffset === 'custom';
  const lower = (text: string) => text.charAt(0).toLocaleLowerCase(localeFor(language)) + text.slice(1);
  const change = (changes: TaskInput) => {
    try { engine.updateTask(task.id, changes); } catch (e) { const code = e instanceof TaskError ? e.code : 'invalid'; notify({ text: t(`error.${code}`) === `error.${code}` ? t('error.invalid') : t(`error.${code}`) }); }
  };
  const repeat = (rule: TaskInput['repeat']) => change({ repeat: rule, ...(rule && !task.dueDate ? { dueDate: today } : {}) });
  const weekday = (parseDateKey(task.dueDate || today) || now).getDay();
  const kind = repeatKind(task.repeat);
  const settings = () => router.push({ pathname: '/task-form', params: { id: task.id } });
  const pick = (p: Part) => setPart((now_) => (now_ === p ? null : p));

  const remindAt = custom && task.reminderAt ? new Date(task.reminderAt) : null;
  const reminder = !task.reminderEnabled ? '' : custom ? (remindAt ? formatDueLabel({ dueDate: toDateKey(remindAt), dueTime: toTimeKey(remindAt) }, now) : '') : lower(offsetLabel(task.reminderOffset as number | null, language));
  const [before, after = ''] = t('task.reminder', { when: '\u0000' }).split('\u0000');

  // The sentence: the title, then the parts that can be changed. Dotted: the assistant guessed it.
  const words: { part: Part; text: string; before?: string; after?: string; guessed?: boolean }[] = [
    { part: 'day', text: task.dueDate ? relativeDayLabel(task.dueDate, now) : t('task.noDay'), guessed: task.guessed.includes('date') },
    ...(task.dueDate ? [{ part: 'time' as const, text: task.dueTime ? formatTime(task.dueTime) : t('task.anyTime'), guessed: task.guessed.includes('time') }] : []),
    ...(task.dueDate || custom ? [reminder ? { part: 'reminder' as const, text: reminder, before, after } : { part: 'reminder' as const, text: t('task.noReminder') }] : []),
    ...(task.repeat ? [{ part: 'repeat' as const, text: lower(repeatLabel(task.repeat, language)) }] : []),
  ];

  const choices: Record<Part, Choice[]> = {
    day: [
      { key: 'today', label: t('filter.today'), on: task.dueDate === today, run: () => change({ dueDate: today }) },
      { key: 'tomorrow', label: t('filter.tomorrow'), on: task.dueDate === tomorrow, run: () => change({ dueDate: tomorrow }) },
      ...(task.dueDate && task.dueDate !== today && task.dueDate !== tomorrow ? [{ key: 'day-now', label: capital(relativeDayLabel(task.dueDate, now), language), on: true, run: () => {} }] : []),
      { key: 'pick-date', label: t('form.date'), icon: 'calendar', run: () => setSheet('date') },
      ...(task.dueDate ? [{ key: 'no-date', label: t('form.clearDate'), icon: 'close' as const, run: () => { change({ dueDate: null, dueTime: null, repeat: null }); setPart(null); } }] : []),
    ],
    time: [
      ...[...new Set([...TIMES, ...(task.dueTime ? [task.dueTime] : [])])].sort().map((x) => ({ key: `time-${x}`, label: formatTime(x), on: task.dueTime === x, run: () => change({ dueTime: x }) })),
      { key: 'pick-time', label: t('form.time'), icon: 'clock', run: () => { setTime(task.dueTime || '09:00'); setSheet('time'); } },
      ...(task.dueTime ? [{ key: 'no-time', label: t('form.clearTime'), icon: 'close' as const, run: () => change({ dueTime: null }) }] : []),
    ],
    reminder: [
      { key: 'remind-none', label: t('form.none'), on: !task.reminderEnabled, run: () => change({ reminderEnabled: false, reminderOffset: null, reminderAt: null, alarmSound: false, alertRepeat: 0 }) },
      ...(task.dueDate ? [...new Set([...OFFSETS, ...(typeof task.reminderOffset === 'number' ? [task.reminderOffset] : [])])].sort((a, b) => a - b).map((n) => ({
        key: `remind-${n}`, label: offsetLabel(n, language), on: task.reminderEnabled && !custom && (task.reminderOffset || 0) === n, run: () => change({ reminderEnabled: true, reminderOffset: n || null, reminderAt: null }),
      })) : []),
      { key: 'remind-custom', label: t('offset.custom'), icon: 'bell', on: task.reminderEnabled && custom, run: settings },
    ],
    repeat: [
      { key: 'repeat-none', label: t('repeat.none'), on: kind === 'none', run: () => repeat(null) },
      { key: 'repeat-day', label: t('repeat.day'), on: kind === 'day', run: () => repeat({ freq: 'day', every: 1, from: 'schedule' }) },
      { key: 'repeat-workdays', label: t('repeat.workdays'), on: kind === 'workdays', run: () => repeat({ freq: 'week', every: 1, from: 'schedule', days: WORKDAYS }) },
      { key: 'repeat-week', label: t('repeat.week'), on: kind === 'week', run: () => repeat({ freq: 'week', every: 1, from: 'schedule', days: [weekday] }) },
      { key: 'repeat-month', label: t('repeat.month'), on: kind === 'month', run: () => repeat({ freq: 'month', every: 1, from: 'schedule', monthBy: 'date' }) },
      { key: 'repeat-custom', label: t('repeat.custom'), icon: 'repeat', on: kind === 'custom', run: settings },
    ],
  };

  const size = { fontSize: 31, lineHeight: Math.round(44 * tall), letterSpacing: tall > 1 ? 0 : -0.6 };
  const extra = [task.priority === 'high' ? t('priority.high') : '', task.category || '', task.stage !== 'todo' && task.stage !== 'done' ? engine.getStage(task.stage)?.name || '' : ''].filter(Boolean).join(' · ');
  const destroy = async () => { if (await ask({ title: t('form.deleteAsk'), body: task.title, confirm: t('delete'), danger: true })) { remove([task]); close(); } };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar onBack={close} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
        <Center style={{ flex: 1, paddingHorizontal: 22, paddingTop: 10, paddingBottom: insets.bottom + 20, gap: 18 }}>
          {/* One flowing text. Screen readers get the parts as actions of the sentence; keyboards can reach each one. */}
          <T testID="sentence" accessibilityRole="header" style={[size, font(600)]} accessibilityActions={words.map((w) => ({ name: w.part, label: `${t('edit')}: ${w.before || ''}${w.text}${w.after || ''}` }))} onAccessibilityAction={(e) => pick(e.nativeEvent.actionName as Part)}>
            <T style={[size, font(600), done && { textDecorationLine: 'line-through', color: c.muted }]}>{task.title}</T>
            {words.map((w) => (
              <Fragment key={w.part}>
                {' '}
                {w.before ? <T style={[size, { color: c.muted }, font(400)]}>{w.before}</T> : null}
                <T testID={`part-${w.part}`} onPress={() => pick(w.part)} suppressHighlighting {...(Platform.OS === 'web' ? ({ role: 'button', tabIndex: 0, 'aria-expanded': part === w.part, onKeyDown: (e: { key: string; preventDefault(): void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(w.part); } } } as object) : {})}
                  style={[size, { color: c.accentInk }, font(600), part === w.part && { backgroundColor: c.accentSoft }, w.guessed && !done && { textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]}>{w.text}</T>
                {w.after ? <T style={[size, { color: c.muted }, font(400)]}>{w.after}</T> : null}
              </Fragment>
            ))}
          </T>

          {part ? (
            <View testID="choices" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {choices[part].map((x) => (
                <Tap key={x.key} testID={x.key} onPress={x.run} accessibilityLabel={x.label} accessibilityState={{ selected: Boolean(x.on) }} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: x.on ? c.accent : c.surface2 }}>
                  {x.icon ? <Icon name={x.icon} size={16} color={x.on ? c.onAccent : c.text2} /> : null}
                  <T style={[{ fontSize: 15, color: x.on ? c.onAccent : c.text }, font(600)]}>{x.label}</T>
                </Tap>
              ))}
            </View>
          ) : !task.repeat && !done ? (
            <View style={{ flexDirection: 'row' }}>
              <Tap testID="add-repeat" onPress={() => setPart('repeat')} accessibilityLabel={t('repeat.title')} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: c.surface2 }}>
                <Icon name="repeat" size={16} color={c.text2} /><T style={[{ fontSize: 15 }, font(600)]} color="text2">{t('repeat.title')}</T>
              </Tap>
            </View>
          ) : null}

          {task.draft ? <DraftCard task={task} /> : null}

          <View style={{ gap: 8 }}>
            {task.guessed.length && !done ? <T testID="guess-hint" color="muted" style={{ fontSize: 15 }}>{t('task.guess')}</T> : null}
            {task.said ? <T testID="said" color="muted" style={{ fontSize: 15 }}>{t('today.youSaid', { text: `“${task.said}”` })}</T> : null}
            {extra ? <T color="muted" style={{ fontSize: 15 }}>{extra}</T> : null}
            {task.description ? <T color="text2" style={{ fontSize: 15.5, paddingTop: 4 }} numberOfLines={8}>{task.description}</T> : null}
          </View>

          <View style={{ marginTop: 'auto', paddingTop: 12, gap: 6 }}>
            <Tap testID="finish" onPress={() => { toggle(task); close(); }} accessibilityLabel={t(done ? 'tasks.markOpen' : 'tasks.markDone')} style={{ minHeight: 52, borderRadius: 26, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}>
              <T kind="strong" center color="accentInk" style={font(600)}>{t(done ? 'tasks.markOpen' : 'tasks.markDone')}</T>
            </Tap>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Tap testID="all-settings" onPress={settings} accessibilityLabel={t('task.allSettings')} style={{ minHeight: 44, justifyContent: 'center' }}><T kind="strong" color="text2" style={font(600)}>{t('task.allSettings')}</T></Tap>
              <Tap testID="delete" onPress={destroy} accessibilityLabel={t('delete')} style={{ minHeight: 44, justifyContent: 'center' }}><T kind="strong" color="dangerInk" style={font(600)}>{t('delete')}</T></Tap>
            </View>
          </View>
        </Center>
      </ScrollView>

      <Sheet open={sheet === 'date'} onClose={() => setSheet(null)} title={t('form.date')}>
        <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}><Calendar key={task.dueDate?.slice(0, 7)} value={task.dueDate} onChange={(dueDate) => { change({ dueDate }); setSheet(null); }} /></View>
      </Sheet>
      <Sheet open={sheet === 'time'} onClose={() => setSheet(null)} title={t('form.time')}>
        <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 16 }}>
          <TimePicker value={time} onChange={setTime} />
          <Button testID="use-time" title={t('save')} onPress={() => { change({ dueTime: time }); setSheet(null); }} />
        </View>
      </Sheet>
    </View>
  );
}
