/**
 * What the assistant notices in a person's own tasks, to offer at the right moment:
 *   waiting  something they were waiting for, whose day has come: "any news?"
 *   repeat   something they keep doing at a steady rhythm that doesn't repeat by itself yet
 *
 * Nothing here is generic. With no such task there is nothing to offer, and a suggestion
 * answered with "Not now" is never made again (settings.declined).
 */
import { addDays, dayDiff, parseDateKey, toDateKey } from './dates.js';
import { hasFixedTime, planScope } from './actions.js';
import { normalize } from './normalize.js';
import { normPattern } from './multilang.js';

/** "Waiting for…", in every language the app speaks: a title may be in any of them. */
const WAITING = new RegExp([
  "^(?:wait(?:ing)? (?:for|on)|await(?:ing)?|expect(?:ing)?|hear(?:ing)? back from|follow up (?:with|on))(?![\\p{L}\\p{N}])",
  '^(?:esperar|esperando|aguardar|aguardando|attendre|en attente de|j\'attends|warten auf|warte auf|tunggu|menunggu|nunggu)(?![\\p{L}\\p{N}])',
  '^(?:ждать|жду|дождаться|ожидать|ожидаю)(?![\\p{L}\\p{N}])', '^(?:انتظار|انتظر|بانتظار|في انتظار)', '^等', '等待', 'इंतज़ार|इंतजार|प्रतीक्षा', 'انتظار', 'অপেক্ষা', '(?<![a-z])(?:intezar|intizar|intezaar)(?![a-z])',
].map(normPattern).join('|'), 'u');

export const isWaiting = (task) => WAITING.test(normalize(task.title).trim());

const nameOf = (title) => normalize(title).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const WAIT_DAYS = 3; // with no day set, ask this long after it was written down
const MIN_TIMES = 3;

/** The rhythm of a list of days (oldest first), or null: every gap has to fit the same one. */
function rhythm(days) {
  const gaps = days.slice(1).map((d, i) => dayDiff(d, parseDateKey(days[i])));
  const all = (min, max) => gaps.every((g) => g >= min && g <= max);
  const last = parseDateKey(days.at(-1));
  if (all(1, 1)) return { rule: { freq: 'day' }, period: 1 };
  if (all(6, 8)) return { rule: { freq: 'week', days: [last.getDay()] }, period: 7 };
  if (all(13, 15)) return { rule: { freq: 'week', every: 2, days: [last.getDay()] }, period: 14 };
  if (all(27, 32)) return { rule: { freq: 'month', monthBy: 'date' }, period: 30 };
  return null;
}

/** The next day of a rhythm after `last`, never in the past. */
function nextDay({ rule, period }, last, today) {
  const base = parseDateKey(last);
  for (let i = 1; i < 400; i++) {
    const length = new Date(base.getFullYear(), base.getMonth() + i + 1, 0).getDate();
    const d = rule.freq === 'month' ? new Date(base.getFullYear(), base.getMonth() + i, Math.min(base.getDate(), length)) : addDays(base, period * i);
    if (toDateKey(d) >= today) return toDateKey(d);
  }
  return today;
}

/**
 * @returns {{ kind: 'waiting' | 'repeat', key: string, taskId: string | null, title: string, n?: number, repeat?: object, date?: string, time?: string | null }[]}
 * At most one of each kind, the waiting question first.
 */
