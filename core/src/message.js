/**
 * Turns one message into changes and a reply. The server runs this when there is a
 * connection; the phone runs exactly the same code when there isn't.
 *
 * It is synchronous on purpose: the language (and, on the server, the time zone) is set
 * for the length of the call, so requests can't affect each other.
 */
import { getLocale, setLocale } from './dates.js';
import { deriveId, generateId } from './ids.js';
import { createEnglish } from './english.js';
import { createMultilang } from './multilang.js';
import { detectLanguage } from './detect.js';
import { translate } from './i18n/index.js';
import { createReporter } from './report.js';
import { checkOp, isDeleted, keyOf } from './records.js';
import { checkActions, runActions } from './actions.js';

export const MAX_MESSAGE = 1000;
export const replyId = (messageId) => deriveId(`${messageId}|reply`);

/** "en-PK" for an English message on a phone set to Pakistan; otherwise just the language. */
function localeFor(lang, deviceLocale) {
  try {
    const [l] = Intl.getCanonicalLocales(deviceLocale || lang);
    if (l.split('-')[0] === lang) return l;
  } catch { /* not a locale we know */ }
  return lang;
}

/* ---------- Undo ---------- */

const UNDO_STEPS = 5;
const UNDO_SIZE = 60_000; // characters, all steps together
export const MAX_CONTEXT = 80_000; // the phone keeps it and sends it along with each message
const LOG_SIZE = 15_000; // a message holds 20,000 bytes of log

/**
 * How to take changes back: the old value of everything they touched. `at` (or `now`, per
 * group) tells whether it was changed again since; `was` is when the old value was set.
 */
function reverse(ops, before) {
  return ops.map(({ kind, rid, at, set }) => {
    const old = before.get(keyOf(kind, rid));
    if (!old || (isDeleted(old) && set.deletedAt === undefined)) return { kind, rid, at, made: true };
    const groups = Object.keys(set);
    return { kind, rid, at, set: Object.fromEntries(groups.map((g) => [g, old.data[g] ?? null])), was: Object.fromEntries(groups.map((g) => [g, old.times[g] ?? 0])) };
  }).reverse();
}

/** An old value that was put back counts as unchanged, so that the step before can be undone too. */
function follow(steps, { kind, rid, was = {} }, at) {
  for (const { changes } of steps) for (const x of changes) {
    if (x.kind !== kind || x.rid !== rid) continue;
    for (const [g, time] of Object.entries(was)) if (x.made ? time <= x.at || x.now?.[g] === time : x.set[g] !== undefined && (x.now?.[g] ?? x.at) === time) (x.now ||= {})[g] = at;
  }
}

/** Whether a step can still be taken back: something it made or set is still as it left it. Mirrors `undo` below. */
function alive(replica, step) {
  for (const { kind, rid, at, made, set = {}, now: later = {} } of Array.isArray(step?.changes) ? step.changes : []) {
    const record = ['task', 'stage', 'settings'].includes(kind) ? replica.record(kind, rid) : null;
    if (!record) continue;
    if (made ? !isDeleted(record) && !Object.entries(record.times).some(([g, time]) => time > at && later[g] !== time) : Object.keys(set).some((g) => record.times[g] === (later[g] ?? at))) return true;
  }
  return false;
}

/** The steps without the newest ones that were overtaken by later changes: what is left ends with one "undo" can take back. */
export function liveUndo(context, replica) {
  const steps = Array.isArray(context?.undo) ? context.undo : [];
  let n = steps.length;
  while (n && !alive(replica, steps[n - 1])) n--;
  return steps.slice(0, n);
}

/** Takes the last step back, leaving alone what was changed again by hand or on another device. */
function undo(replica, steps) {
  const { engine } = replica;
  const ops = []; const log = [];
  const last = steps.at(-1);
  for (const change of Array.isArray(last?.changes) ? last.changes : []) {
    try {
      const { kind, rid, at, made, now: later = {} } = change;
      const record = ['task', 'stage', 'settings'].includes(kind) ? replica.record(kind, rid) : null;
      if (!record) continue;
      const was = kind === 'task' ? engine.getTask(rid) : null;
      let set;
      if (made) {
        if (isDeleted(record) || Object.entries(record.times).some(([g, time]) => time > at && later[g] !== time)) continue;
        set = { deletedAt: new Date(replica.stampTime()).toISOString() };
      } else set = Object.fromEntries(Object.entries(change.set).filter(([g]) => record.times[g] === (later[g] ?? at)));
      if (!Object.keys(set).length) continue;
      const op = checkOp({ id: generateId(), kind, rid, at, set });
      const done = replica.put(kind, rid, op.set);
      ops.push(done);
      follow(steps.slice(0, -1), { ...change, was: Object.fromEntries(Object.keys(set).map((g) => [g, change.was?.[g]])) }, done.at);
      if (kind !== 'task') continue;
      replica.rebuild();
      const now = engine.getTask(rid);
      const type = !now ? 'DELETED' : !was ? 'RESTORED' : was.status === now.status ? 'UPDATED' : now.status === 'completed' ? 'COMPLETED' : 'REOPENED';
      const moved = now && was && now.stage !== was.stage && engine.getStages().find((s) => s.id === now.stage);
      log.push({ type, taskId: rid, title: (now || was)?.title || '', detail: moved ? moved.name : '' });
    } catch { /* not something we saved */ }
  }
  if (ops.length) replica.rebuild();
  return { ops, log };
}

