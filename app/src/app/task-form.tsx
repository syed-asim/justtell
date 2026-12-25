/** Every setting of a task: for a new task added by hand, and behind "All settings" of an existing one. */
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ALERT_REPEATS, TaskError, addDays, canonical, combineDateTime, formatDueLabel, formatTime, offsetLabel, relativeDayLabel, capital, repeatLabel, span, toDateKey, toTimeKey, type Priority, type Task, type TaskInput } from '@justtell/core';
import { RepeatEditor, type Rule } from '../features/repeat-editor';
import { useTaskActions } from '../features/task-row';
import { useApp, useData } from '../state/app';
import { Calendar, TimePicker } from '../ui/dates';
import type { IconName } from '../ui/icons';
import { Button, Center, Chip, ChipRow, Field, Group, IconButton, Row, Segments, Switch, T } from '../ui/kit';
import { Picker, useOverlay } from '../ui/overlay';
import { hairline, useTheme } from '../ui/theme';

interface Draft { title: string; description: string; dueDate: string | null; dueTime: string | null; priority: Priority; category: string; stage: string; repeat: Rule | null; reminderEnabled: boolean; reminderOffset: Task['reminderOffset']; reminderAt: string | null; alarmSound: boolean; alertRepeat: number }
type Part = 'date' | 'time' | 'repeat' | 'remindDate' | 'remindTime' | null;
const OFFSETS = [0, 5, 10, 30, 60, 120, 1440, 2880, 10080];

const draftOf = (task: Task | null, params: Record<string, string | undefined>): Draft => (task ? {
  title: task.title, description: task.description, dueDate: task.dueDate, dueTime: task.dueTime, priority: task.priority, category: task.category || '', stage: task.stage, repeat: task.repeat,
  reminderEnabled: task.reminderEnabled, reminderOffset: task.reminderOffset, reminderAt: task.reminderOffset === 'custom' ? task.reminderAt : null, alarmSound: task.alarmSound, alertRepeat: task.alertRepeat,
} : { title: '', description: '', dueDate: params.date || null, dueTime: null, priority: 'medium', category: params.category || '', stage: params.stage || 'todo', repeat: null, reminderEnabled: true, reminderOffset: null, reminderAt: null, alarmSound: false, alertRepeat: 0 });

