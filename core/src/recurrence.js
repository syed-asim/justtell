/**
 * recurrence.js — repeating tasks.
 *
 * A repeating task is one task that moves to its next date when it is completed
 * (a completed copy is kept for history). Rules are plain data, validated here:
 *
 *   { freq: 'hour'|'day'|'week'|'month'|'year', every: 1–99 (hours: 1–23),
 *     days: [0–6] (weekly only; 0 = Sunday), monthBy: 'date'|'weekday'|'lastWeekday' (monthly only),
 *     first: 'HH:MM', last: 'HH:MM'|null (hourly only: the day's first time, and the time after which there is none),
 *     from: 'schedule'|'completion', start: 'YYYY-MM-DD', until: 'YYYY-MM-DD'|null,
 *     limit: 1–999|null (total times), count: completed so far }
 *
 * "schedule" follows the calendar (every Monday stays on Mondays even if you finish
 * late); "completion" counts from the day you complete it (water plants 3 days after
 * you last did). Dates are local YYYY-MM-DD keys; times stay on the task.
 *
 * An hourly rule stays inside the day: from the task's time on, every so many hours ("from
 * 10, every 2 hours": 12, 2 pm, 4 pm…). It never runs past midnight, nor past `last` when
 * that is set; the day after, it starts again at `first`. So the task's time moves too.
 */
import { isValidDateKey, isValidTimeKey, parseDateKey, toDateKey, toTimeKey, addDays, formatTime, getLocale, pad2 } from './dates.js';

const FREQS = ['hour', 'day', 'week', 'month', 'year'];
const MONTH_BY = ['date', 'weekday', 'lastWeekday'];
const MAX_EVERY = 99;
/** Every 24 hours is every day. */
const MAX_HOURS = 23;
const MAX_LIMIT = 999;
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
const WEEKDAYS_SET = [1, 2, 3, 4, 5];

const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const utcDay = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Which week of the month a date falls in (1–5), e.g. 2 for the second Tuesday. */
const nthOfMonth = (d) => Math.ceil(d.getDate() / 7);
const isLastOfMonth = (d) => d.getDate() + 7 > daysInMonth(d.getFullYear(), d.getMonth());

/**
 * Validates a rule. `anchor` (a date key) fills in a missing start date.
 * Returns { ok, value, error }; value is null for "doesn't repeat".
 */
function normalizeRepeat(raw, anchor = null) {
  if (raw === null || raw === undefined || raw === false || raw === '' || raw === 'none') return { ok: true, value: null };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, value: null, error: "That repeat setting isn't valid." };
  const freq = String(raw.freq || '').toLowerCase();
  if (!FREQS.includes(freq)) return { ok: false, value: null, error: 'Repeat must be hourly, daily, weekly, monthly or yearly.' };
  const every = raw.every === undefined || raw.every === null ? 1 : Number(raw.every);
  const most = freq === 'hour' ? MAX_HOURS : MAX_EVERY;
  if (!Number.isInteger(every) || every < 1 || every > most) return { ok: false, value: null, error: `Repeat every 1 to ${most}.` };
  const value = { freq, every, from: raw.from === 'completion' ? 'completion' : 'schedule' };
  if (freq === 'hour') {
    value.first = isValidTimeKey(raw.first) ? raw.first : null;
    // A last time before the first one would leave no time at all.
    value.last = isValidTimeKey(raw.last) && (!value.first || raw.last >= value.first) ? raw.last : null;
  }
  if (freq === 'week') {
    const days = Array.isArray(raw.days) ? [...new Set(raw.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
    value.days = days;
  }
  if (freq === 'month') value.monthBy = MONTH_BY.includes(raw.monthBy) ? raw.monthBy : 'date';
  const start = isValidDateKey(raw.start) ? raw.start : (isValidDateKey(anchor) ? anchor : null);
  value.start = start;
  if (raw.until === null || raw.until === undefined || raw.until === '') value.until = null;
  else if (isValidDateKey(raw.until)) value.until = raw.until;
  else return { ok: false, value: null, error: "The repeat end date isn't valid." };
  if (raw.limit === null || raw.limit === undefined || raw.limit === '' || raw.limit === 0) value.limit = null;
  else {
    const n = Number(raw.limit);
    if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) return { ok: false, value: null, error: `A task can repeat 1 to ${MAX_LIMIT} times.` };
    value.limit = n;
  }
  const count = Number(raw.count);
  value.count = Number.isInteger(count) && count >= 0 ? count : 0;
  if (value.until && start && value.until < start) return { ok: false, value: null, error: 'The repeat end date is before the first date.' };
  return { ok: true, value };
}

