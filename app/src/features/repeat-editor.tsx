/** When a task comes back: a few common choices, and everything else under Custom. */
import { useState } from 'react';
import { View } from 'react-native';
import { MAX_HOURS, capital, formatNumber, formatTime, isLastOfMonth, parseDateKey, span, toDateKey, unitName, weekdayName, type Repeat } from '@justtell/core';
import { useApp } from '../state/app';
import { firstWeekday } from '../state/device';
import { Calendar, TimePicker, shortDay } from '../ui/dates';
import { IconButton, Pills, Segments, Switch, T, Tap } from '../ui/kit';
import { useTheme } from '../ui/theme';

export type Rule = Pick<Repeat, 'freq' | 'every' | 'from'> & { days?: number[]; monthBy?: Repeat['monthBy']; until?: string | null; limit?: number | null; first?: string | null; last?: string | null };
const WORKDAYS = [1, 2, 3, 4, 5];
const plain = (r: Rule) => (r.every || 1) === 1 && r.from !== 'completion' && !r.until && !r.limit;
type Preset = 'none' | 'day' | 'workdays' | 'custom';
const presetOf = (r: Rule | null): Preset => (!r ? 'none' : plain(r) && r.freq === 'day' ? 'day' : plain(r) && r.freq === 'week' && [...(r.days || [])].sort().join() === WORKDAYS.join() ? 'workdays' : 'custom');

export function RepeatEditor({ value, date, onChange }: { value: Rule | null; date: string | null; onChange: (r: Rule | null) => void }) {
  const { t, language } = useApp();
  const { c } = useTheme();
  const [custom, setCustom] = useState(presetOf(value) === 'custom');
  const preset = custom && value ? 'custom' : presetOf(value);
  const anchor = parseDateKey(date || toDateKey())!;
  const choose = (p: Preset) => {
    setCustom(p === 'custom');
    if (p === 'none') onChange(null);
    else if (p === 'day') onChange({ freq: 'day', every: 1, from: 'schedule' });
    else if (p === 'workdays') onChange({ freq: 'week', every: 1, from: 'schedule', days: WORKDAYS });
    else onChange(value || { freq: 'week', every: 1, from: 'schedule', days: [anchor.getDay()] });
  };
  const set = (changes: Partial<Rule>) => onChange({ ...value!, ...changes });
  // Hours stay inside a day: at most every 23. The task's own time is the first one.
  const setFreq = (freq: Repeat['freq']) => onChange({ freq, every: freq === 'hour' ? Math.min(value!.every, MAX_HOURS) : value!.every, from: value!.from, until: value!.until, limit: value!.limit, ...(freq === 'week' ? { days: [anchor.getDay()] } : freq === 'month' ? { monthBy: 'date' } : {}) });
  const ends = value?.limit ? 'times' : value?.until ? 'date' : 'never';
  const setEnds = (v: 'never' | 'date' | 'times') => set({ until: v === 'date' ? toDateKey(new Date(anchor.getFullYear(), anchor.getMonth() + 1, anchor.getDate())) : null, limit: v === 'times' ? 10 : null });
  const week = firstWeekday();

  return (
    <View style={{ gap: 16 }}>
      <Pills label={t('repeat.title')} prefix="repeat" value={preset} onChange={choose} options={(['none', 'day', 'workdays', 'custom'] as const).map((p) => ({ value: p, label: t(`repeat.${p}`) }))} />
      {preset === 'custom' && value ? (
        <View style={{ gap: 16 }}>
          <Stepper label={t('repeat.every')} value={value.every} max={value.freq === 'hour' ? MAX_HOURS : 99} text={span(value.every, value.freq, language)} onChange={(every) => set({ every })} />
          <Segments label={t('repeat.every')} value={value.freq} onChange={setFreq} options={(['hour', 'day', 'week', 'month', 'year'] as const).map((f) => ({ value: f, label: unitName(f, language) }))} />
          {value.freq === 'week' && value.from !== 'completion' ? (
            <View style={{ gap: 8 }}>
              <T kind="label" color="text2">{t('repeat.days')}</T>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {Array.from({ length: 7 }, (_, i) => (week + i) % 7).map((d) => {
                  const days = value.days || []; const on = days.includes(d);
                  const next = on ? days.filter((x) => x !== d) : [...days, d].sort();
                  return (
                    <Tap key={d} testID={`weekday-${d}`} onPress={() => { if (next.length) set({ days: next }); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={weekdayName(d, language)} style={{ flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
                      <T kind="caption" numberOfLines={1} adjustsFontSizeToFit color={on ? 'onAccent' : 'text2'}>{shortDay(d, language)}</T>
                    </Tap>
                  );
                })}
              </View>
            </View>
          ) : null}
          {value.freq === 'month' && value.from !== 'completion' ? (
            <Segments label={t('repeat.month')} value={value.monthBy === 'date' || !value.monthBy ? 'date' : 'weekday'} onChange={(v) => set({ monthBy: v === 'date' ? 'date' : isLastOfMonth(anchor) ? 'lastWeekday' : 'weekday' })} options={[{ value: 'date', label: t('repeat.sameDate') }, { value: 'weekday', label: t('repeat.sameWeekday') }]} />
          ) : null}
          {value.freq === 'hour' ? (
            // Every few hours, but not into the night: the time after which there is none that day.
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T style={{ flex: 1, fontSize: 15 }}>{capital(t('repeat.lastAt', { time: value.last ? formatTime(value.last) : '' }).trim(), language)}</T>
                <Switch label={capital(t('repeat.lastAt', { time: '' }).trim(), language)} value={Boolean(value.last)} onChange={(on) => set({ last: on ? '18:00' : null })} />
              </View>
              {value.last ? <TimePicker value={value.last} onChange={(last) => set({ last })} /> : null}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1, fontSize: 15 }}>{t('repeat.fromDone')}</T>
            <Switch label={t('repeat.fromDone')} value={value.from === 'completion'} onChange={(v) => set({ from: v ? 'completion' : 'schedule' })} />
          </View>
          <View style={{ gap: 8 }}>
            <T kind="label" color="text2">{t('repeat.ends')}</T>
            <Pills label={t('repeat.ends')} prefix="ends" value={ends} onChange={setEnds} options={[{ value: 'never', label: t('repeat.never') }, { value: 'date', label: t('repeat.onDate') }, { value: 'times', label: t('repeat.afterTimes') }]} />
            {ends === 'times' ? <Stepper bare label={t('repeat.afterTimes')} value={value.limit!} max={999} text={`× ${formatNumber(value.limit!, language)}`} onChange={(limit) => set({ limit })} /> : null}
            {ends === 'date' ? <Calendar value={value.until!} min={date || toDateKey()} onChange={(until) => set({ until })} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Stepper({ label, value, max, text, onChange, bare }: { bare?: boolean; label: string; value: number; max: number; text: string; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {bare ? null : <T kind="label" color="text2" style={{ flex: 1 }}>{label}</T>}
      <IconButton icon="minus" label={`${label} −`} tint="surface2" size={38} iconSize={17} disabled={value <= 1} onPress={() => onChange(value - 1)} />
      <T kind="strong" center style={{ minWidth: 92 }} accessibilityLiveRegion="polite">{text}</T>
      <IconButton icon="plus" label={`${label} +`} tint="surface2" size={38} iconSize={17} disabled={value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}
