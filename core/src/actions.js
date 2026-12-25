/**
 * The fixed list of things that can be done to tasks without the rules: what a hosted model
 * may ask for, and what the app's own suggestions do. Whoever asks only chooses from this
 * list; the task engine does the work, checks every value, and everything can be undone.
 *
 *   { do: 'add', title, date?, time?, repeat? }     { do: 'done', id }      { do: 'reopen', id }
 *       an 'add' found in a text or a photo also has: said (the words it came from), guessed (['date', 'time']: the
 *       parts the text did not say), unsure (the words could not be read for certain: asked before it is added)
 *   { do: 'move', id, date?, time? }                 { do: 'rename', id, title }
 *   { do: 'repeat', id, repeat, date? }              { do: 'delete', id }
 *   { do: 'draft', id, text }                        a message for the person to send, kept with a task ('add' takes one as `draft`)
 *   { do: 'none', why: 'talk' | 'unclear' }
 *
 * `guess: true` on a move marks the new day or time as the assistant's own choice.
 */
import { addDays, formatDueLabel, isValidDateKey, isValidTimeKey, normalizeTime, toDateKey, toTimeKey, todayKey } from './dates.js';
import { normalizeRepeat } from './recurrence.js';
import { plural, repeatLabel, translate } from './i18n/index.js';
import { twinOf } from './sense.js';
import { MAX_SAID, TaskError, cleanDraft } from './tasks.js';

export const MAX_ACTIONS = 10;
/** A proposal may hold more: clearing a full day touches every task in it. */
export const MAX_OFFER = 20;
/** How many tasks are offered from one text or photo. More than this is a list to read, not to tick. */
export const MAX_FOUND = 12;
const KINDS = ['add', 'done', 'reopen', 'move', 'rename', 'repeat', 'delete', 'draft', 'none'];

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

const draftOf = (v) => { const text = cleanDraft(v); if (!text) bad('draft'); return text; };
/** The words a task came from: one line of plain text, or nothing. Never a reason to refuse the action. */
const saidOf = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_SAID).trim() : '');

/** A clean copy of a list of actions, or an error. `ids`: the tasks that may be changed. */
export function checkActions(raw, ids, max = MAX_ACTIONS) {
  if (!Array.isArray(raw) || !raw.length || raw.length > max) bad('list');
  const known = new Set(ids);
  const idOf = (v) => { if (typeof v !== 'string' || !known.has(v)) bad('task'); return v; };
  return raw.map((a) => {
    if (!a || typeof a !== 'object' || !KINDS.includes(a.do)) bad('kind');
    switch (a.do) {
      case 'add': {
        const x = { do: 'add', title: titleOf(a.title), date: dateOf(a.date), time: timeOf(a.time), repeat: repeatOf(a.repeat), ...(a.draft === undefined || a.draft === null ? {} : { draft: draftOf(a.draft) }) };
        const said = saidOf(a.said);
        const guessed = Array.isArray(a.guessed) ? ['date', 'time'].filter((g) => a.guessed.includes(g) && x[g]) : [];
        return { ...x, ...(said ? { said } : {}), ...(guessed.length ? { guessed } : {}), ...(a.unsure === true ? { unsure: true } : {}) };
      }
      case 'move': { const x = { do: 'move', id: idOf(a.id), date: dateOf(a.date), time: timeOf(a.time), ...(a.guess === true ? { guess: true } : {}) }; if (!x.date && !x.time) bad('when'); return x; }
      case 'draft': return { do: 'draft', id: idOf(a.id), text: draftOf(a.text) };
      case 'rename': return { do: 'rename', id: idOf(a.id), title: titleOf(a.title) };
      case 'repeat': { const repeat = repeatOf(a.repeat); if (!repeat) bad('repeat'); return { do: 'repeat', id: idOf(a.id), repeat, date: dateOf(a.date) }; }
      case 'none': return { do: 'none', why: a.why === 'talk' ? 'talk' : 'unclear' };
      default: return { do: a.do, id: idOf(a.id) };
    }
  });
}

