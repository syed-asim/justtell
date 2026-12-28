/**
 * The built-in assistant for every language except English (english.js has richer rules).
 * One parser; each language brings a pack of words and phrases (packs/*.js).
 *
 * In a pack, phrases are regular expressions written in the language itself, with:
 *   a space = one or more spaces, `_` = optional space,
 *   {n} number, {unit} minute…year, {wd} weekday, {wds} list of weekdays, {month}, {d} day
 *   of the month, {h} hour, {mi} minutes, {part} part of the day, {x} a task's name, {w} a date.
 */
import {
  addDays, combineDateTime, dayDiff, formatDueLabel, formatTime, isOverdue, isValidDateKey, pad2, parseDateKey, relativeDayLabel, startOfDay, toDateKey, toTimeKey,
} from './dates.js';
import { DAY_WORDS } from './day-words.js';
import { DONE_STAGE } from './tasks.js';
import { Tape, asTyped, normalize } from './normalize.js';
import { formatNumber, offsetLabel, repeatLabel, translate } from './i18n/index.js';
import { PACKS } from './packs/index.js';
import { TALK, twinOf } from './sense.js';

const WORD = '[\\p{L}\\p{M}\\p{N}]';
const PART_TIMES = { morning: '09:00', noon: '12:00', afternoon: '15:00', evening: '18:00', night: '20:00' };
const UNITS = ['minute', 'hour', 'day', 'week', 'month', 'year'];
const alt = (v) => (Array.isArray(v) ? v.join('|') : v);
const compiled = new Map();

/** Splits "a|b(?:c|d)" at the bars that aren't inside brackets. */
function alternatives(source) {
  const out = ['']; let depth = 0;
  for (const ch of source) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === '|' && depth === 0) out.push(''); else out[out.length - 1] += ch;
  }
  return out;
}

/** normalize() for a pattern: leaves \\S, \\p{L} and the like alone. */
export const normPattern = (source) => source.replace(/\\[pP]\{[^}]*\}|\\.|[^\\]+/g, (m) => (m[0] === '\\' ? m : normalize(m)));

/** Turns a pack's words into regular expressions, once per language. */
function compile(code) {
  if (compiled.has(code)) return compiled.get(code);
  const pack = PACKS[code];
  const numbers = new Map(Object.entries(pack.numbers || {}).map(([w, n]) => [normalize(w), n]));
  const group = (name, list) => `(?<${name}>${list})`;
  const byLength = (list) => [...list].sort((a, b) => b.length - a.length).join('|');
  const units = UNITS.map((u) => alt(pack.units[u]));
  const wds = pack.weekdays.map(alt);
  const anyDay = `(?:${byLength(wds.flatMap(alternatives))})`;
  const numberWords = byLength([...numbers.keys()]);
  const tokens = {
    n: group('n', `\\d{1,3}${numberWords ? `|${numberWords}` : ''}`),
    unit: group('unit', byLength(units.flatMap(alternatives))),
    wd: group('wd', anyDay),
    wds: group('wds', `${anyDay}(?:_(?:,|&|/|、|${alt(pack.and)})+_(?:${alt(pack.weekdayLead || 'x{99}')})?_?${anyDay})*`),
    month: group('month', byLength(pack.months.map(alt).flatMap(alternatives))),
    d: group('d', '\\d{1,2}'),
    h: group('h', `\\d{1,2}${pack.hourWords && numberWords ? `|${numberWords}` : ''}`),
    mi: group('mi', '\\d{2}'),
    part: group('part', byLength(Object.values(pack.parts).map(alt).flatMap(alternatives))),
    x: group('x', '.+?'),
    w: group('w', '.+'),
  };
  const build = (phrase, { whole = false } = {}) => {
    let s = normPattern(alt(phrase)).replace(/\{(\w+)\}/g, (m, name) => (tokens[name] ? normPattern(tokens[name]) : m));
    s = s.replace(/_/g, '\\s*').replace(/ /g, '\\s+');
    if (whole) return new RegExp(`^(?:${s})$`, 'u');
    return pack.spaces === false ? new RegExp(`(?:${s})`, 'u') : new RegExp(`(?<!${WORD})(?:${s})(?!${WORD})`, 'u');
  };
  const list = (phrases, opts) => (phrases || []).map((p) => build(p, opts));
  const lookup = (words) => { const res = words.map((w) => new RegExp(`^(?:${normPattern(alt(w))})$`, 'u')); return (s) => res.findIndex((re) => re.test(s)); };
  const unitIndex = lookup(UNITS.map((u) => pack.units[u]));
  const dayIndex = lookup(pack.weekdays);
  const partNames = Object.keys(pack.parts);
  const partIndex = lookup(partNames.map((p) => pack.parts[p]));
  const monthIndex = lookup(pack.months);
  const p = {
    pack, build,
    number: (s) => (/^\d+$/.test(s) ? Number(s) : numbers.get(s)),
    unit: (s) => UNITS[unitIndex(s)],
    weekday: dayIndex, month: monthIndex,
    part: (s) => partNames[partIndex(s)],
    anyDay: new RegExp(normPattern(anyDay), 'gu'),
    when: Object.fromEntries(Object.entries(pack.when).map(([k, v]) => [k, build(v)])),
    times: list(pack.times), dates: list(pack.dates), monthDays: list(pack.monthDays),
    weekdayRe: build(`(?:(?:${alt(pack.weekdayLead || 'x{99}')})_)?{wd}`), partRe: build(`(?:(?:${alt(pack.partLead || 'x{99}')})_)?{part}`),
    repeat: Object.fromEntries(Object.entries(pack.repeat).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => build(x)) : [build(v)]])),
    offset: build(pack.offset), offsetOne: pack.offsetOne ? build(pack.offsetOne) : null, dual: pack.dual ? build(pack.dual, { whole: true }) : null, alarm: build(pack.alarm), high: build(pack.high), low: build(pack.low), noReminder: build(pack.noReminder),
    before: pack.beforeDate ? new RegExp(`${build(pack.beforeDate).source}\\s*$`, 'u') : null,
    after: pack.afterDate ? new RegExp(`^\\s*${build(pack.afterDate).source}`, 'u') : null,
    leadRaw: pack.leadRaw ? new RegExp(`^\\s*(?:${normPattern(pack.leadRaw)})`, 'u') : null,
    lead: list(pack.lead).map((re) => new RegExp(`^[\\s,.:!¿¡-]*${re.source}`, 'u')),
    tail: list(pack.tail).map((re) => new RegExp(`${re.source}[\\s,.:!?-]*$`, 'u')),
    commands: Object.fromEntries(Object.entries(pack.commands).map(([k, v]) => [k, list(v, { whole: true })])),
    say: Object.fromEntries(Object.entries(pack.say).map(([k, v]) => [k, build(v, { whole: true })])),
    ask: Object.fromEntries(Object.entries(pack.ask).map(([k, v]) => [k, build(v)])),
    // A question starts with a question word; in Hindi, Urdu and Bengali it can come later.
    question: [new RegExp(`^[\\s¿¡"]*${build(pack.ask.start).source}`, 'u'), ...(pack.askAnywhere ? [build(pack.askAnywhere)] : [])],
    polite: new RegExp(`^[\\s¿¡"]*${build(pack.lead[0]).source}`, 'u'),
    // "Remind me", "add", "don't forget": always a new task. The last lead is only joining words.
    request: [...pack.strong.map((i) => new RegExp(`^[\\s¿¡"]*${build(pack.lead[i]).source}`, 'u')), ...(pack.strongTail || []).map((i) => new RegExp(`${build(pack.tail[i]).source}[\\s,.:!?-]*$`, 'u'))],
    need: list(pack.lead.slice(1, -1)).map((re) => new RegExp(`^[\\s¿¡"]*${re.source}`, 'u')),
    and: build(pack.and), pronoun: build(pack.pronoun, { whole: true }),
    stop: new Set((pack.stop || '').split(/\s+/).filter(Boolean).map(normalize)),
  };
  compiled.set(code, p);
  return p;
}

