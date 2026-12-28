/** Translations, plus the texts that are put together from parts: repeats and reminders. */
import { formatTime, getLocale, parseDateKey } from '../dates.js';
import { describeRepeat, nthOfMonth, shortRepeat } from '../recurrence.js';
import en from './en.js';
import es from './es.js';
import fr from './fr.js';
import pt from './pt.js';
import de from './de.js';
import id from './id.js';
import ru from './ru.js';
import ar from './ar.js';
import ur from './ur.js';
import hi from './hi.js';
import bn from './bn.js';
import zh from './zh.js';

export const TEXTS = { en, zh, hi, es, ar, fr, bn, pt, ru, ur, id, de };

/** In order of how many people speak them; each is named in its own language. */
export const LANGUAGE_LIST = [
  { code: 'en', name: 'English' }, { code: 'zh', name: '中文' }, { code: 'hi', name: 'हिन्दी' }, { code: 'es', name: 'Español' }, { code: 'ar', name: 'العربية' }, { code: 'fr', name: 'Français' },
  { code: 'bn', name: 'বাংলা' }, { code: 'pt', name: 'Português' }, { code: 'ru', name: 'Русский' }, { code: 'ur', name: 'اردو' }, { code: 'id', name: 'Bahasa Indonesia' }, { code: 'de', name: 'Deutsch' },
];
export const isRTL = (lang) => lang === 'ar' || lang === 'ur';

/** The first of a phone's preferred languages that we have, or English. */
export function pickLanguage(preferred = []) {
  for (const tag of preferred) { const code = String(tag || '').toLowerCase().split(/[-_]/)[0]; const known = code === 'in' ? 'id' : code; if (TEXTS[known]) return known; }
  return 'en';
}

const localeOf = (lang) => { const l = getLocale(); return l && l.split('-')[0] === lang ? l : lang; };
const numberFormats = new Map();
/** Digits as the language writes them, the same way as in its dates. */
export function formatNumber(n, lang) {
  const l = localeOf(lang);
  if (!numberFormats.has(l)) numberFormats.set(l, new Intl.NumberFormat(l, { useGrouping: false }));
  return numberFormats.get(l).format(n);
}

export function translate(lang, key, params) {
  const text = TEXTS[lang]?.[key] ?? en[key] ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => {
    const v = params[name];
    if (v === undefined || v === null) return '';
    if (typeof v === 'number') return formatNumber(v, lang);
    // A title in another script must not reorder the sentence around it.
    return isRTL(lang) ? `\u2068${v}\u2069` : String(v);
  });
}

const PLURALS = {
  zh: () => 0, id: () => 0, bn: () => 0,
  fr: (n) => (n < 2 ? 0 : 1),
  ru: (n) => (n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 1 : 2),
  ar: (n) => (n === 1 ? 0 : n === 2 ? 1 : n % 100 >= 3 && n % 100 <= 10 ? 2 : 3),
};
/** "3 days". */
export function span(n, unit, lang) {
  const forms = (TEXTS[lang] || en).units[unit];
  return forms[(PLURALS[lang] || ((x) => (x === 1 ? 0 : 1)))(n)].replace('{n}', formatNumber(n, lang));
}

/** A counted text with the right plural: plural('en', 'today.count', 3) → "3 things today". */
export function plural(lang, key, n, params) {
  const forms = [].concat(TEXTS[lang]?.[key] ?? en[key] ?? key);
  const text = forms[Math.min((PLURALS[lang] || ((x) => (x === 1 ? 0 : 1)))(n), forms.length - 1)];
  return text.replace(/\{(\w+)\}/g, (m, name) => (name === 'n' ? formatNumber(n, lang) : params?.[name] ?? ''));
}

/** "day", without a number. Arabic says "one day" with a word instead of a digit. */
export const unitName = (unit, lang) => (TEXTS[lang] || en).units[unit][0].replace('{n}', '').replace(/ واحدة?$/, '').trim();

/** For headings: Spanish, French, Portuguese and Russian write days in lower case. */
export const capital = (text, lang) => (text ? [...text][0].toLocaleUpperCase(lang) + [...text].slice(1).join('') : text);

/** "30 minutes before". */
export function offsetLabel(minutes, lang) {
  if (!Number.isInteger(minutes) || minutes === 0) return translate(lang, 'offset.none');
  const [size, unit] = [[10080, 'week'], [1440, 'day'], [60, 'hour'], [1, 'minute']].find(([s]) => minutes % s === 0);
  return (TEXTS[lang]?.['offset.before'] ?? en['offset.before']).replace('{span}', span(minutes / size, unit, lang));
}

export function weekdayName(day, lang, style = 'long') {
  return new Date(2023, 0, 1 + day).toLocaleDateString(localeOf(lang), { weekday: style }); // 1 January 2023 was a Sunday
}

const mondayFirst = (days) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

/** "Every 2 weeks · Mon, Thu". */
export function repeatLabel(rule, lang, { short = false } = {}) {
  if (!rule) return translate(lang, 'repeat.none');
  if (lang === 'en') return short ? shortRepeat(rule) : describeRepeat(rule);
  const t = (key, params) => translate(lang, key, params);
  const withSpan = (key, value) => t(key).replace('{span}', value);
  const n = rule.every || 1;
  const start = parseDateKey(rule.start);
  const every = n === 1 ? t(`repeat.${rule.freq}`) : withSpan(TEXTS[lang][`repeat.n.${rule.freq}`] ? `repeat.n.${rule.freq}` : 'repeat.n', span(n, rule.freq, lang));
  const parts = [];
  if (rule.from === 'completion') parts.push(withSpan('repeat.after', span(n, rule.freq, lang)));
  else if (rule.freq === 'week') {
    const days = mondayFirst(rule.days?.length ? rule.days : start ? [start.getDay()] : []);
    const key = [...days].sort().join('');
    if (n === 1 && key === '12345') parts.push(t('repeat.workdays'));
    else if (n === 1 && key === '06') parts.push(t('repeat.weekends'));
    else if (n === 1 && days.length === 7) parts.push(t('repeat.day'));
    else {
      const names = days.map((d) => weekdayName(d, lang, days.length > 1 ? 'short' : 'long')).join(lang === 'ar' || lang === 'ur' ? '، ' : lang === 'zh' ? '、' : ', ');
      if (!(short && n === 1)) parts.push(every);
      parts.push(names);
    }
  } else if (rule.freq === 'month' && start && !short) {
    parts.push(every);
    if (rule.monthBy === 'date') parts.push(t('repeat.onDay', { n: start.getDate() }));
    else parts.push(`${weekdayName(start.getDay(), lang)} (${rule.monthBy === 'lastWeekday' ? t('repeat.lastWeek') : t('repeat.weekNumber', { n: nthOfMonth(start) })})`);
  } else if (rule.freq === 'year' && start && !short) parts.push(every, start.toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'long' }));
  else parts.push(every);
  if (!short && rule.freq === 'hour' && rule.last) parts.push(t('repeat.lastAt', { time: formatTime(rule.last) }));
  if (!short && rule.limit) parts.push(`×${formatNumber(rule.limit, lang)}`);
  else if (!short && rule.until) parts.push(t('repeat.until', { date: parseDateKey(rule.until).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short', year: 'numeric' }) }));
  return parts.join(' · ');
}

export const stageNames = (lang) => ({ todo: translate(lang, 'stage.todo'), in_progress: translate(lang, 'stage.in_progress'), done: translate(lang, 'stage.done') });