export function notices(tasks, settings = {}, now = new Date()) {
  const today = toDateKey(now);
  const declined = new Set(settings.declined || []);
  const out = [];

  const waiting = tasks
    .filter((t) => t.status === 'pending' && isWaiting(t) && !declined.has(`waiting:${t.id}`))
    .map((t) => ({ task: t, askOn: t.dueDate || toDateKey(addDays(new Date(t.createdAt), WAIT_DAYS)) }))
    .filter((x) => x.askOn <= today)
    .sort((a, b) => (a.askOn < b.askOn ? -1 : 1))[0];
  if (waiting) out.push({ kind: 'waiting', key: `waiting:${waiting.task.id}`, taskId: waiting.task.id, title: waiting.task.title });

  // Done several times at a steady rhythm, and nothing makes it come back yet.
  const groups = new Map();
  for (const t of tasks) {
    const name = nameOf(t.title);
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, { done: [], open: [] });
    groups.get(name)[t.status === 'completed' ? 'done' : 'open'].push(t);
  }
  let best = null;
  for (const [name, { done, open }] of groups) {
    const key = `repeat:${name}`.slice(0, 120);
    if (done.length < MIN_TIMES || declined.has(key) || open.some((t) => t.repeat)) continue;
    const days = [...new Set(done.map((t) => t.dueDate || (t.completedAt ? toDateKey(new Date(t.completedAt)) : null)).filter(Boolean))].sort().slice(-4);
    if (days.length < MIN_TIMES) continue;
    const found = rhythm(days);
    // Still going on: the last time is no more than a period and a half ago.
    if (!found || dayDiff(today, parseDateKey(days.at(-1))) > found.period * 1.5) continue;
    const latest = done.filter((t) => (t.dueDate || '') <= days.at(-1)).sort((a, b) => ((a.completedAt || '') < (b.completedAt || '') ? 1 : -1))[0] || done[0];
    const waitingOne = open.find((t) => !t.repeat) || null;
    const notice = { kind: 'repeat', key, taskId: waitingOne?.id || null, title: (waitingOne || latest).title, n: done.length, repeat: found.rule, date: waitingOne?.dueDate || nextDay(found, days.at(-1), today), time: waitingOne ? waitingOne.dueTime : latest.dueTime || null, last: days.at(-1) };
    if (!best || notice.last > best.last) best = notice;
  }
  if (best) { delete best.last; out.push(best); }
  return out;
}

/** When the morning message comes, unless reminders for the day start earlier than that. */
const MORNING = 8 * 60;
const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * The next morning message, for the phone to keep ready as a notification, or null. It comes
 * on a day that is full enough for a plan to help (the same measure as `planDue`), once,
 * before that day's reminders, and not at all once it was switched off or a plan was turned
 * down twice in a row. Worked out from the tasks as they are now, so it is planned again
 * whenever they change.
 *
 * @returns {{ at: Date, day: string, n: number, first: object | null } | null} `n` things are due that day; `first` is the earliest one with a fixed time.
 */
export function morningMessage(tasks, settings = {}, now = new Date()) {
  const { day: asked = null, no = 0 } = settings.plan || {};
  if (settings.morning === false || no >= PLAN_DECLINES) return null;
  const reminders = /^\d\d:\d\d$/.test(settings.defaultReminderTime || '') ? minutesOf(settings.defaultReminderTime) : 9 * 60;
  const minutes = Math.max(5 * 60, Math.min(MORNING, reminders - 30));
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(minutes / 60), minutes % 60);
  if (at <= now) at.setDate(at.getDate() + 1);
  const day = toDateKey(at);
  if (asked === day) return null;
  const { due, free } = planScope(tasks, at);
  if (due.length < 3 || free.length < 2) return null;
  const first = due.filter((t) => t.dueDate === day && hasFixedTime(t)).sort((a, b) => (a.dueTime < b.dueTime ? -1 : 1))[0] || null;
  return { at, day, n: due.length, first };
}

/** How often in a row "Not now" ends the morning plan for good (asking for one still works). */
export const PLAN_DECLINES = 2;

/**
 * Whether to ask for a plan by itself now: once a day, in the morning, when the day is full
 * enough for an order to help, and never after it was turned down twice in a row.
 */
export function planDue(tasks, settings = {}, now = new Date()) {
  const { day = null, no = 0 } = settings.plan || {};
  if (day === toDateKey(now) || no >= PLAN_DECLINES || now.getHours() < 5 || now.getHours() >= 15) return false;
  const { due, free } = planScope(tasks, now);
  return due.length >= 3 && free.length >= 2;
}