/** Weekly days, falling back to the start date's weekday. */
function weekDays(rule) {
  if (rule.days && rule.days.length) return rule.days;
  const s = parseDateKey(rule.start);
  return [s ? s.getDay() : new Date().getDay()];
}

/** The occurrence in a given month (monthly rules), or null if that month has none. */
function monthCandidate(rule, s, y, m) {
  if (rule.monthBy === 'weekday' || rule.monthBy === 'lastWeekday') {
    const wd = s.getDay();
    if (rule.monthBy === 'lastWeekday') {
      const last = new Date(y, m, daysInMonth(y, m));
      return addDays(last, -((last.getDay() - wd + 7) % 7));
    }
    const first = new Date(y, m, 1);
    const day = 1 + ((wd - first.getDay() + 7) % 7) + (nthOfMonth(s) - 1) * 7;
    return day <= daysInMonth(y, m) ? new Date(y, m, day) : null; // no 5th Friday this month
  }
  return new Date(y, m, Math.min(s.getDate(), daysInMonth(y, m)));
}

/** The first date the rule produces that is strictly after `afterKey` (and not before its start). */
function nextOccurrence(rule, afterKey) {
  const s = parseDateKey(rule.start);
  let after = parseDateKey(afterKey);
  if (!s || !after) return null;
  const every = rule.every || 1;
  if (utcDay(after) < utcDay(s)) after = addDays(s, -1); // the start date itself can be the first
  switch (rule.freq) {
    // Every day has its times: see nextSlot() for the time of day.
    case 'hour': return toDateKey(addDays(after, 1));
    case 'day': {
      const diff = utcDay(after) - utcDay(s);
      return toDateKey(addDays(s, (Math.floor(diff / every) + 1) * every));
    }
    case 'week': {
      const days = weekDays(rule);
      const anchorWeek = utcDay(mondayOf(s));
      let d = addDays(after, 1);
      for (let i = 0; i < 7 * every + 7; i++, d = addDays(d, 1)) {
        const week = Math.floor((utcDay(mondayOf(d)) - anchorWeek) / 7);
        if (week >= 0 && week % every === 0 && days.includes(d.getDay())) return toDateKey(d);
      }
      return null;
    }
    case 'month': {
      const startIndex = s.getFullYear() * 12 + s.getMonth();
      let k = Math.max(0, Math.floor((after.getFullYear() * 12 + after.getMonth() - startIndex) / every) * every);
      for (let i = 0; i < 400; i++, k += every) {
        const idx = startIndex + k;
        const c = monthCandidate(rule, s, Math.floor(idx / 12), idx % 12);
        if (c && utcDay(c) > utcDay(after) && utcDay(c) >= utcDay(s)) return toDateKey(c);
      }
      return null;
    }
    case 'year': {
      let y = s.getFullYear() + Math.max(0, Math.floor((after.getFullYear() - s.getFullYear()) / every) * every);
      for (let i = 0; i < 400; i++, y += every) {
        const c = new Date(y, s.getMonth(), Math.min(s.getDate(), daysInMonth(y, s.getMonth())));
        if (utcDay(c) > utcDay(after)) return toDateKey(c);
      }
      return null;
    }
    default: return null;
  }
}

/** The first date on or after `key` (used when a repeating task has no date yet). */
function firstOnOrAfter(rule, key) {
  return nextOccurrence(rule, toDateKey(addDays(parseDateKey(key), -1)));
}

const minutesOf = (timeKey) => Number(timeKey.slice(0, 2)) * 60 + Number(timeKey.slice(3, 5));

