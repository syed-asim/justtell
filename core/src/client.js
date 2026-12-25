/**
 * The phone's side of sync. Every change is applied and saved on the device first, then
 * queued for the server, so the app works the same with or without a connection.
 *
 * `storage` (all async): load() → { records, ops, meta }; save({ records, addOps, removeOps,
 * forget, meta }); wipe().
 */
import { createReplica } from './replica.js';
import { generateId } from './ids.js';
import { keyOf } from './records.js';
import { MAX_MESSAGE, cleanSay, foundSay, liveUndo, makeOffer, openOffer, runMessage, undoableReply, userMessage } from './message.js';
import { morningMessage, notices, planDue } from './notice.js';
import { checkActions, foundByRules, offerActions } from './actions.js';
import { toDateKey } from './dates.js';
import { translate } from './i18n/index.js';

const BATCH = 200;
/** How much of a shared text is read: a long email, not a book. */
export const MAX_READ = 6000;
const RETRY = [5_000, 15_000, 60_000, 300_000];

export function createClient({
  storage, api, language = 'en', now = Date.now,
  timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone, locale = () => null, autoSync = true,
}) {
  let offset = 0; // the server's clock minus this phone's
  const clock = () => now() + offset;
  const replica = createReplica({ now: clock, language });
  const { engine } = replica;
  let outbox = [];
  let meta = { userId: null, since: 0, context: null };
  let status = { online: null, syncing: false, waiting: 0, lastSync: null, signedOut: false };
  let queue = Promise.resolve(); // one request at a time
  let writes = Promise.resolve(); // saves happen in order
  let timer = null; let retries = 0; let stopped = false; let quiet = false; let version = 0;
  const listeners = new Set();

  const changed = () => { version++; listeners.forEach((fn) => fn()); };
  const setStatus = (next) => { status = { ...status, ...next, waiting: outbox.length }; changed(); };

  function save(change) {
    writes = writes.then(() => storage.save(change)).catch((e) => console.error('Saving on this device failed', e));
    return writes;
  }

  /** Saves changes on the device and queues them for the server. */
  function commit(ops, extraMeta = {}) {
    if (!ops.length && !Object.keys(extraMeta).length) return;
    outbox.push(...ops);
    meta = { ...meta, ...extraMeta };
    const keys = new Set(ops.map((op) => keyOf(op.kind, op.rid)));
    save({ records: replica.records().filter((r) => keys.has(keyOf(r.kind, r.id))), addOps: ops, meta: extraMeta });
    setStatus({});
    schedule(400);
  }

  engine.onTasksChange(() => { if (!quiet) commit(replica.capture()); });

  /** Runs something that must not queue changes by itself. */
  function silently(fn) { quiet = true; try { return fn(); } finally { quiet = false; } }

  function schedule(ms) {
    if (!autoSync || stopped || status.signedOut) return;
    clearTimeout(timer);
    timer = setTimeout(() => { sync(); }, ms);
  }

  const inQueue = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

  /** Takes a server answer: new records, and the changes it has now stored. */
  function accept(answer, sent, extraMeta = {}) {
    const measured = Number.isFinite(answer.serverTime) ? answer.serverTime - now() : 0;
    offset = Math.abs(measured) > 2_000 ? measured : 0;
    const done = new Set(sent.map((op) => op.id));
    outbox = outbox.filter((op) => !done.has(op.id));
    const known = new Set(answer.records.map((r) => keyOf(r.kind, r.id)));
    // Something the server refused and has never stored: drop it here as well.
    const refused = new Set(answer.rejected || []);
    const lost = sent.filter((op) => refused.has(op.id) && !known.has(keyOf(op.kind, op.rid)) && !outbox.some((o) => o.rid === op.rid));
    lost.forEach((op) => replica.forget(op.kind, op.rid));
    silently(() => { replica.receive(answer.records, outbox); if (lost.length) replica.rebuild(); });
    meta = { ...meta, since: answer.rev, ...extraMeta };
    const lists = answer.records.map((r) => replica.record(r.kind, r.id)).filter(Boolean);
    save({ records: lists, forget: lost.map((op) => [op.kind, op.rid]), removeOps: [...done], meta: { since: answer.rev, ...extraMeta } });
  }

  function failed(e) {
    if (e.status === 401) { setStatus({ syncing: false, signedOut: true }); return; }
    setStatus({ syncing: false, online: e.offline ? false : status.online });
    schedule(RETRY[Math.min(retries++, RETRY.length - 1)]);
  }

  async function syncNow() {
    if (stopped || status.signedOut) return false;
    clearTimeout(timer);
    setStatus({ syncing: true });
    try {
      let more = true;
      while (more && !stopped) {
        const sent = outbox.slice(0, BATCH);
        const answer = await api.sync({ since: meta.since, ops: sent });
        if (stopped) return false;
        accept(answer, sent);
        more = answer.more || outbox.length > 0;
      }
      retries = 0;
      setStatus({ syncing: false, online: true, lastSync: clock() });
      return true;
    } catch (e) {
      failed(e);
      return false;
    }
  }
  const sync = () => inQueue(syncNow);

  /**
   * Sends a message: answered by the server, or on this phone when it can't be reached.
   * `about`: the task whose reminder the message answers, so that "tomorrow at 5" moves that task.
   */
  async function sendMessage(raw, { about = null } = {}) {
    const text = String(raw).trim().slice(0, MAX_MESSAGE);
    if (!text) return null;
    const id = generateId();
    commit([replica.put('message', id, { body: userMessage(text, replica.currentLanguage(), new Date(replica.stampTime()).toISOString()) })]);
    clearTimeout(timer);
    return inQueue(async () => {
      const deviceLocale = locale();
      if (status.online !== false && !status.signedOut) {
        try {
          while (outbox.length > BATCH) { const first = outbox.slice(0, BATCH); accept(await api.sync({ since: meta.since, ops: first }), first); }
          const sent = [...outbox];
          const answer = await api.message({ id, text, timeZone: timeZone(), locale: deviceLocale, language: replica.currentLanguage(), context: meta.context, since: meta.since, ops: sent, ...(about ? { about } : {}) });
          accept(answer, sent, { context: answer.context });
          retries = 0;
          setStatus({ online: true, lastSync: clock() });
          if (answer.more) schedule(0);
          return answer.reply;
        } catch (e) {
          failed(e);
          if (!e.offline && e.status !== 401 && e.status !== 429) throw e;
        }
      }
      // The server may have handled it before the connection dropped. The ids match, so nothing doubles up.
      const result = silently(() => runMessage({ replica, id, text, context: meta.context, locale: deviceLocale, about }));
      commit(result.ops, { context: result.context });
      return result.reply;
    });
  }

  /**
   * Carries out a suggestion the person accepted (a list from actions.js). Done on the phone,
   * so it works without a connection; it shows up in "What I did" and can be undone like a message.
   */
  function act(actions) {
    // A suggestion about a task that is gone by now does nothing at all.
    try { checkActions(actions, engine.getTasks().map((t) => t.id)); } catch { return null; }
    const result = silently(() => runMessage({ replica, id: generateId(), actions, quiet: true, context: meta.context, locale: locale() }));
    commit(result.ops, { context: result.context });
    return result.reply;
  }

  const today = () => toDateKey(new Date(clock()));
  const setPlan = (change) => silently(() => commit([replica.put('settings', 'main', { plan: { ...replica.settings().plan, ...change } })]));

  /**
   * Yes or "Not now" to the open proposal. Yes carries out its lines (all but `skip`) on the
   * phone, like `act`. "Not now" only drops it: nothing was changed, so there is nothing to say.
   */
  function answerOffer(yes, skip = []) {
    const offer = openOffer(meta.context, new Date(clock()));
    if (!offer) return null;
    // Turning down a plan that came by itself counts towards not suggesting one any more; one that was asked for doesn't.
    if (offer.kind === 'plan' && (yes || offer.unasked)) setPlan({ no: yes ? 0 : (replica.settings().plan?.no || 0) + 1 });
    if (!yes) { commit([], { context: { ...meta.context, offer: null } }); return null; }
    const result = silently(() => runMessage({ replica, id: generateId(), answer: { yes: true, skip }, quiet: true, context: meta.context, locale: locale() }));
    commit(result.ops, { context: result.context });
    return result.reply;
  }

  /**
   * Asks the server's model for a plan for today and keeps it as the open proposal. Nothing
   * is changed. Null when there is no connection, no model, or nothing worth planning.
   */
  function plan() {
    if (status.online === false || status.signedOut || !api.plan) return Promise.resolve(null);
    return inQueue(async () => {
      try {
        // The server plans from what it has stored: send what is still waiting first.
        if (outbox.length && !(await syncNow())) return null;
        const answer = await api.plan({ timeZone: timeZone(), locale: locale(), language: replica.currentLanguage() });
        setPlan({ day: today() });
        const actions = answer?.offer ? offerActions('plan', answer.offer.actions, engine.getTasks(), new Date(clock())) : [];
        if (!actions.length || openOffer(meta.context, new Date(clock()))) return null;
        const offer = makeOffer({ id: generateId(), kind: 'plan', say: cleanSay(answer.offer.say) || translate(replica.currentLanguage(), 'a.planSay'), actions, day: today(), unasked: true });
        commit([], { context: { ...meta.context, offer } });
        return offer;
      } catch (e) {
        if (e.status === 401) setStatus({ signedOut: true });
        return null;
      }
    });
  }

  /**
   * Reads a text somebody shared ({ text }), or a photo of one ({ image, type }: base64 and its
   * kind), for things to do. What is found becomes the open proposal: nothing is added before
   * a yes. The server's model does the reading; without one (or without a connection) a text
   * is offered as a single task named after its first line, and a photo can't be read.
   *
   * @returns {Promise<{ offer: object | null, why: 'found' | 'nothing' | 'unavailable' }>}
   */
  function read(input) {
    const text = typeof input?.text === 'string' ? input.text.trim().slice(0, MAX_READ) : '';
    const image = typeof input?.image === 'string' && input.image ? { image: input.image, type: String(input.type || 'image/jpeg') } : null;
    if (!text && !image) return Promise.resolve({ offer: null, why: 'nothing' });
    const lang = () => replica.currentLanguage();
    const keep = (actions, say) => {
      const offer = makeOffer({ id: generateId(), kind: 'found', say, actions, day: today() });
      commit([], { context: { ...meta.context, offer } });
      return { offer, why: 'found' };
    };
    const byRules = () => {
      if (image) return { offer: null, why: 'unavailable' };
      const actions = foundByRules(text);
      return actions ? keep(actions, translate(lang(), 'a.foundPlain')) : { offer: null, why: 'nothing' };
    };
    // Only a link: there is nothing to read in it (pages are not fetched), so it is offered as it is.
    const link = !image && /^https?:\/\/\S+$/i.test(text);
    if (link || status.online === false || status.signedOut || !api.read) return Promise.resolve(byRules());
    return inQueue(async () => {
      try {
        const answer = await api.read({ ...(image || { text }), timeZone: timeZone(), locale: locale(), language: lang() });
        // No model there, or it gave no usable answer: the rules do what they can.
        if (!answer?.read) return byRules();
        const actions = answer.offer ? offerActions('found', answer.offer.actions, engine.getTasks(), new Date(clock())) : [];
        return actions.length ? keep(actions, foundSay(actions, lang())) : { offer: null, why: 'nothing' };
      } catch (e) {
        if (e.status === 401) setStatus({ signedOut: true });
        return byRules();
      }
    });
  }

  async function init(userId) {
    const saved = await storage.load();
    if (saved.meta.userId && saved.meta.userId !== userId) { await storage.wipe(); saved.records = []; saved.ops = []; saved.meta = {}; }
    meta = { userId, since: saved.meta.since || 0, context: saved.meta.context || null };
    outbox = saved.ops;
    silently(() => replica.load(saved.records));
    await save({ meta });
    setStatus({});
  }

  return {
    init, sync, sendMessage, tasks: engine,
    settings: () => replica.settings(),
    setSetting: (key, value) => { silently(() => commit([replica.put('settings', 'main', { [key]: value })])); },
    messages: () => replica.messages(),
    act,
    /** What to offer now, from the person's own tasks: see notice.js. */
    notices: (at = new Date(clock())) => notices(engine.getTasks(), replica.settings(), at),
    /** "Not now": that suggestion is never made again. */
    decline: (key) => { const list = replica.settings().declined || []; if (!list.includes(key)) silently(() => commit([replica.put('settings', 'main', { declined: [...list, String(key).slice(0, 120)].slice(-200) })])); },
    /** The proposal waiting for a yes, if any: see message.js. */
    offer: () => openOffer(meta.context, new Date(clock())),
    answerOffer,
    plan,
    read,
    /** The next morning message to keep ready as a notification, or null: see notice.js. */
    morning: (at = new Date(clock())) => morningMessage(engine.getTasks(), replica.settings(), at),
    /** Whether this is a moment to ask for a plan without being asked: see notice.js. */
    planDue: (at = new Date(clock())) => !openOffer(meta.context, at) && planDue(engine.getTasks(), replica.settings(), at),
    undoable: () => undoableReply(meta.context, replica),
    /** The Undo button: takes back what `undoable()` names, passing over steps that were changed again by hand since. */
    undo: () => {
      const steps = liveUndo(meta.context, replica);
      if (steps.length !== (meta.context?.undo?.length || 0)) commit([], { context: { ...meta.context, undo: steps } });
      return sendMessage(translate(replica.currentLanguage(), 'undo'));
    },
    clearChat: () => {
      const last = replica.messages().at(-1)?.createdAt || '';
      const time = new Date(replica.stampTime()).toISOString();
      commit([replica.put('settings', 'main', { chatClearedAt: last > time ? last : time })], { context: null });
    },
    status: () => status,
    version: () => version,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    /** Call when the phone says a connection is back (or gone). */
    setOnline: (online) => { if (online) { retries = 0; sync(); } else setStatus({ online: false }); },
    /** After signing in again on the same account. */
    signedIn: () => { setStatus({ signedOut: false }); return sync(); },
    flush: () => writes,
    stop: async () => { stopped = true; clearTimeout(timer); await writes; },
    wipe: async () => { stopped = true; clearTimeout(timer); await writes; await storage.wipe(); },
  };
}