/** A time the person gave, or agreed with someone. A time that a plan suggested is not one: it can be planned again, and can wait. */
export const hasFixedTime = (task) => Boolean(task.dueTime) && !(task.guessed || []).includes('time');

/**
 * What a proposal of one kind may hold, out of a list somebody suggested (a model, usually):
 * everything else is dropped, so a proposal can never do more than its name says.
 *   plan     a time today for open tasks that are due and have no fixed one; nothing is moved to another day
 *   sick     today's open tasks put off to a later day, or a message written for one of them
 *   changes  anything on the list, shown first because it is a lot at once
 *   found    new tasks read out of a text or a photo; nothing that exists is touched
 * Tasks that repeat are left alone: moving one would move the whole series.
 */
export function offerActions(kind, raw, tasks, now = new Date()) {
  let list;
  try { list = checkActions(raw, tasks.map((t) => t.id), MAX_OFFER); } catch { return []; }
  const today = todayKey(now); const time = toTimeKey(now);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set();
  const once = (a) => { const k = `${a.do}:${a.id}`; if (seen.has(k)) return false; seen.add(k); return true; };
  const open = (a) => { const t = byId.get(a.id); return t && t.status === 'pending' ? t : null; };
  if (kind === 'plan') {
    return list.filter((a) => { const t = open(a); return a.do === 'move' && t && !t.repeat && t.dueDate && t.dueDate <= today && !hasFixedTime(t) && a.time && a.time > time && (!a.date || a.date === today) && once(a); })
      .map((a) => ({ do: 'move', id: a.id, date: byId.get(a.id).dueDate === today ? null : today, time: a.time, guess: true }));
  }
  if (kind === 'sick') {
    return list.filter((a) => { const t = open(a); return t && t.dueDate === today && ((a.do === 'move' && !t.repeat && a.date && a.date > today) || a.do === 'draft') && once(a); })
      .map((a) => (a.do === 'move' ? { do: 'move', id: a.id, date: a.date, time: null, guess: true } : a));
  }
  if (kind === 'found') {
    const titles = new Set();
    return list.filter((a) => { const k = a.title?.toLocaleLowerCase(); if (a.do !== 'add' || titles.has(k)) return false; titles.add(k); return true; }).slice(0, MAX_FOUND)
      // A day that has passed is no day to put a new task on: it is offered without one.
      .map(({ repeat: _r, draft: _d, ...a }) => (a.date && a.date < today ? { ...a, date: null, time: null, ...(a.guessed ? { guessed: undefined } : {}) } : a))
      .map((a) => JSON.parse(JSON.stringify(a)));
  }
  return list.filter((a) => a.do !== 'none');
}

/**
 * Without a model: a text somebody shared becomes one task to offer, named after its first
 * line. Null when there is nothing in it to name a task after.
 */
export function foundByRules(text) {
  const line = String(text ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).find((l) => /[\p{L}\p{N}]/u.test(l));
  if (!line) return null;
  const title = line.length > 90 ? `${line.slice(0, 90).replace(/\s+\S*$/, '').replace(/[\s,;:.\-–—]+$/, '')}…` : line.replace(/[\s,;:\-–—]+$/, '');
  return [{ do: 'add', title, date: null, time: null, repeat: null }];
}

/** Without a model: what is due today, has no fixed time and doesn't repeat can wait until tomorrow. */
export function sickActions(tasks, now = new Date()) {
  const today = todayKey(now); const tomorrow = toDateKey(addDays(now, 1));
  return tasks.filter((t) => t.status === 'pending' && t.dueDate === today && !hasFixedTime(t) && !t.repeat).slice(0, MAX_OFFER).map((t) => ({ do: 'move', id: t.id, date: tomorrow, time: null, guess: true }));
}

/** The open tasks a plan for today is about: due today or left from earlier, soonest and timed first. */
export function planScope(tasks, now = new Date()) {
  const today = todayKey(now);
  const due = tasks.filter((t) => t.status === 'pending' && t.dueDate && t.dueDate <= today);
  return { due, free: due.filter((t) => !hasFixedTime(t) && !t.repeat) };
}