/**
 * Hourly rules: the time that follows (dateKey, timeKey). The next one on the same day or,
 * when that would be after the day's last one or past midnight, the first one of the day
 * after. Returns { date, time }.
 */
function nextSlot(rule, dateKey, timeKey) {
  const first = rule.first || timeKey;
  const last = rule.last && rule.last >= first ? minutesOf(rule.last) : 24 * 60 - 1;
  const next = minutesOf(timeKey) + (rule.every || 1) * 60;
  if (next <= last) return { date: dateKey, time: `${pad2(Math.floor(next / 60))}:${pad2(next % 60)}` };
  return { date: toDateKey(addDays(parseDateKey(dateKey), 1)), time: first };
}

/** Hourly rules: the first time after the task's own that is still to come. Returns { date, time }. */
function slotAfter(rule, dateKey, timeKey, nowKey, nowTime) {
  const r = rule.first ? rule : { ...rule, first: timeKey };
  // Days behind: today's first time is where to look from.
  let slot = dateKey < nowKey ? { date: toDateKey(addDays(parseDateKey(nowKey), -1)), time: '23:59' } : { date: dateKey, time: timeKey };
  for (let i = 0; i < 60; i++) {
    slot = nextSlot(r, slot.date, slot.time);
    if (slot.date > nowKey || (slot.date === nowKey && slot.time > nowTime)) break;
  }
  return slot;
}

function addUnits(d, freq, n) {
  if (freq === 'day') return addDays(d, n);
  if (freq === 'week') return addDays(d, 7 * n);
  const months = freq === 'year' ? 12 * n : n;
  const y = d.getFullYear() + Math.floor((d.getMonth() + months) / 12);
  const m = (d.getMonth() + months) % 12;
  return new Date(y, m, Math.min(d.getDate(), daysInMonth(y, m)));
}

/**
 * Works out where a repeating task goes after it is completed today.
 * Late or early, the next date is always after both the current date and today,
 * so a task never comes back already overdue (or twice on the same day).
 * Returns { next, count, ended }, and for an hourly rule also `time`: the task's new time.
 * `clock`: { time: the task's time, now: the time of day now }, which an hourly rule needs.
 */
function advance(rule, dueKey, todayKey, clock = null) {
  const count = (rule.count || 0) + 1;
  if (rule.freq === 'hour') {
    const now = isValidTimeKey(clock?.now) ? clock.now : toTimeKey(new Date());
    const time = isValidTimeKey(clock?.time) ? clock.time : rule.first || now;
    // Counted from now: so many hours on, or tomorrow's first when that is too late in the day.
    const slot = rule.from === 'completion' ? nextSlot(rule.first ? rule : { ...rule, first: time }, todayKey, now) : slotAfter(rule, dueKey || todayKey, time, todayKey, now);
    const over = (rule.limit && count >= rule.limit) || (rule.until && slot.date > rule.until);
    return { next: over ? null : slot.date, time: over ? null : slot.time, count, ended: Boolean(over) };
  }
  let next;
  if (rule.from === 'completion') {
    next = toDateKey(addUnits(parseDateKey(todayKey), rule.freq, rule.every || 1));
  } else {
    const base = dueKey && dueKey > todayKey ? dueKey : todayKey;
    next = nextOccurrence(rule, base);
  }
  const ended = !next || (rule.limit && count >= rule.limit) || (rule.until && next > rule.until);
  return { next: ended ? null : next, count, ended: Boolean(ended) };
}

/* ---------- Words ---------- */

const formatDay = (key, opts = { day: 'numeric', month: 'short' }) => parseDateKey(key)?.toLocaleDateString(getLocale(), opts) || key;
const joinDays = (days, names) => (days.length <= 1 ? names[days[0]] : `${days.slice(0, -1).map((d) => names[d]).join(', ')} & ${names[days[days.length - 1]]}`);
// Monday-first order reads more naturally ("Mon & Sun", not "Sun & Mon").
const mondayFirst = (days) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

