/**
 * The fixed list of things that can be done to tasks without the rules: what a hosted model
 * may ask for, and what the app's own suggestions do. Whoever asks only chooses from this
 * list; the task engine does the work, checks every value, and everything can be undone.
 *
 *   { do: 'add', title, date?, time?, repeat? }     { do: 'done', id }      { do: 'reopen', id }
 *       an 'add' found in a text or a photo also has: said (the words it came from), guessed (['date', 'time']: the
 *       parts the text did not say), unsure (the words could not be read for certain: asked before it is added)
 *       and it can fill in the rest of the task's form (see below)
 *   { do: 'move', id, date?, time? }                 { do: 'rename', id, title }
 *   { do: 'repeat', id, repeat, date?, time? }       { do: 'delete', id }
 *   { do: 'set', id, …the rest of the form }         at least one of:
 *       notes (text), priority ('low' | 'medium' | 'high'), category (a name),
 *       remind (minutes before the task's time; 0: at that time; false: no reminder),
 *       alarm (true | false: ring like an alarm), again (ring again every so many minutes until done; 0: once)
 *   A repeat is { freq: 'hour' | 'day' | 'week' | 'month' | 'year', every?, days?, monthBy?, from?: 'completion',
 *       until?: 'YYYY-MM-DD', limit?: times, last?: 'HH:MM' (hourly: no later than this) }
 *   { do: 'draft', id, text }                        a message for the person to send, kept with a task ('add' takes one as `draft`)
 *   { do: 'none', why: 'talk' | 'unclear' }
 *   { do: 'all', change, among?, day?, inCategory?, except?, date?, time?, …form }
 *       the same change for every task of a group, picked here from the whole list (see expandAll):
 *       "mark everything as done", "move all of today's to tomorrow", "all the work ones are urgent"
 *   { do: 'remember', fact }                        something lasting the person said about themselves (memory.js)
 *   { do: 'forget', fact }                          `fact`: the id of one of the things remembered
 *
 * `guess: true` on a move marks the new day or time as the assistant's own choice.
 */
import { addDays, combineDateTime, formatDueLabel, isValidDateKey, isValidTimeKey, normalizeTime, toDateKey, toTimeKey, todayKey } from './dates.js';
import { normalizeRepeat } from './recurrence.js';
import { capital, offsetLabel, plural, repeatLabel, translate } from './i18n/index.js';
import { twinOf } from './sense.js';
import { MAX_SAID, TaskError, cleanDraft } from './tasks.js';
import { MAX_FACTS, cleanFact, withFact } from './memory.js';

/**
 * As many as a full list has tasks: "mark everything as done" has to mean every one of them
 * in one go. (It used to be ten, and the eleventh task of "all" was left open.) What keeps a
 * sweeping change safe is not this number: it is shown first and waits for a yes, see SWEEP.
 */
export const MAX_ACTIONS = 100;
/** A proposal holds as many: clearing a full day, or a whole list, touches every task in it. */
export const MAX_OFFER = 100;
/** New tasks out of one message: more than this is a list to read, not to add. */
export const MAX_NEW = 12;
/**
 * Changing more tasks than this at once is a sweep: done on a yes, not on the strength of one
 * sentence that may have been misheard. The rules ask the same before they change "all".
 */
export const SWEEP = 5;
/** How many tasks are offered from one text or photo. More than this is a list to read, not to tick. */
export const MAX_FOUND = 12;
const KINDS = ['add', 'done', 'reopen', 'move', 'rename', 'repeat', 'set', 'delete', 'draft', 'none', 'remember', 'forget'];
/** About the person, not about a task. */
const MEMORY = ['remember', 'forget'];

