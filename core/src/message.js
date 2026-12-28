/**
 * Turns one message into changes and a reply. The server runs this when there is a
 * connection; the phone runs exactly the same code when there isn't.
 *
 * It is synchronous on purpose: the language (and, on the server, the time zone) is set
 * for the length of the call, so requests can't affect each other.
 */
import { getLocale, setLocale, todayKey } from './dates.js';
import { deriveId, generateId } from './ids.js';
import { createEnglish } from './english.js';
import { createMultilang } from './multilang.js';
import { detectLanguage } from './detect.js';
import { plural, translate } from './i18n/index.js';
import { createReporter } from './report.js';
import { checkOp, isDeleted, keyOf } from './records.js';
import { MAX_ACTIONS, MAX_OFFER, checkActions, expandAll, offerActions, runActions, sickActions } from './actions.js';
import { factsOf } from './memory.js';
import { dayIntent } from './sense.js';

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
export const MAX_CONTEXT = 100_000; // the phone keeps it and sends it along with each message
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

/* ---------- Proposals ---------- */

/**
 * What the assistant suggests itself (a plan for the day, clearing a sick day) changes
 * nothing until the person says yes. Until then it waits in the context, on the phone:
 *   { id, kind: 'plan' | 'sick' | 'changes' | 'found', say, actions, day, asked, unasked? }
 * `actions` is a list from actions.js; `asked`: a typed "yes" or "no" answers it (its
 * buttons always do); `unasked`: it came by itself, not as the answer to a message. It
 * lasts for the day it was made on. 'found': tasks read out of a text or a photo; a line
 * marked `unsure` is a question of its own, and a typed "yes" leaves it out.
 */
const OFFER_KINDS = ['plan', 'sick', 'changes', 'found'];
const OFFER_SIZE = 16_000;

const plainLine = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most).trim() : '');
/** One line of plain text: what a model may write as the sentence of a proposal. */
export const cleanSay = (v) => plainLine(v, 200);
/** A model's own reply to a message: a sentence or two of plain text, on one line. */
export const cleanReply = (v) => plainLine(v, 280);

export function makeOffer({ id, kind, say, actions, day = todayKey(), unasked = false }) {
  let list = actions.slice(0, MAX_OFFER);
  while (list.length > 1 && JSON.stringify(list).length > OFFER_SIZE) list = list.slice(0, -1);
  return { id, kind, say, actions: list, day, asked: true, ...(unasked ? { unasked: true } : {}) };
}

/** The sentence above tasks found in a text or a photo: how many, and whether something in it is a question. */
export function foundSay(actions, lang) {
  const sure = actions.filter((a) => !a.unsure).length; const asked = actions.length - sure;
  return [sure ? plural(lang, 'a.foundSay', sure) : '', asked ? plural(lang, sure ? 'a.foundAsk' : 'a.foundOnlyAsk', asked) : ''].filter(Boolean).join(' ');
}

/** The proposal that is still waiting for an answer today, or null. */
export function openOffer(context, now = new Date()) {
  const o = context?.offer;
  return o && OFFER_KINDS.includes(o.kind) && Array.isArray(o.actions) && o.actions.length && o.day === todayKey(now) ? o : null;
}

/** As many entries as a message can hold. */
function fitting(log) {
  let size = 0;
  return log.filter((e) => (size += e.taskId.length + 70 + 4 * (e.title.length + e.detail.length)) <= LOG_SIZE);
}

/**
 * `actions`: a list from actions.js to carry out in place of reading the text (chosen by a
 * hosted model, or by a suggestion the person accepted). `quiet`: nobody typed anything, so
 * the reply doesn't answer a message. `inWords`: the reply a model wrote along with its
 * actions. It is the reply when every action did what it says; otherwise the app's own
 * lines say what was done.
 * `propose`: { kind, say, actions } from a hosted model, to offer instead of doing it.
 * `answer`: { yes, skip } to the open proposal, from its buttons; `skip` lists the lines to leave out.
 * `about`: the task whose reminder the person is answering (from its notification). "Tomorrow at 5"
 * moves that task, and "it" means that task.
 *
 * @returns {{ ops: object[], reply: object, context: object, unclear: boolean, intent: 'sick' | 'plan' | null, loose: boolean, own: boolean }}
 * `unclear`: nothing in the message was understood. `intent`: the message was about the whole day (see sense.js).
 * `own`: the message was the app's own business, which nobody else can answer for it: "undo", a yes or
 * no to a proposal, or an answer to a question the rules had asked themselves.
 * `loose`: an answer to a reminder was kept as a new task without a day, for want of a better reading. A server
 * with a model asks it what was meant instead.
 */