export default function TaskFormScreen() {
  const params = useLocalSearchParams<{ id?: string; date?: string; category?: string; stage?: string }>();
  const { t, language } = useApp();
  const { c, stage: stageColor } = useTheme();
  const { ask, notify } = useOverlay();
  const { tasks: engine } = useData();
  const { remove } = useTaskActions();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [original] = useState(() => (params.id ? engine.getTask(params.id) : null));
  const [first] = useState(() => draftOf(original, params));
  const [d, setDraft] = useState(first);
  const [part, setPart] = useState<Part>(null);
  const [more, setMore] = useState(() => Boolean(original && (original.alarmSound || original.alertRepeat || (original.stage !== 'todo' && original.stage !== 'done'))));
  const [sheet, setSheet] = useState<'reminder' | 'again' | 'stage' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const gone = Boolean(params.id) && !original;

  const set = (changes: Partial<Draft>) => { setDraft((now) => ({ ...now, ...changes })); setError(null); };
  const toggle = (p: Part) => setPart(part === p ? null : p);
  const changed = canonical(d) !== canonical(first) || Boolean(newCategory?.trim());
  const leave = () => { setLeaving(true); setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/tasks')), 0); };
  usePreventRemove(changed && !leaving, ({ repeat }) => {
    void ask({ title: t('form.discardAsk'), confirm: t('form.discard'), cancel: t('form.keep'), danger: true }).then((yes) => { if (yes) { setLeaving(true); setTimeout(repeat, 0); } });
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/tasks'));

  const save = () => {
    if (!d.title.trim()) { setError(t('form.titleNeeded')); scroll.current?.scrollTo({ y: 0 }); return; }
    const next: TaskInput = { ...d, title: d.title.trim(), description: d.description.trim(), category: newCategory?.trim() || d.category || null, reminderAt: d.reminderOffset === 'custom' ? d.reminderAt : null };
    // A repeating task needs a day to start from; the core picks the first one that fits.
    if (d.repeat && !d.dueDate && d.repeat.freq !== 'week') next.dueDate = toDateKey();
    try {
      if (original) {
        // Send only what was changed here, so an edit made meanwhile on another phone is kept.
        const was = draftOf(original, {}) as unknown as Record<string, unknown>;
        const changes = Object.fromEntries(Object.entries(next).filter(([k, v]) => canonical(v ?? null) !== canonical((k === 'category' ? was[k] || null : was[k]) ?? null)));
        if (Object.keys(changes).length) engine.updateTask(original.id, changes);
      } else engine.createTask(next, 'manual');
      notify({ text: t('tasks.saved') });
      leave();
    } catch (e) {
      const code = e instanceof TaskError ? e.code : 'invalid';
      setError(t(`error.${code}`) === `error.${code}` ? t('error.invalid') : t(`error.${code}`));
      scroll.current?.scrollTo({ y: 0 });
    }
  };
  const destroy = async () => { if (original && (await ask({ title: t('form.deleteAsk'), body: original.title, confirm: t('delete'), danger: true }))) { remove([original]); leave(); } };

  const dates = { today: toDateKey(), tomorrow: toDateKey(addDays(new Date(), 1)) };
  const custom = d.reminderOffset === 'custom';
  const at = d.reminderAt ? new Date(d.reminderAt) : null;
  const setAt = (date: string, time: string) => set({ reminderAt: combineDateTime(date, time)!.toISOString() });
  const canRemind = Boolean(d.dueDate) || custom;
  const reminder = !d.reminderEnabled || !canRemind ? t('form.none') : custom ? (at ? formatDueLabel({ dueDate: toDateKey(at), dueTime: toTimeKey(at) }) : t('offset.custom')) : offsetLabel(d.reminderOffset as number | null, language);
  const pickReminder = (v: string) => {
    if (v === 'none') set({ reminderEnabled: false, reminderOffset: null, reminderAt: null, alarmSound: false, alertRepeat: 0 });
    else if (v === 'custom') { const base = combineDateTime(d.dueDate || dates.tomorrow, d.dueTime || '09:00')!; set({ reminderEnabled: true, reminderOffset: 'custom', reminderAt: base.toISOString() }); setPart('remindDate'); } else set({ reminderEnabled: true, reminderOffset: v === '0' ? null : Number(v), reminderAt: null });
  };
  const categories = engine.getCategories();
  const stage = engine.getStage(d.stage);

  if (gone) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
        <T kind="heading" center>{t('error.gone')}</T><Button small kind="soft" title={t('back')} onPress={close} />
      </View>
    );
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.sunken }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <View style={{ paddingTop: insets.top + 8, paddingBottom: 6 }}>
        <Center style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6 }}>
          <IconButton testID="close" icon="close" label={t('close')} onPress={close} />
          <T kind="heading" accessibilityRole="header" style={{ flex: 1 }}>{original ? t('form.edit') : t('form.new')}</T>
          <Button testID="save" small title={t('save')} onPress={save} disabled={Boolean(original) && !changed} style={{ paddingHorizontal: 18 }} />
        </Center>
      </View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 40, gap: 18, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <View style={{ gap: 10 }}>
          <Field testID="title" accessibilityLabel={t('form.title')} placeholder={t('form.titleHint')} value={d.title} onChangeText={(title) => set({ title })} error={error} autoFocus={!original} multiline submitBehavior="blurAndSubmit" maxLength={200} style={{ fontSize: 18, minHeight: 56 }} />
          <Field testID="notes" accessibilityLabel={t('form.notes')} placeholder={t('form.notes')} value={d.description} onChangeText={(description) => set({ description })} multiline maxLength={2000} style={{ minHeight: 76, textAlignVertical: 'top' }} />
        </View>

        <Group>
          <Row testID="date" icon="calendar" title={t('form.date')} value={d.dueDate ? capital(relativeDayLabel(d.dueDate), language) : t('form.none')} tone={d.dueDate ? 'accentInk' : 'muted'} onPress={() => toggle('date')} open={part === 'date'} last={part === 'date'} />
          <Expand show={part === 'date'}>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip label={t('filter.today')} on={d.dueDate === dates.today} onPress={() => set({ dueDate: dates.today })} />
              <Chip label={t('filter.tomorrow')} on={d.dueDate === dates.tomorrow} onPress={() => set({ dueDate: dates.tomorrow })} />
              {d.dueDate ? <Chip testID="no-date" icon="close" label={t('form.clearDate')} onPress={() => { set({ dueDate: null, dueTime: null, repeat: null }); setPart(null); }} /> : null}
            </View>
            <Calendar key={d.dueDate?.slice(0, 7)} value={d.dueDate} onChange={(dueDate) => set({ dueDate })} />
          </Expand>
          <Row testID="time" icon="clock" title={t('form.time')} value={d.dueTime ? formatTime(d.dueTime) : t('form.none')} tone={d.dueTime ? 'accentInk' : 'muted'} onPress={() => { if (part !== 'time' && !d.dueTime) set({ dueTime: '09:00', dueDate: d.dueDate || dates.today }); toggle('time'); }} open={part === 'time'} last={part === 'time'} />
          <Expand show={part === 'time'}>
            <TimePicker value={d.dueTime} onChange={(dueTime) => set({ dueTime, dueDate: d.dueDate || dates.today })} />
            {d.dueTime ? <View style={{ alignItems: 'flex-start' }}><Chip testID="no-time" icon="close" label={t('form.clearTime')} onPress={() => { set({ dueTime: null }); setPart(null); }} /></View> : null}
          </Expand>
          <Row testID="repeat" icon="repeat" title={t('repeat.title')} value={d.repeat ? repeatLabel({ ...d.repeat, start: d.dueDate || dates.today }, language) : t('repeat.none')} tone={d.repeat ? 'accentInk' : 'muted'} onPress={() => toggle('repeat')} open={part === 'repeat'} last={part === 'repeat'} />
          <Expand show={part === 'repeat'}><RepeatEditor value={d.repeat} date={d.dueDate} onChange={(repeat) => set({ repeat })} /></Expand>
          <Row testID="reminder" icon="bell" title={t('form.reminder')} value={reminder} tone={d.reminderEnabled && canRemind ? 'accentInk' : 'muted'} onPress={() => setSheet('reminder')} last={!custom} />
          {custom ? (
            <>
              <Row testID="remind-date" title={t('form.remindAt')} value={at ? relativeDayLabel(toDateKey(at)) : t('form.none')} tone="accentInk" onPress={() => toggle('remindDate')} open={part === 'remindDate'} />
              <Expand show={part === 'remindDate'}><Calendar value={at ? toDateKey(at) : null} min={dates.today} onChange={(k) => setAt(k, at ? toTimeKey(at) : '09:00')} /></Expand>
              <Row testID="remind-time" title={t('form.time')} value={at ? formatTime(toTimeKey(at)) : t('form.none')} tone="accentInk" onPress={() => toggle('remindTime')} open={part === 'remindTime'} last />
              <Expand show={part === 'remindTime'}><TimePicker value={at ? toTimeKey(at) : null} onChange={(k) => setAt(at ? toDateKey(at) : dates.tomorrow, k)} /></Expand>
            </>
          ) : null}
        </Group>

        <Block label={t('form.priority')}>
          <Segments onGrey label={t('form.priority')} value={d.priority} onChange={(priority) => set({ priority })} options={(['low', 'medium', 'high'] as const).map((p) => ({ value: p, label: t(`priority.${p}`), ...(p === 'high' ? { color: c.high } : {}) }))} />
        </Block>

        <Block label={t('form.category')}>
          <View style={{ marginHorizontal: -16 }}>
            <ChipRow pad={16}>
              {categories.map((x) => <Chip onGrey key={x.name} label={x.name} on={d.category === x.name && newCategory === null} onPress={() => { setNewCategory(null); set({ category: d.category === x.name && newCategory === null ? '' : x.name }); }} />)}
              {d.category && !categories.some((x) => x.name === d.category) ? <Chip onGrey label={d.category} on={newCategory === null} onPress={() => set({ category: '' })} /> : null}
              <Chip onGrey testID="new-category" icon="plus" label={t('form.newCategory')} on={newCategory !== null} onPress={() => setNewCategory(newCategory === null ? '' : null)} />
            </ChipRow>
          </View>
          {newCategory !== null ? <Field testID="category-name" autoFocus accessibilityLabel={t('form.newCategory')} placeholder={t('form.newCategory')} value={newCategory} onChangeText={setNewCategory} maxLength={30} /> : null}
        </Block>

        {more ? (
          <Group title={t('form.more')}>
            <Row testID="stage" icon="board" title={t('form.stage')} value={stage?.name || ''} onPress={() => setSheet('stage')} />
            <Row icon="alarm" title={t('form.alarm')} detail={t('form.alarmHint')} right={<Switch label={t('form.alarm')} value={d.alarmSound} onChange={(alarmSound) => set({ alarmSound, ...(alarmSound ? { reminderEnabled: true } : {}) })} />} />
            <Row testID="again" icon="sync" title={t('form.again')} value={d.alertRepeat ? t('form.againEvery').replace('{span}', span(d.alertRepeat, 'minute', language)) : t('form.againNone')} onPress={() => setSheet('again')} last />
          </Group>
        ) : <Button testID="more" kind="text" small icon="plus" title={t('form.more')} onPress={() => setMore(true)} />}

        {original ? <Group><Row testID="delete" icon="trash" title={t('delete')} danger onPress={destroy} last /></Group> : null}
      </ScrollView>

      <Picker open={sheet === 'reminder'} onClose={() => setSheet(null)} title={t('form.reminder')} value={!d.reminderEnabled || !canRemind ? 'none' : custom ? 'custom' : String(d.reminderOffset ?? 0)} onPick={pickReminder}
        options={[{ value: 'none', label: t('form.none') }, ...(d.dueDate ? [...new Set([...OFFSETS, ...(typeof d.reminderOffset === 'number' ? [d.reminderOffset] : [])])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: offsetLabel(n, language) })) : []), { value: 'custom', label: t('offset.custom') }]} />
      <Picker open={sheet === 'again'} onClose={() => setSheet(null)} title={t('form.again')} value={d.alertRepeat} onPick={(alertRepeat) => set({ alertRepeat, ...(alertRepeat ? { reminderEnabled: true } : {}) })}
        options={ALERT_REPEATS.map((n) => ({ value: n, label: n ? t('form.againEvery').replace('{span}', span(n, 'minute', language)) : t('form.againNone') }))} />
      <Picker open={sheet === 'stage'} onClose={() => setSheet(null)} title={t('form.stage')} value={d.stage} onPick={(v) => set({ stage: v })} options={engine.getStages().map((s) => ({ value: s.id, label: s.name, color: stageColor(s.color), icon: undefined as IconName | undefined }))} />
    </KeyboardAvoidingView>
  );
}

function Expand({ show, children }: { show: boolean; children: ReactNode }) {
  const { c } = useTheme();
  return show ? <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 18, gap: 14, borderBottomWidth: hairline, borderBottomColor: c.borderStrong }}>{children}</View> : null;
}

const Block = ({ label, children }: { label: string; children: ReactNode }) => <View style={{ gap: 8 }}><T kind="label" color="muted" style={{ paddingHorizontal: 4 }}>{label}</T>{children}</View>;