const bad = (why) => { throw new Error(`action: ${why}`); };
const titleOf = (v) => { const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; if (!s || s.length > 200) bad('title'); return s; };
const dateOf = (v) => { if (v === undefined || v === null || v === '') return null; if (!isValidDateKey(v)) bad('date'); return v; };
const timeOf = (v) => { if (v === undefined || v === null || v === '') return null; const t = typeof v === 'string' ? normalizeTime(v) : null; if (!t || !isValidTimeKey(t)) bad('time'); return t; };
/** A day and/or time offered to the person instead of set: { date?, time? }, or null. Something unreadable in it is no reason to refuse the rest. */
const suggestOf = (v) => {
  if (!v || typeof v !== 'object') return null;
  let date = null; let time = null;
  try { date = dateOf(v.date); } catch { /* left out */ }
  try { time = timeOf(v.time); } catch { /* left out */ }
  return date || time ? { ...(date ? { date } : {}), ...(time ? { time } : {}) } : null;
};
const repeatOf = (v) => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) bad('repeat');
  // How often and for how long: when it starts and how many times it ran are the engine's to keep.
  // A last time of the day is for hourly rules only, and has to be a time.
  const named = v.last !== undefined && v.last !== null && v.last !== '';
  const last = named && typeof v.last === 'string' ? normalizeTime(v.last) : null;
  if (named && (v.freq !== 'hour' || !last || !isValidTimeKey(last))) bad('repeat');
  const rule = {
    freq: v.freq, ...(v.every ? { every: v.every } : {}), ...(Array.isArray(v.days) ? { days: v.days } : {}), ...(v.monthBy ? { monthBy: v.monthBy } : {}),
    ...(v.from === 'completion' ? { from: 'completion' } : {}), ...(v.until ? { until: v.until } : {}), ...(v.limit ? { limit: v.limit } : {}), ...(last ? { last } : {}),
  };
  if (!normalizeRepeat(rule, todayKey()).ok) bad('repeat');
  return rule;
};

const PRIORITIES = ['low', 'medium', 'high'];
const given = (v) => v !== undefined && v !== null;
/**
 * The rest of a task's form, as far as an action fills it in: only the keys that were given,
 * each checked. Text is trimmed to what a task can hold; a wrong kind of value refuses the action.
 */
function formOf(a) {
  const out = {};
  if (given(a.notes)) { if (typeof a.notes !== 'string') bad('notes'); const notes = a.notes.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').trim().slice(0, 2000); if (notes) out.notes = notes; }
  if (given(a.priority)) { if (!PRIORITIES.includes(a.priority)) bad('priority'); out.priority = a.priority; }
  if (given(a.category)) { if (typeof a.category !== 'string') bad('category'); const category = a.category.replace(/\s+/g, ' ').trim().slice(0, 30); if (category) out.category = category; }
  if (given(a.remind)) { if (a.remind !== false && !(Number.isInteger(a.remind) && a.remind >= 0 && a.remind <= 43200)) bad('remind'); out.remind = a.remind; }
  if (given(a.alarm)) { if (typeof a.alarm !== 'boolean') bad('alarm'); out.alarm = a.alarm; }
  if (given(a.again)) { if (!(Number.isInteger(a.again) && a.again >= 0 && a.again <= 240)) bad('again'); out.again = a.again; }
  return out;
}
/** The same as fields of a task, for the engine. */
const formFields = (f) => ({
  ...('notes' in f ? { description: f.notes } : {}), ...('priority' in f ? { priority: f.priority } : {}), ...('category' in f ? { category: f.category } : {}),
  ...('remind' in f ? (f.remind === false ? { reminderEnabled: false, reminderOffset: null, reminderAt: null, alarmSound: false, alertRepeat: 0 } : { reminderEnabled: true, reminderOffset: f.remind || null, reminderAt: null }) : {}),
  ...('alarm' in f && f.remind !== false ? { alarmSound: f.alarm, ...(f.alarm ? { reminderEnabled: true } : {}) } : {}),
  ...('again' in f && f.remind !== false ? { alertRepeat: f.again, ...(f.again ? { reminderEnabled: true } : {}) } : {}),
});

const draftOf = (v) => { const text = cleanDraft(v); if (!text) bad('draft'); return text; };
/** The words a task came from: one line of plain text, or nothing. Never a reason to refuse the action. */
const saidOf = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_SAID).trim() : '');

