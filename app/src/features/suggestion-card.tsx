/** A suggestion on the first screen: each change is a line that can be left out, and nothing happens before a yes. */
import { useState } from 'react';
import { View } from 'react-native';
import { formatNumber, plural, type Offer, type Task } from '@justtell/core';
import { useApp } from '../state/app';
import { Icon } from '../ui/icons';
import { T, Tap } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { clearsDay, linesOf, type Line } from './suggestion';

/** What could not be read for certain starts left out, and is asked about. */
const unsureOf = (offer: Offer) => offer.actions.flatMap((a, i) => (a.do === 'add' && a.unsure ? [i] : []));

export function SuggestionCard({ offer, tasks, now, title, onYes, onNo }: { offer: Offer; tasks: Task[]; now: Date; /** Its sentence, when the top of the screen is saying something else. */ title: string; onYes: (skip: number[]) => void; onNo: () => void }) {
  const { t, language } = useApp();
  const { c, font } = useTheme();
  const [skip, setSkip] = useState<ReadonlySet<number>>(() => new Set(unsureOf(offer)));
  const [asking, setAsking] = useState<ReadonlySet<number>>(() => new Set(unsureOf(offer)));
  const found = offer.kind === 'found';
  const lines = linesOf(offer, tasks, now, language);
  const mine = lines.filter((x) => x.index !== null);
  const left = mine.filter((x) => !skip.has(x.index!)).length;
  const toggle = (i: number) => setSkip((was) => { const next = new Set(was); if (!next.delete(i)) next.add(i); return next; });
  const answer = (i: number, keep: boolean) => {
    setAsking((was) => { const next = new Set(was); next.delete(i); return next; });
    if (keep) setSkip((was) => { const next = new Set(was); next.delete(i); return next; });
  };
  const yes = found ? plural(language, 'offer.addN', left, { n: formatNumber(left, language) }) : t(offer.kind === 'plan' ? 'offer.usePlan' : clearsDay(offer, skip, tasks, now) ? 'offer.clearDay' : 'offer.yes');
  const no = t(found ? 'cancel' : 'notice.notNow');
  const tips = found
    ? [mine.some((x) => x.quote) ? t('offer.fromText') : '', mine.some((x) => x.guessed) ? t('offer.dotted') : ''].filter(Boolean).join(' ') || (mine.length > 1 ? t('offer.tip') : '')
    : [mine.length > 1 ? t('offer.tip') : '', mine.some((x) => x.guessed) ? t('offer.dotted') : ''].filter(Boolean).join(' ') || t('offer.tip');
  const pill = { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' } as const;
  if (!mine.length) return null;
  return (
    <View testID={`suggestion-${offer.kind}`} style={{ backgroundColor: c.accentSoft, borderRadius: 22, paddingHorizontal: 16, paddingTop: title ? 16 : 8, paddingBottom: 16, gap: 10 }}>
      {title ? <T kind="strong" style={font(600)}>{title}</T> : null}
      <View>
        {lines.map((x, n) => (x.index !== null && asking.has(x.index)
          ? <Question key={x.key} line={x} last={n === lines.length - 1} onAnswer={(keep) => answer(x.index!, keep)} />
          : <Row key={x.key} line={x} off={x.index !== null && skip.has(x.index)} last={n === lines.length - 1} onPress={x.index === null ? undefined : () => toggle(x.index!)} />))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap testID="suggestion-yes" disabled={!left} onPress={() => onYes([...skip])} accessibilityLabel={yes} style={[pill, { flex: 1, backgroundColor: c.accent, opacity: left ? 1 : 0.45 }]}><T kind="strong" center style={[{ color: c.onAccent }, font(600)]}>{yes}</T></Tap>
        <Tap testID="suggestion-no" onPress={onNo} accessibilityLabel={no} style={[pill, { backgroundColor: c.surface }]}><T kind="strong" center color="accentInk" style={font(600)}>{no}</T></Tap>
      </View>
      {tips ? <T color="text2" style={{ fontSize: 14.5 }}>{tips}</T> : null}
    </View>
  );
}

/** The words a found task came from, set apart like a quotation. */
function Quote({ text }: { text: string }) {
  const { c } = useTheme();
  return <T testID="suggestion-quote" color="text2" style={{ fontSize: 14.5, borderStartWidth: 2, borderStartColor: c.borderStrong, paddingStart: 8 }} numberOfLines={3}>{text}</T>;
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
        {x.more && !off ? (x.quote ? <Quote text={x.more} /> : <T testID="suggestion-message" color="text2" style={{ fontSize: 14.5 }} numberOfLines={3}>{x.more}</T>) : null}
      </View>
    </>
  );
  const box = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border } as const;
  if (fixed) return <View testID={`fixed-${x.title}`} accessible accessibilityLabel={`${x.title}, ${x.to}`} style={box}>{body}</View>;
  return <Tap testID={`line-${x.title}`} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: !off }} accessibilityLabel={[x.title, x.to, x.more].filter(Boolean).join(', ')} style={box}>{body}</Tap>;
}

/** Something that could not be read for certain: asked, not assumed. */
function Question({ line: x, last, onAnswer }: { line: Line; last: boolean; onAnswer: (keep: boolean) => void }) {
  const { t } = useApp();
  const { c, font } = useTheme();
  const small = { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View testID={`unsure-${x.title}`} style={{ gap: 8, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T style={[{ flex: 1 }, font(500)]}>{t('offer.isThis', { title: x.title })}</T>
        {x.to ? <T style={[{ fontSize: 15, color: c.muted, flexShrink: 0, maxWidth: '50%' }, font(500), x.guessed && { textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]} numberOfLines={2}>{x.to}</T> : null}
      </View>
      {x.more ? <Quote text={x.more} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tap testID={`sure-${x.title}`} onPress={() => onAnswer(true)} accessibilityLabel={`${t('offer.itIs')}, ${x.title}`} style={[small, { backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.accent }]}><T kind="label" color="accentInk" style={font(600)}>{t('offer.itIs')}</T></Tap>
        <Tap testID={`skip-${x.title}`} onPress={() => onAnswer(false)} accessibilityLabel={`${t('offer.skip')}, ${x.title}`} style={[small, { backgroundColor: c.surface }]}><T kind="label" color="text2" style={font(600)}>{t('offer.skip')}</T></Tap>
      </View>
    </View>
  );
}