function monthPhrase(rule, s) {
  if (!s) return '';
  if (rule.monthBy === 'lastWeekday') return `on the last ${DAY_LONG[s.getDay()]}`;
  if (rule.monthBy === 'weekday') return `on the ${ORDINAL[nthOfMonth(s)]} ${DAY_LONG[s.getDay()]}`;
  return `on day ${s.getDate()}`;
}

/** Full description, e.g. "Every 2 weeks on Mon & Thu, until 31 Mar". */
function describeRepeat(rule, { withEnd = true } = {}) {
  if (!rule) return "Doesn't repeat";
  const s = parseDateKey(rule.start);
  const n = rule.every || 1;
  let text;
  if (rule.from === 'completion') {
    const unit = { hour: 'hour', day: 'day', week: 'week', month: 'month', year: 'year' }[rule.freq];
    text = `${n === 1 ? `1 ${unit}` : `${n} ${unit}s`} after each completion`;
  } else if (rule.freq === 'hour') text = n === 1 ? 'Every hour' : `Every ${n} hours`;
  else if (rule.freq === 'day') text = n === 1 ? 'Every day' : `Every ${n} days`;
  else if (rule.freq === 'week') {
    const days = mondayFirst(weekDays(rule));
    if (n === 1 && sameList([...days].sort(), WEEKDAYS_SET)) text = 'Every weekday';
    else if (n === 1 && days.length === 7) text = 'Every day';
    else if (n === 1 && sameList([...days].sort(), [0, 6])) text = 'Every weekend';
    else text = `${n === 1 ? 'Every week' : `Every ${n} weeks`} on ${joinDays(days, days.length > 2 ? DAY_SHORT : DAY_LONG)}`;
  } else if (rule.freq === 'month') text = `${n === 1 ? 'Every month' : `Every ${n} months`} ${monthPhrase(rule, s)}`.trim();
  else text = `${n === 1 ? 'Every year' : `Every ${n} years`}${s ? ` on ${formatDay(rule.start, { day: 'numeric', month: 'long' })}` : ''}`;
  if (rule.freq === 'hour' && rule.last) text += `, last at ${formatTime(rule.last)}`;
  if (withEnd) {
    if (rule.limit) {
      const left = Math.max(0, rule.limit - (rule.count || 0));
      text += `, ${rule.limit} times${rule.count ? ` (${left} left)` : ''}`;
    } else if (rule.until) text += `, until ${formatDay(rule.until, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  return text;
}

/** describeRepeat() for the middle of a sentence: "every week on Monday & Thursday". */
const repeatPhrase = (rule, options) => describeRepeat(rule, options).replace(/^./, (c) => c.toLowerCase());

/** A short label for task rows: "Daily", "Weekdays", "Mon & Wed", "Monthly"… */
function shortRepeat(rule) {
  if (!rule) return '';
  const n = rule.every || 1;
  if (rule.from === 'completion') return `${n} ${rule.freq}${n === 1 ? '' : 's'} after done`;
  if (rule.freq === 'week') {
    const days = mondayFirst(weekDays(rule));
    if (n === 1 && sameList([...days].sort(), WEEKDAYS_SET)) return 'Weekdays';
    if (n === 1 && days.length === 7) return 'Daily';
    if (n === 1 && sameList([...days].sort(), [0, 6])) return 'Weekends';
    const names = days.length > 2 ? days.map((d) => DAY_SHORT[d].slice(0, 2)).join(' ') : joinDays(days, DAY_SHORT);
    return n === 1 ? names : `Every ${n} wks · ${names}`;
  }
  const word = { hour: ['Hourly', 'hours'], day: ['Daily', 'days'], month: ['Monthly', 'months'], year: ['Yearly', 'years'] }[rule.freq];
  return n === 1 ? word[0] : `Every ${n} ${word[1]}`;
}

export { FREQS, MONTH_BY, MAX_EVERY, MAX_HOURS, MAX_LIMIT, DAY_SHORT, DAY_LONG, ORDINAL, nthOfMonth, isLastOfMonth, normalizeRepeat, nextOccurrence, firstOnOrAfter, nextSlot, slotAfter, advance, describeRepeat, repeatPhrase, shortRepeat, monthPhrase };