export function runMessage({ replica, id, text = '', context = null, locale = null, actions = null, inWords = null, quiet = false, propose = null, answer = null, about = null }) {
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
    // Answering a reminder: that task is the one just talked about (so "4pm" or "tomorrow" alone
    // is a new time for it: see `correction` in report.js), and no older question is still open.
    const subject = typeof about === 'string' ? engine.getTask(about) : null;
    if (subject) context = { ...context, pending: null, queue: [], lastTaskId: subject.id, at: Date.now() };
    reporter.setContext(context);
    const say = (key, params) => ({ message: translate(replyLang, `a.${key}`, params), actionLog: [], queries: [] });
    const steps = Array.isArray(context?.undo) ? JSON.parse(JSON.stringify(context.undo)) : [];
    let undone = null;
    let result;
    let intent = null;
    // What the assistant keeps about the person is in the settings. A change to it is one of this message's
    // changes: sent to the server with the rest, and taken back by "undo" like the rest.
    const settingsBefore = replica.record('settings', 'main') || { kind: 'settings', id: 'main', data: {}, times: {} };
    const memoryOps = [];
    const memory = {
      on: replica.settings().memory !== false,
      facts: () => factsOf(replica.settings()),
      save(list) {
        const first = list.length > 0 && !replica.settings().memoryTold;
        memoryOps.push(replica.put('settings', 'main', { facts: list, ...(first ? { memoryTold: true } : {}) }));
        return first;
      },
    };
    const factIds = () => memory.facts().map((f) => f.id);
    // A question the rules asked last time ("Do you mean…?") is waiting for its answer.
    let own = Boolean(context?.pending) && !actions && !propose;
    const offer = openOffer(context);
    // A message about something else leaves the proposal to its buttons.
    let nextOffer = offer ? { ...offer, asked: false } : null;
    const quietly = () => reporter.setContext({ ...context, pending: null, queue: [] });
    const suggest = (kind, sentence, list) => {
      nextOffer = makeOffer({ id: replyId(id), kind, say: sentence, actions: list });
      quietly();
      return { message: sentence, actionLog: [], queries: [] };
    };
    /** Yes: what is left of the proposal is carried out, as one step that can be undone. */
    const settle = (yes, skip = []) => {
      nextOffer = null;
      quietly();
      if (!yes) return say('offerLeft');
      const all = new Map(engine.getTasks().map((x) => [x.id, x]));
      const live = offer.actions.filter((a, i) => !skip.includes(i) && (!a.id || (offer.kind === 'changes' ? all.has(a.id) : all.get(a.id)?.status === 'pending')));
      if (!live.length) return say('offerGone');
      try {
        const done = runActions({ engine, assistant, actions: checkActions(live, [...all.keys()], MAX_OFFER, factIds()), replyLang, memory, summary: { plan: 'planned', sick: 'cleared', found: 'found' }[offer.kind] || null });
        reporter.setContext({ ...context, pending: null, queue: [], lastTaskId: done.lastTaskId || context?.lastTaskId || null });
        return done;
      } catch (e) {
        if (!String(e?.message).startsWith('action:')) console.error(e);
        return say('failed');
      }
    };
    const typed = text.trim();
    const offered = !answer && !actions && propose && OFFER_KINDS.includes(propose.kind) ? offerActions(propose.kind, propose.actions, engine.getTasks()) : [];
    if (answer) { own = true; result = offer ? settle(Boolean(answer.yes), Array.isArray(answer.skip) ? answer.skip : []) : say('offerGone'); }
    // A typed "yes" is a yes to what was read for certain: a line that is itself a question stays out.
    else if (!actions && offer?.asked && (assistant.says.yes(typed) || assistant.says.no(typed))) { own = true; result = settle(assistant.says.yes(typed), offer.actions.flatMap((a, i) => (a.unsure ? [i] : []))); }
    else if (offered.length) {
      const n = new Set(offered.map((a) => a.id).filter(Boolean)).size;
      const fallback = propose.kind === 'plan' ? say('planSay') : propose.kind === 'sick' ? say('sickSay') : propose.kind === 'found' ? { message: foundSay(offered, replyLang) } : say(offered.some((a) => a.do === 'delete') ? 'deleteMany' : 'confirmMany', { n });
      // Only a plan and a sick day are introduced in a model's own words.
      result = suggest(propose.kind, (['plan', 'sick'].includes(propose.kind) ? cleanSay(propose.say) : '') || fallback.message, offered);
    } else if (actions) {
      // Checked here as well, against the tasks as they are now.
      try {
        // A group ("everything for today") is picked from the whole list here as well.
        result = runActions({ engine, assistant, actions: checkActions(expandAll(actions, engine.getTasks()), engine.getTasks().map((x) => x.id), MAX_ACTIONS, factIds()), replyLang, memory });
        const own = cleanReply(inWords);
        if (own && result.asAsked) result = { ...result, message: own };
        // A day or time the person seemed to mean, but did not say for certain: offered with a yes, not set.
        if (result.suggested?.length) {
          const question = own && result.asAsked ? '' : translate(replyLang, 'a.suggestSay');
          if (question) result = { ...result, message: [result.message, question].join(' ') };
          nextOffer = makeOffer({ id: replyId(id), kind: 'changes', say: cleanSay(question || own), actions: result.suggested });
        }
      } catch (e) {
        if (!String(e?.message).startsWith('action:')) console.error(e);
        result = say('failed');
      }
      reporter.setContext({ ...context, pending: null, queue: [], lastTaskId: result.lastTaskId || context?.lastTaskId || null });
    } else if (reporter.isUndo(text)) {
      own = true;
      undone = undo(replica, steps);
      const [first] = undone.log;
      result = undone.log.length > 1 ? say('undoneMany', { n: undone.log.length }) : first ? say(['RESTORED', 'REOPENED'].includes(first.type) ? 'restored' : 'undone', { title: first.title }) : undone.ops.length ? say('okay') : say('nothingToUndo');
      result.actionLog = undone.log;
      reporter.setContext({ ...context, pending: null, queue: [], lastTaskId: undone.log.find((e) => e.type !== 'DELETED')?.taskId || null });
    } else if ((intent = dayIntent(text)) === 'sick') {
      const list = sickActions(engine.getTasks());
      result = list.length ? suggest('sick', say('sickSay').message, list) : say('sickNone');
      if (!list.length) quietly();
    } else if (intent === 'plan' && !assistant.probe(text).query) {
      // Without a model there is no plan to offer: the day as it is, in order. ("What do I do first?" has its own answer in the rules.)
      const found = engine.queryTasks('today', { limit: 20 }, new Date());
      result = { message: translate(replyLang, found.total ? 'a.summary' : 'a.nothingPlanned'), actionLog: [], queries: found.total ? [{ filter: 'today', label: translate(replyLang, 'filter.today'), tasks: found.tasks, total: found.total }] : [] };
      quietly();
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
    // The settings as they were before anything was remembered or forgotten, so that it can be taken back.
    if (memoryOps.length) before.set(keyOf('settings', 'main'), settingsBefore);
    const ops = [...(undone?.ops || []), ...memoryOps, ...replica.capture()];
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
    // An answer to a reminder that the rules could only keep as a new task without a day ("they
    // never picked up"): most likely it says something about the reminded task instead.
    const made = subject && !actions && body.log.length === 1 && body.log[0].type === 'ADDED' ? engine.getTask(body.log[0].taskId) : null;
    const loose = Boolean(made && !made.dueDate && !made.repeat);
    return { ops, reply: { id: replyId(id), ...body }, context: { ...reporter.getContext(), undo: history, ...(nextOffer ? { offer: nextOffer } : {}) }, unclear: Boolean(result.unclear), intent, loose, own };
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
