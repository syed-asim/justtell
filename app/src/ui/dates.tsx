/** Choosing a day and a time. Our own, so they look and work the same on every phone. */
import { useState } from 'react';
import { View } from 'react-native';
import { addDays, formatNumber, formatTime, getLocale, pad2, parseDateKey, toDateKey, weekdayName } from '@justtell/core';
import { useApp } from '../state/app';
import { firstWeekday } from '../state/device';
import { IconButton, Segments, T, Tap } from './kit';
import { radius, useTheme } from './theme';

/** Arabic day names are too long to shorten, so they become a letter. */
export const shortDay = (day: number, language: string) => weekdayName(day, language, language === 'ar' ? 'narrow' : 'short').replace(/\.$/, '');

export function Calendar({ value, onChange, min }: { value: string | null; onChange: (key: string) => void; min?: string | null }) {
  const { c } = useTheme();
  const { t, language } = useApp();
  const today = toDateKey();
  const [month, setMonth] = useState(() => { const d = parseDateKey(value || min || today) || new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const week = firstWeekday();
  const start = addDays(month, -((month.getDay() - week + 7) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const rows = days[35]!.getMonth() === month.getMonth() ? 6 : days[28]!.getMonth() === month.getMonth() ? 5 : 4;
  const move = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="previous" label={t('form.previousMonth')} onPress={() => move(-1)} />
        <T kind="strong" center style={{ flex: 1 }} accessibilityLiveRegion="polite">{month.toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' })}</T>
        <IconButton icon="next" label={t('form.nextMonth')} onPress={() => move(1)} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {Array.from({ length: 7 }, (_, i) => <T key={i} kind="caption" color="muted" center numberOfLines={1} style={{ flex: 1, paddingVertical: 4 }}>{shortDay((week + i) % 7, language)}</T>)}
      </View>
      {Array.from({ length: rows }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {days.slice(r * 7, r * 7 + 7).map((d) => {
            const key = toDateKey(d); const on = key === value; const other = d.getMonth() !== month.getMonth(); const off = Boolean(min && key < min);
            return (
              <Tap key={key} testID={`day-${key}`} disabled={off} onPress={() => onChange(key)} accessibilityLabel={d.toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} accessibilityState={{ selected: on, disabled: off }} style={{ flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : 'transparent', ...(key === today && !on ? { borderWidth: 1.5, borderColor: c.accent } : {}) }}>
                  <T kind="label" style={{ fontSize: 15 }} color={on ? 'onAccent' : other ? 'faint' : 'text'}>{formatNumber(d.getDate(), language)}</T>
                </View>
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const uses12Hours = () => /[^\d\s:.٠-٩۰-۹०-९০-৯]/.test(formatTime('15:00')) && !formatTime('15:00').includes('15');

export function TimePicker({ value, onChange }: { value: string | null; onChange: (time: string) => void }) {
  const { c } = useTheme();
  const { language } = useApp();
  const twelve = uses12Hours();
  const [h, m] = (value || '09:00').split(':').map(Number) as [number, number];
  const set = (hour: number, minute: number) => onChange(`${pad2(hour)}:${pad2(minute)}`);
  const step = (by: number) => { const n = (h * 60 + m + by + 1440) % 1440; set(Math.floor(n / 60), n % 60); };
  const pm = h >= 12;
  const hours = twelve ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : Array.from({ length: 24 }, (_, i) => i);
  const half = (time: string) => formatTime(time).replace(/[\d:.٠-٩۰-۹०-९০-৯]+/g, '').trim();
  const cell = (key: string, label: string, name: string, on: boolean, press: () => void, wide: `${number}%`) => (
    <View key={key} style={{ width: wide, padding: 2 }}>
      <Tap testID={key} onPress={press} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: on }} style={{ height: 40, borderRadius: radius.s + 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
        <T kind="label" color={on ? 'onAccent' : 'text'}>{label}</T>
      </Tap>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <IconButton icon="minus" label={`− ${formatNumber(1, language)}`} tint="surface2" size={38} iconSize={17} onPress={() => step(-1)} />
        <T kind="title" center style={{ minWidth: 130 }} accessibilityLiveRegion="polite">{formatTime(value || '09:00')}</T>
        <IconButton icon="plus" label={`+ ${formatNumber(1, language)}`} tint="surface2" size={38} iconSize={17} onPress={() => step(1)} />
      </View>
      {twelve ? <Segments label={formatTime(value || '09:00')} value={pm ? 'pm' : 'am'} onChange={(v) => set((h % 12) + (v === 'pm' ? 12 : 0), m)} options={[{ value: 'am', label: half('09:00') || 'AM' }, { value: 'pm', label: half('21:00') || 'PM' }]} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
        {hours.map((n) => { const hour = twelve ? (n % 12) + (pm ? 12 : 0) : n; return cell(`hour-${n}`, formatNumber(n, language), formatTime(`${pad2(hour)}:00`), h === hour, () => set(hour, value ? m : 0), twelve ? '16.66%' : '12.5%'); })}
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 }}>
        {Array.from({ length: 12 }, (_, i) => i * 5).map((n) => cell(`minute-${n}`, `:${n < 10 ? formatNumber(0, language) : ''}${formatNumber(n, language)}`, formatTime(`${pad2(h)}:${pad2(n)}`), Boolean(value) && m === n, () => set(h, n), '16.66%'))}
      </View>
    </View>
  );
}