/** A clean copy of a list of actions, or an error. `ids`: the tasks that may be changed. `facts`: the ids of what is remembered about the person, which may be forgotten. */
export function checkActions(raw, ids, max = MAX_ACTIONS, facts = []) {
  if (!Array.isArray(raw) || !raw.length || raw.length > max) bad('list');
  const known = new Set(ids);
  const idOf = (v) => { if (typeof v !== 'string' || !known.has(v)) bad('task'); return v; };
  return raw.map((a) => {
    if (!a || typeof a !== 'object' || !KINDS.includes(a.do)) bad('kind');
    switch (a.do) {
      case 'add': {
        const x = { do: 'add', title: titleOf(a.title), date: dateOf(a.date), time: timeOf(a.time), repeat: repeatOf(a.repeat), ...formOf(a), ...(a.draft === undefined || a.draft === null ? {} : { draft: draftOf(a.draft) }) };
        const said = saidOf(a.said);
        const guessed = Array.isArray(a.guessed) ? ['date', 'time'].filter((g) => a.guessed.includes(g) && x[g]) : [];
        const suggest = suggestOf(a.suggest);
        return { ...x, ...(said ? { said } : {}), ...(guessed.length ? { guessed } : {}), ...(a.unsure === true ? { unsure: true } : {}), ...(suggest ? { suggest } : {}) };
      }
      case 'move': {
        // A move may be only a suggestion: then nothing moves unless the person says yes.
        const suggest = suggestOf(a.suggest);
        const x = { do: 'move', id: idOf(a.id), date: dateOf(a.date), time: timeOf(a.time), ...(a.guess === true ? { guess: true } : {}), ...(suggest ? { suggest } : {}) };
        if (!x.date && !x.time && !suggest) bad('when');
        return x;
      }
      case 'draft': return { do: 'draft', id: idOf(a.id), text: draftOf(a.text) };
      case 'rename': return { do: 'rename', id: idOf(a.id), title: titleOf(a.title) };
      case 'repeat': { const repeat = repeatOf(a.repeat); if (!repeat) bad('repeat'); const time = timeOf(a.time); return { do: 'repeat', id: idOf(a.id), repeat, date: dateOf(a.date), ...(time ? { time } : {}) }; }
      case 'set': { const form = formOf(a); if (!Object.keys(form).length) bad('set'); return { do: 'set', id: idOf(a.id), ...form }; }
      // 'empty': a group of tasks ("everything for Friday") that has none in it.
      case 'none': return { do: 'none', why: a.why === 'talk' ? 'talk' : a.why === 'empty' ? 'empty' : 'unclear' };
      case 'remember': { const fact = cleanFact(a.fact); if (!fact) bad('fact'); return { do: 'remember', fact }; }
      case 'forget': { if (typeof a.fact !== 'string' || !facts.includes(a.fact)) bad('fact'); return { do: 'forget', fact: a.fact }; }
      default: return { do: a.do, id: idOf(a.id) };
    }
  });
}

const CHANGES = ['done', 'reopen', 'delete', 'move', 'set'];
const FORM_KEYS = ['notes', 'priority', 'category', 'remind', 'alarm', 'again'];
/**
 * Turns each { do: 'all', … } into one action per task it covers, picked by code from the
 * whole list, so that none is ever left out (a model that lists fourteen tasks one by one can
 * miss one, and it is shown at most eighty). The rest of the list is left as it is.
 *   change    'done' | 'reopen' | 'delete' | 'move' (with date and/or time) | 'set' (with the form's keys)
 *   among     'open' (the default; 'finished' for reopen) | 'finished' | 'any'
 *   day       a date, 'before' (left from earlier days), 'none' (no day), or nothing for any day
 *   inCategory  one of the person's categories, or nothing (`category` is for a 'set' that changes it)
 *   except    ids of tasks to leave out
 * A group with no task in it becomes { do: 'none', why: 'empty' }. Anything else that is wrong
 * is left as it is, for checkActions to refuse.
 */
