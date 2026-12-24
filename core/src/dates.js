/**
 * Dates are local calendar days stored as YYYY-MM-DD, times as 24-hour HH:mm.
 */
import { DAY_WORDS } from './day-words.js';


/**
 * The language used for day names and times. The server sets it (and the time zone)
 * around each request; see runInContext() in message.js. Nothing here awaits, so one
 * person's setting can never leak into another's.
 */
let locale;
export const setLocale = (l) => { locale = l || undefined; };
export const getLocale = () => locale;

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad2 = (n) => String(n).padStart(2, '0');

const toDateKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const toTimeKey = (d = new Date()) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const todayKey = (now = new Date()) => toDateKey(now);

function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return y >= 1970 && y <= 2200 && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

const isValidTimeKey = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Accepts "9:30", "09:30", "09:30:00", "9am", "9:30 pm"; returns "HH:mm" or null. */
function normalizeTime(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  let m = v.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) {
    const h = Number(m[1]); const min = Number(m[2]);
    return h <= 23 && min <= 59 ? `${pad2(h)}:${pad2(min)}` : null;
  }
  m = v.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i);
  if (m) {
    let h = Number(m[1]); const min = Number(m[2] || 0);
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3].toLowerCase() === 'p';
    if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
    return `${pad2(h)}:${pad2(min)}`;
  }
  return null;
}

function parseDateKey(key) {
  if (!isValidDateKey(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function combineDateTime(dateKey, timeKey) {
  const d = parseDateKey(dateKey);
  if (!d) return null;
  if (isValidTimeKey(timeKey)) {
    const [h, min] = timeKey.split(':').map(Number);
    d.setHours(h, min, 0, 0);
  }
  return d;
}

const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Whole calendar days between today and dateKey (DST-safe). */
function dayDiff(dateKey, now = new Date()) {
  const d = parseDateKey(dateKey);
  if (!d) return NaN;
  return Math.round((d - startOfDay(now)) / DAY_MS);
}

/** The moment a task is due. Date-only tasks are due at the end of that day. */
function dueDateTime(task) {
  if (!task || !task.dueDate) return null;
  if (task.dueTime) return combineDateTime(task.dueDate, task.dueTime);
  const d = parseDateKey(task.dueDate);
  if (d) d.setHours(23, 59, 59, 999);
  return d;
}

/** Overdue is derived, never stored. */
function isOverdue(task, now = new Date()) {
  if (!task || task.status !== 'pending') return false;
  const due = dueDateTime(task);
  return Boolean(due) && due.getTime() < now.getTime();
}

function formatTime(timeKey) {
  if (!isValidTimeKey(timeKey)) return '';
  const [h, m] = timeKey.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

/** "Today", "Tomorrow", "Yesterday" in the current language. */
function dayWord(diff) {
  const words = DAY_WORDS[(locale || 'en').split('-')[0]] || DAY_WORDS.en;
  return words[diff + 1];
}

function relativeDayLabel(dateKey, now = new Date()) {
  const d = parseDateKey(dateKey);
  if (!d) return '';
  const diff = dayDiff(dateKey, now);
  if (diff >= -1 && diff <= 1) return dayWord(diff);
  if (diff > 1 && diff < 7) return d.toLocaleDateString(locale, { weekday: 'long' });
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(locale, opts);
}

/** Between a day and a time, as each language writes it. */
const comma = () => (/^(ar|ur)\b/.test(locale || '') ? '، ' : /^zh\b/.test(locale || '') ? ' ' : ', ');

function formatDueLabel(task, now = new Date()) {
  if (!task || !task.dueDate) return '';
  const day = relativeDayLabel(task.dueDate, now);
  return task.dueTime ? `${day}${comma()}${formatTime(task.dueTime)}` : day;
}

const formatLongDate = (date = new Date()) =>
  date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

function formatChatTime(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (toDateKey(d) === toDateKey(now)) return time;
  return `${d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}${comma()}${time}`;
}

function getTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'; } catch { return 'local time'; }
}

export { WEEKDAYS, dayWord, pad2, toDateKey, toTimeKey, todayKey, isValidDateKey, isValidTimeKey, normalizeTime, parseDateKey, combineDateTime, addDays, startOfDay, dayDiff, dueDateTime, isOverdue, formatTime, relativeDayLabel, formatDueLabel, formatLongDate, formatChatTime, getTimeZone };
