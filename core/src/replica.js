/**
 * One person's data in memory: their records plus a task engine built from them.
 * The phone keeps one for as long as it is open; the server builds one per request.
 *
 * The engine changes tasks freely; capture() then compares it with the records and
 * returns the changes as ops, ready to store and to send.
 */
import { createTasks, DEFAULT_STAGES, DONE_STAGE } from './tasks.js';
import { generateId } from './ids.js';
import { canonical, isDeleted, keyOf, lastChange, mergeOp, recordToTask, taskToData } from './records.js';
import { stageNames } from './i18n/index.js';

export const DEFAULT_SETTINGS = Object.freeze({ language: null, defaultReminderTime: '09:00', snoozeMinutes: 10, stageOrder: null, chatClearedAt: null, declined: [], plan: { day: null, no: 0 }, morning: true, memory: true, memoryTold: false, facts: [], taskLanguage: null });
const UNDO_WINDOW = 24 * 3_600_000;

export function createReplica({ now = Date.now, language = 'en' } = {}) {
  let records = new Map();
  let seen = { tasks: new Map(), stages: [] }; // what the engine held at the last capture
  let lastStamp = 0;

  const settings = () => ({ ...DEFAULT_SETTINGS, ...(records.get('settings:main')?.data || {}) });
  const currentLanguage = () => settings().language || language;
  const engine = createTasks({ getSettings: settings });

  /** Later than anything seen so far, so a new edit always wins over what it was based on. */
  function stamp() {
    lastStamp = Math.max(now(), lastStamp + 1);
    return lastStamp;
  }

  function buildStages() {
    const names = stageNames(currentLanguage());
    const list = [];
    const byId = new Map();
    for (const d of DEFAULT_STAGES) byId.set(d.id, { ...d, name: names[d.id] });
    for (const r of records.values()) {
      if (r.kind !== 'stage') continue;
      if (isDeleted(r)) { byId.delete(r.id); continue; }
      const base = byId.get(r.id) || { id: r.id, color: 'slate', hidden: false };
      const next = { ...base, ...r.data };
      delete next.deletedAt;
      if (next.name) byId.set(r.id, next);
    }
    for (const id of settings().stageOrder || []) if (byId.has(id)) { list.push(byId.get(id)); byId.delete(id); }
    // Stages the saved order doesn't know yet go just before Done.
    const done = byId.get(DONE_STAGE);
    byId.delete(DONE_STAGE);
    if (done) list.push(...byId.values(), done);
    else list.splice(list.findIndex((s) => s.id === DONE_STAGE), 0, ...byId.values());
    return list;
  }

  /** Rebuilds the engine from the records. */
  function rebuild() {
    const tasks = []; const deleted = [];
    const recent = now() - UNDO_WINDOW;
    for (const r of records.values()) {
      if (r.kind !== 'task' || !r.data.title) continue;
      if (!isDeleted(r)) tasks.push(recordToTask(r));
      else if (Date.parse(r.data.deletedAt) > recent) deleted.push(recordToTask(r));
    }
    engine.load({ tasks, stages: buildStages(), deleted });
    remember();
  }

  function remember() {
    const raw = engine.raw();
    seen = { tasks: new Map(raw.tasks.map((t) => [t.id, t])), stages: raw.stages.map((s) => ({ ...s })) };
  }

  const makeOp = (kind, rid, set, at) => ({ id: generateId(), kind, rid, at, set });

  /** Turns what changed in the engine since last time into ops, and applies them to the records. */
  function capture() {
    const ops = [];
    const raw = engine.raw();
    const at = stamp();
    const add = (kind, id, set) => {
      const record = records.get(keyOf(kind, id));
      // Only what is really different, so an unchanged field never overwrites someone else's edit.
      const changed = Object.fromEntries(Object.entries(set).filter(([g, v]) => !record || canonical(record.data[g]) !== canonical(v)));
      if (Object.keys(changed).length) ops.push(makeOp(kind, id, changed, at));
    };
    const alive = new Set();
    for (const t of raw.tasks) {
      alive.add(t.id);
      if (seen.tasks.get(t.id) === t) continue;
      const record = records.get(keyOf('task', t.id));
      add('task', t.id, { ...taskToData(t), ...(record?.data.deletedAt ? { deletedAt: null } : {}) });
    }
    for (const id of seen.tasks.keys()) if (!alive.has(id)) add('task', id, { deletedAt: new Date(at).toISOString() });

    const before = new Map(seen.stages.map((s) => [s.id, s]));
    const order = (list) => list.map((s) => s.id).join();
    for (const s of raw.stages) {
      const was = before.get(s.id);
      const set = {};
      for (const f of ['name', 'color', 'hidden']) if (!was || was[f] !== s[f]) set[f] = s[f];
      if (Object.keys(set).length) add('stage', s.id, set);
    }
    for (const id of before.keys()) if (!raw.stages.some((s) => s.id === id)) add('stage', id, { deletedAt: new Date(at).toISOString() });
    if (order(raw.stages) !== order(seen.stages)) add('settings', 'main', { stageOrder: raw.stages.map((s) => s.id) });

    applyOps(ops);
    remember();
    return ops;
  }

  function applyOps(ops) {
    for (const op of ops) {
      const k = keyOf(op.kind, op.rid);
      records.set(k, mergeOp(records.get(k), op));
      lastStamp = Math.max(lastStamp, op.at);
    }
  }

  /** Changes a record directly (settings, messages). Returns the op. */
  function put(kind, rid, set) {
    const op = makeOp(kind, rid, set, stamp());
    applyOps([op]);
    // What is remembered about the person changes nothing in the tasks: the engine is left as it is, with whatever a message has done to it so far.
    const aboutThePerson = kind === 'settings' && Object.keys(set).every((k) => ['memory', 'memoryTold', 'facts'].includes(k));
    if ((kind === 'settings' && !aboutThePerson) || kind === 'stage') rebuild();
    return op;
  }

  function load(list) {
    records = new Map(list.map((r) => [keyOf(r.kind, r.id), r]));
    lastStamp = Math.max(0, ...list.map(lastChange));
    rebuild();
  }

  /**
   * Takes records from the server. Ones with changes still waiting to be sent get those
   * changes put back on top.
   */
  function receive(list, waiting = []) {
    const byRecord = new Map();
    for (const op of waiting) { const k = keyOf(op.kind, op.rid); byRecord.set(k, [...(byRecord.get(k) || []), op]); }
    for (const r of list) {
      const k = keyOf(r.kind, r.id);
      let next = { kind: r.kind, id: r.id, data: r.data, times: r.times };
      for (const op of byRecord.get(k) || []) next = mergeOp(next, op);
      records.set(k, next);
      lastStamp = Math.max(lastStamp, lastChange(next));
    }
    if (list.length) rebuild();
  }

  function forget(kind, id) { records.delete(keyOf(kind, id)); }

  const messages = () => {
    const cleared = settings().chatClearedAt || '';
    return [...records.values()]
      .filter((r) => r.kind === 'message' && !isDeleted(r) && r.data.body && r.data.body.createdAt > cleared)
      .map((r) => ({ id: r.id, ...r.data.body }))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.replyTo ? 1 : -1));
  };

  rebuild();
  return {
    engine, settings, messages, stampTime: stamp, capture, put, load, receive, forget, rebuild, currentLanguage,
    record: (kind, id) => records.get(keyOf(kind, id)) || null,
    records: () => [...records.values()],
  };
}