export function expandAll(actions, tasks, now = new Date()) {
  if (!Array.isArray(actions)) return actions;
  const today = todayKey(now);
  return actions.flatMap((a) => {
    if (!a || a.do !== 'all') return [a];
    if (!CHANGES.includes(a.change)) return [a];
    const among = ['open', 'finished', 'any'].includes(a.among) ? a.among : a.change === 'reopen' ? 'finished' : 'open';
    const except = new Set(Array.isArray(a.except) ? a.except : []);
    const category = typeof a.inCategory === 'string' && a.inCategory.trim() ? a.inCategory.trim().toLocaleLowerCase() : null;
    const picked = tasks.filter((t) => {
      if (except.has(t.id)) return false;
      if (among === 'open' && t.status !== 'pending') return false;
      if (among === 'finished' && t.status !== 'completed') return false;
      if (a.day === 'before') { if (!t.dueDate || t.dueDate >= today) return false; }
      else if (a.day === 'none') { if (t.dueDate) return false; }
      else if (typeof a.day === 'string' && a.day) { if (t.dueDate !== a.day) return false; }
      if (category && (t.category || '').toLocaleLowerCase() !== category) return false;
      return true;
    });
    if (!picked.length) return [{ do: 'none', why: 'empty' }];
    const extra = a.change === 'move' ? { date: a.date ?? null, time: a.time ?? null }
      : a.change === 'set' ? Object.fromEntries(FORM_KEYS.filter((k) => a[k] !== undefined && a[k] !== null).map((k) => [k, a[k]])) : {};
    return picked.map((t) => ({ do: a.change, id: t.id, ...extra }));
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
  // A proposal is about tasks. What to remember about the person is never part of one.
  try { list = checkActions(Array.isArray(raw) ? raw.filter((a) => !MEMORY.includes(a?.do)) : raw, tasks.map((t) => t.id), MAX_OFFER); } catch { return []; }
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
      .map(({ repeat: _r, draft: _d, notes: _n, priority: _p, category: _c, remind: _m, alarm: _a, again: _g, ...a }) => (a.date && a.date < today ? { ...a, date: null, time: null, ...(a.guessed ? { guessed: undefined } : {}) } : a))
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
 * `asAsked` in the answer: every action did what it says, so a sentence written along with the
 * list (a model's own reply) is true of what happened. False when one was already there, was gone
 * or failed: then the app's own lines say what was done.
 * `memory`: what is kept about the person: { on, facts(), save(list) → whether it is the first thing ever kept }.
 */
export function runActions({ engine, assistant, actions, replyLang, summary = null, memory = null }) {
  const t = (key, params) => translate(replyLang, `a.${key}`, params);
  const results = [];
  /** `keep`: said whatever else there is to say, though no task changed with it. */
  const say = (message, log = [], keep = false) => results.push({ message, log, keep });
  let note = '';
  let drafts = 0;
  const entry = (type, task, detail = '') => ({ type, taskId: task.id, title: task.title, detail });
  // "for today", not "for Today": English names these days with a capital only at the start of a line.
  const when = (task) => (replyLang === 'en' ? formatDueLabel(task).replace(/^(Today|Tomorrow|Yesterday)\b/, (w) => w.toLowerCase()) : formatDueLabel(task));
  let unclear = false;
  let asAsked = true;
  /** What the person is offered, not given: a day or time they seemed to mean, as moves they can say yes to. */
  const suggested = [];
  const offerFor = (task, s) => {
    if (!s || !task || task.status !== 'pending') return;
    const date = s.date || task.dueDate || (s.time && (combineDateTime(todayKey(), s.time) > new Date() ? todayKey() : toDateKey(addDays(new Date(), 1))));
    const time = s.time || task.dueTime || null;
    if (date === task.dueDate && time === task.dueTime) return;
    suggested.push({ do: 'move', id: task.id, date: date || null, time });
  };
  for (const a of actions) {
    const task = a.id ? engine.getTask(a.id) : null;
    if (a.id && !task) { asAsked = false; continue; }
    // What was done before something fails stays done, and is in the reply and the log like the rest.
    try { one(a, task); } catch (e) { if (!(e instanceof TaskError)) throw e; asAsked = false; say(t('failed')); break; }
  }
  function one(a, task) {
    switch (a.do) {
      case 'add': {
        // An hourly task without a day finds its own first time: the next one still to come.
        const hourly = a.repeat?.freq === 'hour';
        // A title starts with a capital, as the ones the rules make do: a model often keeps the person's small letter.
        // A time without a day is the next time it comes: today while it is still ahead, tomorrow once it has passed.
        const coming = (time) => (combineDateTime(todayKey(), time) > new Date() ? todayKey() : toDateKey(addDays(new Date(), 1)));
        const input = { title: capital(a.title, replyLang), dueDate: a.date || (a.repeat && !hourly ? todayKey() : a.time && !a.repeat ? coming(a.time) : null), dueTime: a.time, ...(a.repeat ? { repeat: a.repeat } : {}), ...formFields(a), ...(a.draft ? { draft: a.draft } : {}), ...(a.said ? { said: a.said } : {}), ...(a.guessed ? { guessed: a.guessed } : {}) };
        const twin = twinOf(engine.getTasks(), assistant.wordsOf, input);
        if (twin) asAsked = false;
        if (twin?.fill) { const { after } = engine.updateTask(twin.task.id, { ...twin.fill, reminderEnabled: true }); say(t('alreadyNow', { title: after.title, when: when(after) }), [entry('UPDATED', after, formatDueLabel(after))]); break; }
        if (twin) { say(twin.task.dueDate ? t('alreadyWhen', { title: twin.task.title, when: when(twin.task) }) : t('already', { title: twin.task.title })); break; }
        const made = engine.createTask(input, 'chat');
        offerFor(made, a.suggest);
        const detail = [formatDueLabel(made), made.repeat ? repeatLabel(made.repeat, replyLang) : '', made.priority !== 'medium' ? translate(replyLang, `priority.${made.priority}`) : ''].filter(Boolean).join(' · ');
        say([made.dueDate ? t('addedWhen', { title: made.title, when: when(made) }) : t('added', { title: made.title }), made.repeat ? t('repeats', { detail: repeatLabel(made.repeat, replyLang) }) : '', made.draft ? t('draftReady') : ''].filter(Boolean).join(' '), [entry('ADDED', made, detail)]);
        if (made.draft) drafts++;
        break;
      }
      case 'done': case 'reopen': case 'delete': {
        const r = assistant.act({ done: 'complete', reopen: 'reopen', delete: 'delete' }[a.do], task, {});
        // A task that repeats is back on the list for its next time: said even when many things are done at once,
        // or "I marked everything as done" would leave the person wondering why one of them is still there.
        say(r.message, r.actionLog, a.do === 'done' && Boolean(task.repeat) && engine.getTask(task.id)?.status === 'pending');
        break;
      }
      case 'move': {
        if (!a.date && !a.time) { offerFor(task, a.suggest); break; }
        // A time that a plan suggested belonged to the day it was planned for: put off to another day, the task has none again.
        if (a.guess && a.date && !a.time && a.date !== task.dueDate && task.dueTime && !hasFixedTime(task)) engine.updateTask(task.id, { dueTime: null });
        const r = assistant.act('move', engine.getTask(task.id), { when: { date: a.date, time: a.time, dateFromTime: false } });
        const now = engine.getTask(task.id);
        // The parts the assistant chose itself stay marked as its guess (a dotted line in the app).
        if (a.guess && now) engine.updateTask(task.id, { guessed: [...new Set([...now.guessed, ...(now.dueDate !== task.dueDate ? ['date'] : []), ...(now.dueTime !== task.dueTime ? ['time'] : [])])] });
        say(r.message, r.actionLog);
        offerFor(engine.getTask(task.id), a.suggest);
        break;
      }
      case 'draft': {
        const { after } = engine.updateTask(task.id, { draft: a.text });
        say(t('drafted', { title: after.title }), [entry('UPDATED', after, translate(replyLang, 'draft.ready'))]);
        drafts++;
        break;
      }
      case 'rename': { const { after } = engine.updateTask(task.id, { title: capital(a.title, replyLang) }); say(t('updated', { title: task.title, detail: after.title }), [entry('UPDATED', after, after.title)]); break; }
      case 'set': {
        const { after } = engine.updateTask(task.id, formFields(a));
        const detail = [
          'priority' in a ? translate(replyLang, `priority.${a.priority}`) : '', 'category' in a ? after.category : '',
          'remind' in a ? `${translate(replyLang, 'form.reminder')}: ${a.remind === false ? translate(replyLang, 'form.none') : offsetLabel(a.remind, replyLang)}` : '',
          a.alarm ? translate(replyLang, 'form.alarm') : '', 'notes' in a ? translate(replyLang, 'form.notes') : '',
        ].filter(Boolean).join(' · ') || after.title;
        say(t('updated', { title: after.title, detail }), [entry('UPDATED', after, detail)]);
        break;
      }
      case 'repeat': {
        // Another rhythm for an hourly task keeps the time its day starts at.
        const repeat = a.repeat.freq === 'hour' && task.repeat?.freq === 'hour' && task.repeat.first ? { ...a.repeat, first: task.repeat.first } : a.repeat;
        // With a day or a time it is moved there in the same go: "every two hours from 10 tomorrow" is one change.
        const { after } = engine.updateTask(task.id, { repeat, dueDate: a.date || task.dueDate || (repeat.freq === 'hour' ? null : todayKey()), ...(a.time ? { dueTime: a.time } : {}) });
        const detail = [a.date || a.time ? formatDueLabel(after) : '', repeatLabel(after.repeat, replyLang)].filter(Boolean).join(' · ');
        say(t('updated', { title: after.title, detail }), [entry('UPDATED', after, detail)]);
        break;
      }
      case 'remember': {
        if (!memory?.on) { asAsked = false; say(t('memoryOff'), [], true); break; }
        const next = withFact(memory.facts(), a.fact);
        // Known already: nothing to do, and nothing untrue was said about it.
        if (!next) { if (memory.facts().length >= MAX_FACTS) { asAsked = false; say(t('memoryFull', { n: MAX_FACTS }), [], true); } break; }
        // The first time, the person is told where to find it and how to delete it.
        if (memory.save(next)) note = t('memoryFirst');
        say(t('remembered', { fact: a.fact }), [], true);
        break;
      }
      case 'forget': {
        const kept = memory?.facts() || [];
        if (!memory?.on || !kept.some((f) => f.id === a.fact)) { asAsked = false; break; }
        memory.save(kept.filter((f) => f.id !== a.fact));
        say(t('forgotten'), [], true);
        break;
      }
      default:
        if (a.why === 'unclear') unclear = true;
        // Nothing fitted a group the model named: its sentence would say otherwise.
        if (a.why === 'empty') asAsked = false;
        say(t(a.why === 'talk' ? 'nothingAdded' : a.why === 'empty' ? 'nothingToChange' : 'notUnderstood'));
    }
  }
  // One entry for a task that several actions changed (moved and made to repeat, say): as it is now.
  const log = [];
  for (const e of results.flatMap((r) => r.log).map((x) => ({ ...x, type: String(x.type).toUpperCase() }))) {
    const earlier = e.type === 'UPDATED' ? log.find((x) => x.taskId === e.taskId && x.type === 'UPDATED') : null;
    const now = earlier ? engine.getTask(e.taskId) : null;
    if (earlier && now) Object.assign(earlier, { title: now.title, detail: [formatDueLabel(now), now.repeat ? repeatLabel(now.repeat, replyLang) : ''].filter(Boolean).join(' · ') || e.detail });
    else log.push(e);
  }
  const changed = new Set(log.map((e) => e.taskId)).size;
  const lines = results.filter((r) => r.log.length || r.keep || results.length === 1 || !results.some((x) => x.log.length)).map((r) => r.message);
  // "Today is clear" only when it is: what has a time stays where it was, also when a message about it is ready to send.
  const head = summary === 'cleared' && engine.getTasks().some((x) => x.status === 'pending' && x.dueDate === todayKey()) ? 'clearedSome' : summary;
  const message = summary === 'found' && changed ? [plural(replyLang, 'a.foundAdded', changed), ...new Set(results.filter((r) => !r.log.length).map((r) => r.message))].join('\n')
    : summary && changed ? [t(head), drafts === 1 ? t('draftReady') : drafts ? t('draftsReady') : ''].filter(Boolean).join(' ')
    // Several changes are counted in one line: each of them is shown as a card under the reply.
    : changed > 1 ? [log.every((e) => e.type === 'ADDED') ? plural(replyLang, 'a.foundAdded', changed) : t('changedMany', { n: changed }), ...[...new Set(results.filter((r) => !r.log.length || r.keep).map((r) => r.message))].slice(0, 3)].join('\n')
    : [...new Set(lines)].join('\n');
  return { message: message || t('okay'), actionLog: log, queries: [], note, unclear: unclear && !log.length, lastTaskId: log.findLast?.((e) => e.type !== 'DELETED')?.taskId || null, asAsked, suggested };
}
