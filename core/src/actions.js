/**
 * The fixed list of things that can be done to tasks without the rules: what a hosted model
 * may ask for, and what the app's own suggestions do. Whoever asks only chooses from this
 * list; the task engine does the work, checks every value, and everything can be undone.
 *
 *   { do: 'add', title, date?, time?, repeat? }     { do: 'done', id }      { do: 'reopen', id }
 *   { do: 'move', id, date?, time? }                 { do: 'rename', id, title }
 *   { do: 'repeat', id, repeat, date? }              { do: 'delete', id }
 *   { do: 'none', why: 'talk' | 'unclear' }
 */
import { formatDueLabel, isValidDateKey, isValidTimeKey, normalizeTime, todayKey } from './dates.js';
import { normalizeRepeat } from './recurrence.js';
import { repeatLabel, translate } from './i18n/index.js';
import { twinOf } from './sense.js';
import { TaskError } from './tasks.js';

export const MAX_ACTIONS = 10;
const KINDS = ['add', 'done', 'reopen', 'move', 'rename', 'repeat', 'delete', 'none'];

const bad = (why) => { throw new Error(`action: ${why}`); };
const titleOf = (v) => { const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; if (!s || s.length > 200) bad('title'); return s; };
const dateOf = (v) => { if (v === undefined || v === null || v === '') return null; if (!isValidDateKey(v)) bad('date'); return v; };
const timeOf = (v) => { if (v === undefined || v === null || v === '') return null; const t = typeof v === 'string' ? normalizeTime(v) : null; if (!t || !isValidTimeKey(t)) bad('time'); return t; };
const repeatOf = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) bad('repeat');
  // Only how often: when it starts and how many times it ran are the engine's to keep.
  const rule = { freq: v.freq, ...(v.every ? { every: v.every } : {}), ...(Array.isArray(v.days) ? { days: v.days } : {}), ...(v.monthBy ? { monthBy: v.monthBy } : {}) };
  if (!normalizeRepeat(rule, todayKey()).ok) bad('repeat');
  return rule;
};

/** A clean copy of a list of actions, or an error. `ids`: the tasks that may be changed. */
export function checkActions(raw, ids) {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_ACTIONS) bad('list');
  const known = new Set(ids);
  const idOf = (v) => { if (typeof v !== 'string' || !known.has(v)) bad('task'); return v; };
  return raw.map((a) => {
    if (!a || typeof a !== 'object' || !KINDS.includes(a.do)) bad('kind');
    switch (a.do) {
      case 'add': return { do: 'add', title: titleOf(a.title), date: dateOf(a.date), time: timeOf(a.time), repeat: repeatOf(a.repeat) };
      case 'move': { const x = { do: 'move', id: idOf(a.id), date: dateOf(a.date), time: timeOf(a.time) }; if (!x.date && !x.time) bad('when'); return x; }
      case 'rename': return { do: 'rename', id: idOf(a.id), title: titleOf(a.title) };
      case 'repeat': { const repeat = repeatOf(a.repeat); if (!repeat) bad('repeat'); return { do: 'repeat', id: idOf(a.id), repeat, date: dateOf(a.date) }; }
      case 'none': return { do: 'none', why: a.why === 'talk' ? 'talk' : 'unclear' };
      default: return { do: a.do, id: idOf(a.id) };
    }
  });
}

/** Carries out checked actions. Returns a reply in the engines' own shape. */
export function runActions({ engine, assistant, actions, replyLang }) {
  const t = (key, params) => translate(replyLang, `a.${key}`, params);
  const results = [];
  const say = (message, log = []) => results.push({ message, log });
  const entry = (type, task, detail = '') => ({ type, taskId: task.id, title: task.title, detail });
  // "for today", not "for Today": English names these days with a capital only at the start of a line.
  const when = (task) => (replyLang === 'en' ? formatDueLabel(task).replace(/^(Today|Tomorrow|Yesterday)\b/, (w) => w.toLowerCase()) : formatDueLabel(task));
  let unclear = false;
  for (const a of actions) {
    const task = a.id ? engine.getTask(a.id) : null;
    if (a.id && !task) continue;
    // What was done before something fails stays done, and is in the reply and the log like the rest.
    try { one(a, task); } catch (e) { if (!(e instanceof TaskError)) throw e; say(t('failed')); break; }
  }
  function one(a, task) {
    switch (a.do) {
      case 'add': {
        const input = { title: a.title, dueDate: a.date || (a.repeat || a.time ? todayKey() : null), dueTime: a.time, ...(a.repeat ? { repeat: a.repeat } : {}) };
        const twin = twinOf(engine.getTasks(), assistant.wordsOf, input);
        if (twin?.fill) { const { after } = engine.updateTask(twin.task.id, { ...twin.fill, reminderEnabled: true }); say(t('alreadyNow', { title: after.title, when: when(after) }), [entry('UPDATED', after, formatDueLabel(after))]); break; }
        if (twin) { say(twin.task.dueDate ? t('alreadyWhen', { title: twin.task.title, when: when(twin.task) }) : t('already', { title: twin.task.title })); break; }
        const made = engine.createTask(input, 'chat');
        const detail = [formatDueLabel(made), made.repeat ? repeatLabel(made.repeat, replyLang) : ''].filter(Boolean).join(' · ');
        say([made.dueDate ? t('addedWhen', { title: made.title, when: when(made) }) : t('added', { title: made.title }), made.repeat ? t('repeats', { detail: repeatLabel(made.repeat, replyLang) }) : ''].filter(Boolean).join(' '), [entry('ADDED', made, detail)]);
        break;
      }
      case 'done': case 'reopen': case 'delete': {
        const r = assistant.act({ done: 'complete', reopen: 'reopen', delete: 'delete' }[a.do], task, {});
        say(r.message, r.actionLog);
        break;
      }
      case 'move': { const r = assistant.act('move', task, { when: { date: a.date, time: a.time, dateFromTime: false } }); say(r.message, r.actionLog); break; }
      case 'rename': { const { after } = engine.updateTask(task.id, { title: a.title }); say(t('updated', { title: task.title, detail: after.title }), [entry('UPDATED', after, after.title)]); break; }
      case 'repeat': {
        const { after } = engine.updateTask(task.id, { repeat: a.repeat, dueDate: a.date || task.dueDate || todayKey() });
        const detail = repeatLabel(after.repeat, replyLang);
        say(t('updated', { title: after.title, detail }), [entry('UPDATED', after, detail)]);
        break;
      }
      default: if (a.why === 'unclear') unclear = true; say(t(a.why === 'talk' ? 'nothingAdded' : 'notUnderstood'));
    }
  }
  const log = results.flatMap((r) => r.log).map((e) => ({ ...e, type: String(e.type).toUpperCase() }));
  const changed = new Set(log.map((e) => e.taskId)).size;
  const lines = results.filter((r) => r.log.length || results.length === 1 || !results.some((x) => x.log.length)).map((r) => r.message);
  const message = changed > 3 ? t('changedMany', { n: changed }) : [...new Set(lines)].join('\n');
  return { message: message || t('okay'), actionLog: log, queries: [], note: '', unclear: unclear && !log.length, lastTaskId: log.findLast?.((e) => e.type !== 'DELETED')?.taskId || null };
}