const talks = new Map();
/** A message made only of "thanks", "ok", "hmm", "not sure": { all, thanks } to test a normalised message with. */
function smallTalk(code, p) {
  if (!talks.has(code)) {
    const { say } = p.pack;
    const one = (source) => p.build(`(?:${source})`).source;
    const all = [say.thanks, say.yes, say.no, TALK[code]].filter(Boolean).map(one).join('|');
    talks.set(code, { all: new RegExp(`^(?:(?:${all})[\\s,.!…]*)+$`, 'u'), thanks: new RegExp(one(say.thanks), 'u') });
  }
  return talks.get(code);
}

/* ---------- Dates, times, repeats ---------- */

/** Reads the date and time out of a text and cuts them from it. */
export function readWhen(tape, code, now = new Date(), { noDate = false } = {}) {
  const p = compile(code);
  const r = { date: null, time: null, part: null, dateFromTime: false };
  const day = (d) => { r.date = toDateKey(d); };
  const today = startOfDay(now);
  const take = (re, fn) => {
    if (!re || !tape.take(re, fn)) return false;
    tape.widen(p.before, p.after); // "by", "on the", "until" around a date go with it
    return true;
  };
  const inMonth = (m, d, y) => {
    const year = y || now.getFullYear();
    let date = new Date(year, m, d);
    if (date.getMonth() !== m) return false;
    if (!y && date < today) date = new Date(year + 1, m, d);
    day(date);
    return true;
  };

  if (!noDate) {
    const amount = (g) => {
      const n = g.n === undefined ? (p.dual?.test(g.unit) ? 2 : 1) : p.number(g.n); const unit = p.unit(g.unit);
      if (!n || !unit) return false;
      if (unit === 'minute' || unit === 'hour') { const d = new Date(now.getTime() + n * (unit === 'hour' ? 3_600_000 : 60_000)); day(d); r.time = toTimeKey(d); } else if (unit === 'day') day(addDays(now, n));
      else if (unit === 'week') day(addDays(now, 7 * n));
      else { const m = now.getMonth() + (unit === 'year' ? 12 * n : n); day(new Date(now.getFullYear(), m, Math.min(now.getDate(), new Date(now.getFullYear(), m + 1, 0).getDate()))); }
      return true;
    };
    take(p.when.inAmount, amount);
    if (!r.date) take(p.when.inOne, amount);
    if (!r.date) take(p.when.halfHour, () => { const d = new Date(now.getTime() + 1_800_000); day(d); r.time = toTimeKey(d); });
    if (!r.date) take(p.when.dayAfter, () => day(addDays(now, 2)));
    if (!r.date) take(p.when.tomorrow, () => day(addDays(now, 1)));
    if (!r.date) take(p.when.tonight, () => { day(now); r.part = 'night'; });
    if (!r.date) take(p.when.today, () => day(now));
    if (!r.date) take(p.when.endOfMonth, () => day(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
    if (!r.date) take(p.when.weekend, () => day(now.getDay() === 0 || now.getDay() === 6 ? now : addDays(now, 6 - now.getDay())));
    if (!r.date) take(/(?<y>\d{4})-(?<m>\d{1,2})-(?<d>\d{1,2})/u, (g) => { const key = `${g.y}-${pad2(g.m)}-${pad2(g.d)}`; if (!isValidDateKey(key)) return false; r.date = key; return true; });
    for (const re of p.dates) if (!r.date) take(re, (g) => inMonth(g.month ? p.month(g.month) : Number(g.m) - 1, Number(g.d), Number(g.y) || null));
    if (!r.date) take(p.pack.monthFirst ? /(?<!\d)(?<m>\d{1,2})\/(?<d>\d{1,2})(?!\d)/u : /(?<!\d)(?<d>\d{1,2})[/.](?<m>\d{1,2})(?:[/.](?<y>\d{4}))?(?![\d:])/u, (g) => (Number(g.m) >= 1 && Number(g.m) <= 12 ? inMonth(Number(g.m) - 1, Number(g.d), Number(g.y) || null) : false));
    if (!r.date) {
      take(p.weekdayRe, (g, m) => {
        const nextWeek = p.when.nextWeek && p.pack.nextWeekLead && new RegExp(normalize(p.pack.nextWeekLead), 'u').test(m[0]);
        let diff = (p.weekday(g.wd) - now.getDay() + 7) % 7 || 7;
        if (nextWeek) diff = ((1 - now.getDay() + 7) % 7 || 7) + ((p.weekday(g.wd) + 6) % 7);
        day(addDays(now, diff));
      });
    }
    if (!r.date) take(p.when.nextWeek, () => day(addDays(now, ((1 - now.getDay() + 7) % 7) || 7)));
    if (!r.date) take(p.when.nextMonth, () => day(new Date(now.getFullYear(), now.getMonth() + 1, 1)));
    for (const re of p.monthDays) {
      if (r.date) break;
      take(re, (g) => {
        for (let i = 0; i < 3; i++) { const d = new Date(now.getFullYear(), now.getMonth() + i, Number(g.d)); if (d.getDate() === Number(g.d) && d >= today) { day(d); return true; } }
        return false;
      });
    }
  }

  if (!r.time) {
    let raw = null;
    for (const re of p.times) {
      if (raw) break;
      take(re, (g) => {
        // "dhai baje" is half past two, "dedh baje" half past one.
        let h = g.t230 ? 2 : g.t130 ? 1 : p.number(g.h); const mi = g.mi ? Number(g.mi) : g.half || g.halfto || g.t230 || g.t130 ? 30 : g.quarter ? 15 : g.less ? 45 : 0;
        if (g.less && h) h = h === 1 ? 12 : h - 1; // "a quarter to five"
        if (g.halfto && h) h = h === 1 ? 12 : h - 1; // "halb neun" is half past eight
        if (h === undefined || h > 23 || mi > 59) return false;
        raw = { h, mi };
        if (g.part) r.part = p.part(g.part) || r.part;
        if (g.am) raw.am = true;
        if (g.pm) raw.pm = true;
        return true;
      });
    }
    if (!raw) take(/(?<![\d:/.-])(?<h>\d{1,2}):(?<mi>\d{2})(?:\s*(?:(?<am>a\.?m\.?)|(?<pm>p\.?m\.?)))?(?![\d:])/u, (g) => { if (Number(g.h) > 23 || Number(g.mi) > 59) return false; raw = { h: Number(g.h), mi: Number(g.mi), am: g.am, pm: g.pm, exact: g.h.length === 2 && !g.am && !g.pm }; return true; });
    if (!raw) take(/(?<![\p{L}\d:/.-])(?<h>\d{1,2})\s*(?:(?<am>a\.?m\.?)|(?<pm>p\.?m\.?))(?![\p{L}\d])/u, (g) => { if (Number(g.h) < 1 || Number(g.h) > 12) return false; raw = { h: Number(g.h), mi: 0, am: g.am, pm: g.pm }; return true; });
    if (!raw && take(p.when.noon)) r.time = '12:00';
    if (!raw && !r.time && take(p.when.midnight)) r.time = '23:59';
    take(p.partRe, (g) => { r.part = r.part || p.part(g.part); });
    if (raw) {
      let { h } = raw;
      if (raw.pm) h = h === 12 ? 12 : h % 12 + 12;
      else if (raw.am) h %= 12;
      else if (r.part === 'night' && h === 12) { h = 23; raw.mi = 59; } else if (r.part === 'night') h = h >= 5 && h < 12 ? h + 12 : h; // "2 at night" is 2 am
      else if (r.part && r.part !== 'morning') h = h >= 1 && h < 12 && !(r.part === 'noon' && h === 11) ? h + 12 : h;
      else if (!r.part && !raw.exact && h >= 1 && h <= 6) h += 12; // "at 3" means the afternoon
      r.time = `${pad2(h)}:${pad2(raw.mi)}`;
    } else if (!r.time && r.part) r.time = PART_TIMES[r.part];
  }
  if (r.time && !r.date && !noDate) {
    r.dateFromTime = true;
    r.date = toDateKey(combineDateTime(toDateKey(now), r.time) < now ? addDays(now, 1) : now);
  }
  return r;
}

function readRepeat(tape, p, now) {
  const { repeat: re } = p;
  const out = { repeat: null, dueDate: null };
  const take = (list, fn) => { for (const rx of list || []) if (!out.repeat && tape.take(rx, fn)) tape.widen(p.before, null); };
  take(re.monthDay, (g) => {
    const n = Number(g.d);
    if (n < 1 || n > 31) return false;
    for (let i = 0; i < 13; i++) { const d = new Date(now.getFullYear(), now.getMonth() + i, n); if (d.getDate() === n && toDateKey(d) >= toDateKey(now)) { out.dueDate = toDateKey(d); break; } }
    out.repeat = { freq: 'month', monthBy: 'date' };
    return true;
  });
  take(re.workdays, () => { out.repeat = { freq: 'week', days: [1, 2, 3, 4, 5] }; });
  take(re.weekends, () => { out.repeat = { freq: 'week', days: [0, 6] }; });
  take(re.onDays, (g) => {
    const found = p.pack.dayChars ? [...g.wds].map((c) => (c === '天' ? 0 : p.pack.dayChars.indexOf(c))) : (g.wds.match(p.anyDay) || []).map(p.weekday);
    const days = [...new Set(found.filter((d) => d >= 0))];
    if (!days.length) return false;
    out.repeat = { freq: 'week', days };
    return true;
  });
  take(re.everyN, (g) => {
    const every = p.number(g.n); const unit = p.unit(g.unit);
    if (!every || !['day', 'week', 'month', 'year'].includes(unit)) return false;
    out.repeat = { freq: unit, every };
    return true;
  });
  take(re.daily, () => { out.repeat = { freq: 'day' }; });
  take(re.weekly, () => { out.repeat = { freq: 'week' }; });
  take(re.monthly, () => { out.repeat = { freq: 'month', monthBy: 'date' }; });
  take(re.yearly, () => { out.repeat = { freq: 'year' }; });
  return out;
}

/* ---------- The assistant ---------- */

export function createMultilang(T, code, { getSettings, replyLang = code }) {
  const p = compile(code);
  const talk = smallTalk(code, p);
  const {
    getTasks, getTask, createTask, updateTask, deleteTask, completeTask, reopenTask, stopRepeating,
    queryTasks, getStages, setTaskStage, getCategories, cleanCategory,
  } = T;
  let pending = null; let lastTaskId = null;
  const t = (key, params) => {
    let { when } = params || {};
    // "Tomorrow" is a heading on its own but a lower-case word inside a sentence.
    if (when && DAY_WORDS[replyLang]?.some((w) => when.startsWith(w))) when = when.charAt(0).toLocaleLowerCase(replyLang) + when.slice(1);
    return translate(replyLang, `a.${key}`, when === undefined ? params : { ...params, when }).replace(/\.\.$/, '.');
  };
  const joined = (parts) => parts.filter(Boolean).join(replyLang === 'zh' ? '' : ' ');
  const reply = (message, extra = {}) => ({ message, actionLog: [], queries: [], note: '', ...extra });
  const log = (type, task, detail = '') => ({ type, taskId: task.id, title: task.title, detail });
  const changed = (key, params, type, task, detail) => reply(t(key, params), { actionLog: [log(type, task, detail)] });

  /** Trims what is left after the date is cut out into a title. */
  function cleanTitle(text) {
    let s = text;
    for (let i = 0; i < 6; i++) {
      const before = s;
      for (const re of p.lead) for (const r of [p.leadRaw, re]) { const tape = r && new Tape(s); if (tape && tape.take(r)) s = tape.rest(); }
      for (const re of p.tail) { const tape = new Tape(s); if (tape.take(re)) s = tape.rest(); }
      s = s.replace(/^[\s,.:;!?¿¡؟？،。、，।۔-]+|[\s,.:;!?¿¡؟？،。、，।۔-]+$/gu, '').trim();
      if (s === before) break;
    }
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  /* Matching tasks by name. Chinese has no spaces, so it is compared by pairs of characters. */
  function wordsOf(s) {
    const n = normalize(s);
    const words = (n.match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((w) => !p.stop.has(w));
    return words.map((w) => (code === 'ar' ? w.replace(/^(?:[وف]?[بكل]?ال|لل|[بل](?=ال))(?=.{3})/u, '') : w)).flatMap((w) => (/\p{Script=Han}/u.test(w) && w.length > 2 ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w]));
  }
  const similar = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a) || (Math.min(a.length, b.length) >= 5 && a.slice(0, -2) === b.slice(0, a.length - 2) && Math.abs(a.length - b.length) <= 2)));
  function findTasks(phrase, prefer = null, pool = getTasks()) {
    const query = wordsOf(phrase);
    if (!query.length) return [];
    const scored = pool.map((task) => {
      const words = wordsOf(`${task.title} ${task.category || ''}`);
      return { task, score: query.filter((q) => words.some((w) => similar(q, w))).length / query.length };
    }).filter((x) => x.score >= 0.5);
    if (!scored.length) return [];
    const best = Math.max(...scored.map((x) => x.score));
    let list = scored.filter((x) => x.score === best).map((x) => x.task);
    if (prefer && list.some((x) => x.status === prefer)) list = list.filter((x) => x.status === prefer);
    const exact = list.filter((x) => normalize(x.title) === normalize(phrase).trim());
    return exact.length === 1 ? exact : list;
  }
  const isPronoun = (s) => p.pronoun.test(normalize(s).trim());
  function targets(phrase, prefer) {
    if (!phrase || isPronoun(phrase)) { const last = lastTaskId && getTask(lastTaskId); return last ? [last] : []; }
    return findTasks(phrase, prefer);
  }

  let probing = false; // only finding out what a message would do
  const probed = (probe) => ({ probe });

  function withTarget(phrase, prefer, action, payload = {}) {
    if (probing) return probed({ action, payload, prefer, phrase, count: targets(phrase, prefer).length });
    const list = targets(phrase, prefer);
    if (!list.length) return reply(phrase && !isPronoun(phrase) ? t('notFound', { title: phrase }) : t('whichTask'), { unclear: true });
    if (list.length === 1) return perform(action, list[0], payload);
    return choose(list, action, payload);
  }

  function choose(list, action, payload) {
    const some = list.slice(0, 5);
    pending = { kind: 'select', ids: some.map((x) => x.id), action, payload };
    return reply(`${t('whichOne')}\n\n${some.map((x, i) => `${i + 1}. ${x.title}${x.dueDate ? ` (${formatDueLabel(x)})` : ''}`).join('\n')}`);
  }

  function perform(action, task, payload = {}) {
    lastTaskId = task.id;
    const { title } = task;
    const isPast = (x) => x.reminderAt && Date.parse(x.reminderAt) < Date.now();
    switch (action) {
      case 'complete': {
        if (task.status === 'completed') return reply(t('alreadyDone', { title }));
        const done = completeTask(task.id);
        const next = done.nextDueDate ? t('next', { when: formatDueLabel({ ...task, dueDate: done.nextDueDate, ...(done.nextDueTime ? { dueTime: done.nextDueTime } : {}) }) }) : '';
        return reply(joined([t('completed', { title }), next]), { actionLog: [log('COMPLETED', done)] });
      }
      case 'reopen': {
        if (task.status === 'pending') return reply(t('alreadyOpen', { title }));
        const open = reopenTask(task.id);
        return changed('restored', { title }, 'REOPENED', open, formatDueLabel(open));
      }
      case 'delete':
        deleteTask(task.id);
        lastTaskId = null;
        return changed('deleted', { title }, 'DELETED', task);
      case 'priority': {
        const { after } = updateTask(task.id, { priority: payload.priority });
        return changed('updated', { title, detail: translate(replyLang, `priority.${after.priority}`) }, 'UPDATED', after, translate(replyLang, `priority.${after.priority}`));
      }
      case 'move': {
        const { when } = payload;
        const changes = { ...(payload.extraChanges || {}) };
        if (when.date && !(when.dateFromTime && task.dueDate)) changes.dueDate = when.date;
        if (when.time) changes.dueTime = when.time;
        if (payload.enableReminder || (!task.dueDate && changes.dueDate)) changes.reminderEnabled = true;
        const { after } = updateTask(task.id, changes);
        return changed('moved', { title, when: formatDueLabel(after) }, 'UPDATED', after, formatDueLabel(after));
      }
      case 'stage': {
        const stage = getStages().find((s) => s.id === payload.stage.id);
        if (!stage) return reply(t('failed'));
        if (stage.id === DONE_STAGE) return perform('complete', task);
        if (task.stage === stage.id) return reply(`“${title}”: ${stage.name}.`);
        const { after } = setTaskStage(task.id, stage.id);
        return changed('updated', { title, detail: stage.name }, task.status === 'completed' ? 'REOPENED' : 'UPDATED', after, stage.name);
      }
      case 'stoprepeat': {
        const after = stopRepeating(task.id);
        return changed('updated', { title, detail: translate(replyLang, 'repeat.none') }, 'UPDATED', after, translate(replyLang, 'repeat.none'));
      }
      case 'reminder': {
        if (payload.on && !task.dueDate) { pending = { kind: 'when', taskId: task.id, enableReminder: true }; return reply(t('askWhen', { title })); }
        const { after } = updateTask(task.id, { reminderEnabled: payload.on });
        return changed(payload.on ? 'reminderOn' : 'reminderOff', { title, when: formatDueLabel(after) }, 'UPDATED', after);
      }
      case 'offset': {
        if (!task.dueDate) { pending = { kind: 'when', taskId: task.id, extraChanges: { reminderEnabled: true, reminderOffset: payload.minutes } }; return reply(t('askWhen', { title })); }
        const { after } = updateTask(task.id, { reminderEnabled: true, reminderOffset: payload.minutes });
        const when = offsetLabel(payload.minutes, replyLang);
        return reply(joined([t('reminderOn', { title, when }), isPast(after) ? t('timePassed') : '']), { actionLog: [log('UPDATED', after, when)] });
      }
      case 'askWhen':
        pending = { kind: 'when', taskId: task.id };
        return reply(t('askWhen', { title }));
      default: return reply(t('failed'));
    }
  }

  function answerPending(text, norm, now) {
    const waiting = pending;
    if (p.say.no.test(norm)) { pending = null; return reply(t('okay')); }
    if (waiting.kind === 'select') {
      const list = waiting.ids.map(getTask).filter(Boolean);
      const number = p.number(norm.replace(/[^\p{L}\p{M}\p{N} ]/gu, '').trim());
      let chosen = number ? list[number - 1] : null;
      if (!chosen) { const found = findTasks(text, null, list); if (found.length === 1) [chosen] = found; }
      if (!chosen) return null;
      pending = null;
      return perform(waiting.action, chosen, waiting.payload || {});
    }
    const task = getTask(waiting.taskId);
    if (!task) return null;
    if (p.say.yes.test(norm)) return reply(t('askWhen', { title: task.title }));
    const when = readWhen(new Tape(text), code, now);
    if (!when.date && !when.time) return null;
    pending = null;
    return perform('move', task, { when, enableReminder: waiting.enableReminder, extraChanges: waiting.extraChanges });
  }

  /* ---------- Adding ---------- */

  function readTask(chunk, now) {
    const tape = new Tape(chunk);
    const task = { priority: undefined, category: undefined };
    tape.take(/(?<![\p{L}\p{N}])#(?<tag>[\p{L}\p{M}\p{N}_-]{1,30})/u, (g, m) => { task.category = cleanCategory([...tape.original].slice(tape.map[m.index] + 1, tape.map[m.index + m[0].length - 1] + 1).join('')); });
    if (tape.take(p.noReminder)) task.reminderEnabled = false;
    if (tape.take(p.low)) task.priority = 'low'; else if (tape.take(p.high)) task.priority = 'high';
    if (tape.take(p.alarm)) task.alarmSound = true;
    let offset;
    const before = (g) => {
      const n = g.n === undefined ? (p.dual?.test(g.unit) ? 2 : 1) : p.number(g.n); const unit = p.unit(g.unit);
      const size = { minute: 1, hour: 60, day: 1440, week: 10080 }[unit];
      if (!n || !size || n * size > 43200) return false;
      offset = n * size;
      return true;
    };
    if (!tape.take(p.offset, before) && p.offsetOne) tape.take(p.offsetOne, before);
    const rep = readRepeat(tape, p, now);
    const when = readWhen(tape, code, now);
    if (rep.repeat) task.repeat = rep.repeat;
    task.dueDate = rep.dueDate || (rep.repeat && when.dateFromTime ? null : when.date) || null;
    task.dueTime = when.time;
    if (offset !== undefined && (task.dueDate || task.repeat) && task.reminderEnabled !== false) { task.reminderEnabled = true; task.reminderOffset = offset; }
    task.title = cleanTitle(tape.rest());
    return { task, dated: Boolean(when.date || rep.repeat), lead: p.need.some((re) => re.test(normalize(chunk))), guessedDay: Boolean(when.dateFromTime && when.date && !rep.repeat && !rep.dueDate), text: chunk };
  }

  /** "Call Ana tomorrow, pay rent on Friday" is two tasks; "milk, eggs and bread" is one. */
  function splitRequests(text, now) {
    const lines = text.split(/\s*[;\n；؛]+\s*/).filter(Boolean);
    return lines.flatMap((line) => {
      const parts = line.split(/(\s*[,，،、]\s*)/);
      const out = [];
      for (let i = 0; i < parts.length; i += 2) {
        const part = parts[i];
        if (!part.trim()) continue;
        const own = readTask(part, now);
        const prev = out[out.length - 1];
        const separate = prev && own.task.title.length > 1 && (own.dated || own.lead) && (prev.info.dated || prev.info.lead || own.lead);
        if (!prev || separate) out.push({ text: part, info: own });
        else { prev.text = `${prev.text}${parts[i - 1]}${part}`; prev.info = { ...readTask(prev.text, now) }; }
      }
      return out.map((x) => ({ ...x.info.task, said: x.text.trim(), guessed: x.info.guessedDay ? ['date'] : [] }));
    });
  }

  function create(text, now) {
    if (probing) return probed({ create: true });
    const created = []; const already = []; const filled = [];
    for (const { ...fields } of splitRequests(text, now)) {
      if (!fields.title || !/\p{L}/u.test(fields.title)) continue;
      for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k];
      // Already on the list: nothing is added twice. A day or time it didn't have yet is filled in.
      const twin = twinOf(getTasks(), wordsOf, fields);
      if (twin?.fill) { filled.push(updateTask(twin.task.id, { ...twin.fill, reminderEnabled: true }).after); continue; }
      if (twin) { already.push(twin.task); continue; }
      created.push(createTask(fields, 'chat'));
    }
    const last = created.at(-1) || filled.at(-1) || already.at(-1);
    if (!last) return reply(t('notUnderstood'), { unclear: true });
    lastTaskId = last.id;
    const actionLog = [
      ...created.map((x) => log('ADDED', x, [formatDueLabel(x), x.repeat ? repeatLabel(x.repeat, replyLang) : '', x.priority !== 'medium' ? translate(replyLang, `priority.${x.priority}`) : '', x.category || ''].filter(Boolean).join(' · '))),
      ...filled.map((x) => log('UPDATED', x, formatDueLabel(x))),
    ];
    const lines = [];
    if (created.length > 1) lines.push(t('addedMany', { n: created.length }));
    else if (created.length) {
      const [x] = created;
      lines.push(x.dueDate ? t('addedWhen', { title: x.title, when: formatDueLabel(x) }) : t('added', { title: x.title }));
      if (x.guessed.includes('date')) lines.push(t('guessedDay'));
      if (x.repeat) lines.push(t('repeats', { detail: repeatLabel(x.repeat, replyLang) }));
      if (x.reminderOffset) lines.push(t('reminderSet', { when: offsetLabel(x.reminderOffset, replyLang) }));
    }
    for (const x of filled) lines.push(t('alreadyNow', { title: x.title, when: formatDueLabel(x) }));
    for (const x of already) lines.push(x.dueDate ? t('alreadyWhen', { title: x.title, when: formatDueLabel(x) }) : t('already', { title: x.title }));
    return reply(joined(lines), { actionLog });
  }

  /* ---------- Questions ---------- */

  function question(text, norm, now) {
    if (probing) return probed({ query: true });
    const { ask } = p;
    let filter; let options = {};
    const known = getCategories().find((c) => normalize(c.name).length > 1 && (norm.includes(`#${normalize(c.name)}`) || (ask.tasks.test(norm) && new RegExp(p.pack.spaces === false ? normalize(c.name).replace(/[^\p{L}\p{N}]/gu, '.') : `(?<!${WORD})${normalize(c.name).replace(/[^\p{L}\p{N}]/gu, '.')}(?!${WORD})`, 'u').test(norm))));
    const inStage = getStages().find((s) => ![DONE_STAGE, 'todo'].includes(s.id) && norm.includes(normalize(s.name)));
    if (ask.summary.test(norm)) return reply(t('summary'), { queries: [{ filter: 'summary', label: '', tasks: [] }] });
    if (known) { filter = 'category'; options = { category: known.name }; } else if (inStage) { filter = 'stage'; options = { stage: inStage.id }; } else if (ask.overdue.test(norm)) filter = 'overdue';
    else if (ask.completed.test(norm)) filter = 'completed';
    else if (ask.next.test(norm)) { filter = 'next'; options = { limit: 1 }; } else if (p.when.tomorrow.test(norm) && !p.when.dayAfter.test(norm)) filter = 'tomorrow';
    else if (p.when.today.test(norm) || p.when.tonight.test(norm)) filter = 'today';
    else if (ask.upcoming.test(norm)) filter = 'upcoming';
    else {
      const when = readWhen(new Tape(text), code, now);
      if (when.date && !when.dateFromTime) { filter = 'date'; options = { date: when.date }; } else if (ask.tasks.test(norm)) filter = 'pending';
      else {
        const found = findTasks(text);
        if (found.length && found.length <= 5) {
          if (found.length === 1) lastTaskId = found[0].id;
          return reply(found.length === 1 ? t('statusIs', { title: found[0].title, stage: getStages().find((s) => s.id === found[0].stage)?.name || '' }) : t('found'), { queries: [{ filter: 'match', label: '', total: found.length, tasks: found }] });
        }
        return reply(t('notUnderstood'), { unclear: true });
      }
    }
    const result = queryTasks(filter, options, now);
    const label = filter === 'date' ? relativeDayLabel(options.date, now) : filter === 'category' || filter === 'stage' ? result.label : '';
    if (!result.total) return reply(filter === 'overdue' ? t('noneOverdue') : filter === 'completed' ? t('noneCompleted') : filter === 'pending' || filter === 'next' ? t('listEmpty') : t('nothingPlanned'));
    const queries = [{ ...result, label }];
    if (filter === 'next') {
      const [x] = result.tasks;
      lastTaskId = x.id;
      const why = isOverdue(x, now) ? translate(replyLang, 'filter.overdue') : x.dueDate ? formatDueLabel(x, now) : translate(replyLang, `priority.${x.priority}`);
      return reply(t('startWith', { title: x.title, why }), { queries });
    }
    return reply(label ? `${label}: ${formatNumber(result.total, replyLang)}` : t(`list.${filter}`, { n: result.total }), { queries });
  }

  /* ---------- Main entry ---------- */

  /** `changesOnly`: messages that start like a new task ("put ...") may still change one that exists. */
  function command(text, norm, now, { changesOnly = false } = {}) {
    const { commands } = p;
    const run = (list, fn) => { for (const re of list || []) { const m = re.exec(norm); if (!m) continue; const r = fn((name) => asTyped(text, m, name)); if (r) return r; } return null; };
    const known = (g) => targets(g('x')).length > 0;
    const change = () => run(commands.priorityHigh, (g) => known(g) && withTarget(g('x'), null, 'priority', { priority: 'high' }))
      || run(commands.priorityLow, (g) => known(g) && withTarget(g('x'), null, 'priority', { priority: 'low' }))
      || run(commands.move, (g) => {
        const where = g('w');
        const when = readWhen(new Tape(where), code, now);
        if (changesOnly && !known(g)) return null;
        if (when.date || when.time) return withTarget(g('x'), null, 'move', { when });
        const stage = getStages().find((s) => normalize(s.name) === normalize(where).replace(/["'.!]/g, '').trim());
        return stage ? withTarget(g('x'), null, 'stage', { stage: { id: stage.id } }) : null;
      });
    if (changesOnly) return change();
    return run(commands.stopRepeat, (g) => targets(g('x')).length && withTarget(g('x'), null, 'stoprepeat'))
      || run(commands.reminderOff, (g) => withTarget(g('x'), null, 'reminder', { on: false }))
      || run(commands.complete, (g) => (readWhen(new Tape(g('x')), code, now).date && !targets(g('x')).length ? null : targets(g('x'), 'pending').length || !isAction(text) ? withTarget(g('x'), 'pending', 'complete') : null))
      || run(commands.delete, (g) => withTarget(g('x'), null, 'delete'))
      || change()
      || run(commands.did, (g) => targets(g('x'), 'pending').some((x) => x.status === 'pending') && withTarget(g('x'), 'pending', 'complete'))
      || run(commands.remove, (g) => withTarget(g('x'), null, 'delete'))
      || run(commands.postpone, (g) => targets(g('x')).length && withTarget(g('x'), null, 'askWhen'));
  }
  const isAction = (text) => { const n = normalize(text); return [n, n.replace(p.polite, '').trim()].some((x) => p.request.some((re) => re.test(x))); };

  function processMessage(input) {
    const now = new Date();
    const text = String(input).replace(/\s+/g, ' ').trim();
    if (!text) return reply(t('askWhat'));
    const norm = normalize(text).replace(/^[\s¡¿]+|[\s.!?]+$/gu, '').trim();
    const asks = /[?？؟]\s*$/u.test(text);

    if (pending) {
      const answered = answerPending(text, norm, now);
      if (answered) return answered;
      pending = null;
    }
    if (p.say.hello.test(norm)) return reply(t('hello'));
    if (p.say.help.test(norm)) return reply(t('help'));
    if (p.say.thanks.test(norm) || p.say.yes.test(norm) || p.say.no.test(norm)) return reply(t('anytime'));
    // "Hmm, not sure", "ok, thanks": talk, not a task.
    if (talk.all.test(norm)) return reply(t(talk.thanks.test(norm) ? 'anytime' : 'nothingAdded'));
    if (isAction(text)) { const done = command(text, norm, now, { changesOnly: true }); if (done) return done; } else {
      const isQuestion = asks || p.question.some((re) => re.test(norm));
      if (!isQuestion) { const done = command(text, norm, now); if (done) return done; } else return question(text, norm, now);
    }
    return create(text, now);
  }

  const getContext = () => ({ pending, lastTaskId });
  const setContext = (c) => { pending = c?.pending || null; lastTaskId = c?.lastTaskId || null; };
  const says = (re) => (s) => re.test(normalize(s).replace(/[\s.!]+$/u, '').trim());

  // The same set of functions as english.js, for report.js.
  return {
    processMessage, getContext, setContext,
    probe(text) {
      const before = getContext();
      probing = true;
      try { pending = null; return processMessage(text).probe || {}; } finally { probing = false; setContext(before); }
    },
    answer: (s) => (pending ? answerPending(s, normalize(s).replace(/[\s.!?]+$/u, '').trim(), new Date()) : null),
    readDate: (s) => readWhen(new Tape(s), code),
    /** A text that is nothing but a day or a time; otherwise null. */
    onlyWhen: (s) => { const tape = new Tape(s); const w = readWhen(tape, code); return (w.date || w.time) && !/[\p{L}\p{N}]/u.test(cleanTitle(tape.rest())) ? w : null; },
    isAdd: (s) => isAction(s) || p.need.some((re) => re.test(normalize(s))),
    act: perform, choose, wordsOf, similar, isPronoun, title: cleanTitle,
    hasDate: (s) => { const w = readWhen(new Tape(s), code); return Boolean(w.date || w.time); },
    isRequest: (s) => { if (isAction(s)) return true; const own = readTask(s, new Date()); return (own.dated || own.lead) && /\p{L}{2}|\p{Script=Han}/u.test(own.task.title); },
    says: { undo: says(p.say.undo), yes: says(p.say.yes), no: says(p.say.no) },
  };
}
