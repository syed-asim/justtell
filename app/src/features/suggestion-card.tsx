/** A suggestion on the first screen: each change is a line that can be left out, and nothing happens before a yes. */
import { useState } from 'react';
import { View } from 'react-native';
import type { Offer, Task } from '@justtell/core';
import { useApp } from '../state/app';
import { Icon } from '../ui/icons';
import { T, Tap } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { clearsDay, linesOf, type Line } from './suggestion';

export function SuggestionCard({ offer, tasks, now, title, onYes, onNo }: { offer: Offer; tasks: Task[]; now: Date; /** Its sentence, when the top of the screen is saying something else. */ title: string; onYes: (skip: number[]) => void; onNo: () => void }) {
  const { t, language } = useApp();
  const { c, font } = useTheme();
  const [skip, setSkip] = useState<ReadonlySet<number>>(new Set());
  const lines = linesOf(offer, tasks, now, language);
  const mine = lines.filter((x) => x.index !== null);
  const left = mine.filter((x) => !skip.has(x.index!)).length;
  const toggle = (i: number) => setSkip((was) => { const next = new Set(was); if (!next.delete(i)) next.add(i); return next; });
  const yes = t(offer.kind === 'plan' ? 'offer.usePlan' : clearsDay(offer, skip, tasks, now) ? 'offer.clearDay' : 'offer.yes');
  const pill = { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' } as const;
  if (!mine.length) return null;
  return (
    <View testID={`suggestion-${offer.kind}`} style={{ backgroundColor: c.accentSoft, borderRadius: 22, paddingHorizontal: 16, paddingTop: title ? 16 : 8, paddingBottom: 16, gap: 10 }}>
      {title ? <T kind="strong" style={font(600)}>{title}</T> : null}
      <View>
        {lines.map((x, n) => <Row key={x.key} line={x} off={x.index !== null && skip.has(x.index)} last={n === lines.length - 1} onPress={x.index === null ? undefined : () => toggle(x.index!)} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap testID="suggestion-yes" disabled={!left} onPress={() => onYes([...skip])} accessibilityLabel={yes} style={[pill, { flex: 1, backgroundColor: c.accent }]}><T kind="strong" center style={[{ color: c.onAccent }, font(600)]}>{yes}</T></Tap>
        <Tap testID="suggestion-no" onPress={onNo} accessibilityLabel={t('notice.notNow')} style={[pill, { backgroundColor: c.surface }]}><T kind="strong" center color="accentInk" style={font(600)}>{t('notice.notNow')}</T></Tap>
      </View>
      <T color="text2" style={{ fontSize: 14.5 }}>{[mine.length > 1 ? t('offer.tip') : '', mine.some((x) => x.guessed) ? t('offer.dotted') : ''].filter(Boolean).join(' ') || t('offer.tip')}</T>
    </View>
  );
}

/** One change. A line of the plan is a switch; a fixed appointment only stands there. */
function Row({ line: x, off, last, onPress }: { line: Line; off: boolean; last: boolean; onPress?: () => void }) {
  const { c, font } = useTheme();
  const fixed = !onPress;
  const ink = off || fixed ? c.muted : x.danger ? c.dangerInk : c.accentInk;
  const body = (
    <>
      <View style={[{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, !fixed && { borderWidth: 1.5, borderStyle: 'dashed', borderColor: off ? c.borderStrong : x.danger ? c.dangerInk : c.accent }]}>
        <Icon name={x.icon} size={14} color={ink} stroke={2.2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T style={[{ flex: 1 }, font(500), off && { textDecorationLine: 'line-through' }]} color={off ? 'muted' : fixed ? 'text2' : 'text'} numberOfLines={2}>{x.title}</T>
          {x.to ? <T style={[{ fontSize: 15, color: ink, flexShrink: 0, maxWidth: '50%' }, font(500), x.guessed && !off && { textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]} numberOfLines={2}>{x.to}</T> : null}
        </View>
        {x.more && !off ? <T testID="suggestion-message" color="text2" style={{ fontSize: 14.5 }} numberOfLines={3}>{x.more}</T> : null}
      </View>
    </>
  );
  const box = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border } as const;
  if (fixed) return <View testID={`fixed-${x.title}`} accessible accessibilityLabel={`${x.title}, ${x.to}`} style={box}>{body}</View>;
  return <Tap testID={`line-${x.title}`} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: !off }} accessibilityLabel={[x.title, x.to, x.more].filter(Boolean).join(', ')} style={box}>{body}</Tap>;
}