/** As many entries as a message can hold. */
function fitting(log) {
  let size = 0;
  return log.filter((e) => (size += e.taskId.length + 70 + 4 * (e.title.length + e.detail.length)) <= LOG_SIZE);
}

/**
 * `actions`: a list from actions.js to carry out in place of reading the text (chosen by a
 * hosted model, or by a suggestion the person accepted). `quiet`: nobody typed anything, so
 * the reply doesn't answer a message.
 *
 * @returns {{ ops: object[], reply: object, context: object, unclear: boolean }} `unclear`: nothing in the message was understood.
 */
export function runMessage({ replica, id, text = '', context = null, locale = null, actions = null, quiet = false }) {
  const { engine } = replica;
  const appLanguage = replica.currentLanguage();
  const { lang, replyLang } = detectLanguage(text, appLanguage);
  const localeBefore = getLocale();
  let n = 0;
  engine.setIdSource(() => deriveId(`${id}|${n++}`));
  setLocale(localeFor(replyLang, locale));
  try {
    const options = { getSettings: replica.settings, replyLang };
    const assistant = lang === 'en' ? createEnglish(engine, options) : createMultilang(engine, lang, options);
    const reporter = createReporter({ engine, assistant, code: lang, replyLang });
    reporter.setContext(context);
    const say = (key, params) => ({ message: translate(replyLang, `a.${key}`, params), actionLog: [], queries: [] });
    const steps = Array.isArray(context?.undo) ? JSON.parse(JSON.stringify(context.undo)) : [];
    let undone = null;
    let result;
    if (actions) {
      // Checked here as well, against the tasks as they are now.
      try {
        result = runActions({ engine, assistant, actions: checkActions(actions, engine.getTasks().map((x) => x.id)), replyLang });
      } catch (e) {
        if (!String(e?.message).startsWith('action:')) console.error(e);
        result = say('failed');
      }
      reporter.setContext({ ...context, pending: null, queue: [], lastTaskId: result.lastTaskId || context?.lastTaskId || null });
    } else if (reporter.isUndo(text)) {
      undone = undo(replica, steps);
      const [first] = undone.log;
      result = undone.log.length > 1 ? say('undoneMany', { n: undone.log.length }) : first ? say(['RESTORED', 'REOPENED'].includes(first.type) ? 'restored' : 'undone', { title: first.title }) : undone.ops.length ? say('okay') : say('nothingToUndo');
      result.actionLog = undone.log;
      reporter.setContext({ ...context, pending: null, queue: [], lastTaskId: undone.log.find((e) => e.type !== 'DELETED')?.taskId || null });
    } else {
      try {
        result = reporter.process(text);
      } catch (e) {
        // The engine refuses invalid changes with a message for people; anything else is a bug.
        if (e?.constructor?.name !== 'TaskError') console.error(e);
        result = say('failed');
      }
    }
    const before = new Map(replica.records().map((r) => [keyOf(r.kind, r.id), r]));
    const ops = [...(undone?.ops || []), ...replica.capture()];
    const body = {
      role: 'assistant',
      text: [result.message, result.note].filter(Boolean).join('\n\n').slice(0, 4000),
      lang: replyLang,
      createdAt: new Date(replica.stampTime()).toISOString(),
      replyTo: quiet ? null : id,
      log: fitting(result.actionLog.map((a) => ({ type: a.type.toUpperCase(), taskId: a.taskId, title: a.title, detail: a.detail || '' }))),
      queries: result.queries.map((q) => ({ filter: q.filter, label: q.label, total: q.total ?? 0, ids: (q.tasks || []).map((t) => t.id) })),
    };
    let history = undone ? steps.slice(0, -1) : ops.length ? [...steps, { reply: replyId(id), changes: reverse(ops, before) }].slice(-UNDO_STEPS) : steps;
    while (history.length && JSON.stringify(history).length > UNDO_SIZE) history = history.slice(1);
    ops.push(replica.put('message', replyId(id), { body }));
    return { ops, reply: { id: replyId(id), ...body }, context: { ...reporter.getContext(), undo: history }, unclear: Boolean(result.unclear) };
  } finally {
    engine.setIdSource(null);
    setLocale(localeBefore);
  }
}

/**
 * The reply whose changes "undo" would take back now, or null. With a `replica`: the newest
 * one that still can be taken back, which is what an Undo button next to a reply needs.
 */
export const undoableReply = (context, replica = null) => (replica ? liveUndo(context, replica) : context?.undo)?.at(-1)?.reply || null;

export const userMessage = (text, lang, createdAt) => ({ role: 'user', text, lang, createdAt, replyTo: null, log: [], queries: [] });