/**
 * Carries out checked actions. Returns a reply in the engines' own shape.
 * `summary`: 'planned', 'cleared' or 'found', when the actions are a proposal the person said yes to.
 */
export function runActions({ engine, assistant, actions, replyLang, summary = null }) {
  const t = (key, params) => translate(replyLang, `a.${key}`, params);
  const results = [];
  const say = (message, log = []) => results.push({ message, log });
  let drafts = 0;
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
        const input = { title: a.title, dueDate: a.date || (a.repeat || a.time ? todayKey() : null), dueTime: a.time, ...(a.repeat ? { repeat: a.repeat } : {}), ...(a.draft ? { draft: a.draft } : {}), ...(a.said ? { said: a.said } : {}), ...(a.guessed ? { guessed: a.guessed } : {}) };
        const twin = twinOf(engine.getTasks(), assistant.wordsOf, input);
        if (twin?.fill) { const { after } = engine.updateTask(twin.task.id, { ...twin.fill, reminderEnabled: true }); say(t('alreadyNow', { title: after.title, when: when(after) }), [entry('UPDATED', after, formatDueLabel(after))]); break; }
        if (twin) { say(twin.task.dueDate ? t('alreadyWhen', { title: twin.task.title, when: when(twin.task) }) : t('already', { title: twin.task.title })); break; }
        const made = engine.createTask(input, 'chat');
        const detail = [formatDueLabel(made), made.repeat ? repeatLabel(made.repeat, replyLang) : ''].filter(Boolean).join(' · ');
        say([made.dueDate ? t('addedWhen', { title: made.title, when: when(made) }) : t('added', { title: made.title }), made.repeat ? t('repeats', { detail: repeatLabel(made.repeat, replyLang) }) : '', made.draft ? t('draftReady') : ''].filter(Boolean).join(' '), [entry('ADDED', made, detail)]);
        if (made.draft) drafts++;
        break;
      }
      case 'done': case 'reopen': case 'delete': {
        const r = assistant.act({ done: 'complete', reopen: 'reopen', delete: 'delete' }[a.do], task, {});
        say(r.message, r.actionLog);
        break;
      }
      case 'move': {
        // A time that a plan suggested belonged to the day it was planned for: put off to another day, the task has none again.
        if (a.guess && a.date && !a.time && a.date !== task.dueDate && task.dueTime && !hasFixedTime(task)) engine.updateTask(task.id, { dueTime: null });
        const r = assistant.act('move', engine.getTask(task.id), { when: { date: a.date, time: a.time, dateFromTime: false } });
        const now = engine.getTask(task.id);
        // The parts the assistant chose itself stay marked as its guess (a dotted line in the app).
        if (a.guess && now) engine.updateTask(task.id, { guessed: [...new Set([...now.guessed, ...(now.dueDate !== task.dueDate ? ['date'] : []), ...(now.dueTime !== task.dueTime ? ['time'] : [])])] });
        say(r.message, r.actionLog);
        break;
      }
      case 'draft': {
        const { after } = engine.updateTask(task.id, { draft: a.text });
        say(t('drafted', { title: after.title }), [entry('UPDATED', after, translate(replyLang, 'draft.ready'))]);
        drafts++;
        break;
      }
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
  // "Today is clear" only when it is: what has a time stays where it was, also when a message about it is ready to send.
  const head = summary === 'cleared' && engine.getTasks().some((x) => x.status === 'pending' && x.dueDate === todayKey()) ? 'clearedSome' : summary;
  const message = summary === 'found' && changed ? [plural(replyLang, 'a.foundAdded', changed), ...new Set(results.filter((r) => !r.log.length).map((r) => r.message))].join('\n')
    : summary && changed ? [t(head), drafts === 1 ? t('draftReady') : drafts ? t('draftsReady') : ''].filter(Boolean).join(' ')
    : changed > 3 ? t('changedMany', { n: changed }) : [...new Set(lines)].join('\n');
  return { message: message || t('okay'), actionLog: log, queries: [], note: '', unclear: unclear && !log.length, lastTaskId: log.findLast?.((e) => e.type !== 'DELETED')?.taskId || null };
}
