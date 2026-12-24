/** The server's behaviour in memory, for testing the phone's side without a network. */
import { checkOp, createReplica, keyOf, mergeOp, replyId, runMessage, ApiError } from '../src/index.js';

export function createFakeServer({ now = Date.now, page = 500 } = {}) {
  const records = new Map(); let rev = 0;
  const calls = { sync: 0, message: 0 };
  let failure = null; // 'down': never arrives; 'lost': handled, but the answer never arrives
  const store = (ops) => {
    const rejected = [];
    for (const raw of ops) {
      let op; try { op = checkOp(raw); } catch { rejected.push(raw.id); continue; }
      const k = keyOf(op.kind, op.rid);
      records.set(k, { ...mergeOp(records.get(k), op), rev: ++rev });
    }
    return rejected;
  };
  const answer = (since, rejected) => {
    const list = [...records.values()].filter((r) => r.rev > since).sort((a, b) => a.rev - b.rev);
    const part = list.slice(0, page);
    return { rev: part.length ? part[part.length - 1].rev : rev, records: part.map(({ rev: _, ...r }) => r), more: list.length > page, serverTime: now(), rejected };
  };
  const wire = async (fn) => {
    if (failure === 'down') throw new ApiError('offline');
    const result = JSON.parse(JSON.stringify(fn()));
    if (failure === 'lost') throw new ApiError('offline');
    return result;
  };
  return {
    records, calls, fail: (mode) => { failure = mode; },
    api: {
      sync: ({ since, ops }) => { calls.sync++; return wire(() => answer(since, store(ops))); },
      message: ({ id, text, context, language, locale, since, ops }) => {
        calls.message++;
        return wire(() => {
          const rejected = store(ops);
          const done = records.get(keyOf('message', replyId(id)));
          if (done) return { ...answer(since, rejected), reply: { id: replyId(id), ...done.data.body }, context };
          const replica = createReplica({ now, language });
          replica.load([...records.values()].filter((r) => r.kind !== 'message'));
          const result = runMessage({ replica, id, text, context, locale });
          store(result.ops);
          return { ...answer(since, rejected), reply: result.reply, context: result.context };
        });
      },
    },
  };
}

export function memoryStorage() {
  let records = new Map(); let ops = []; let meta = {};
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    load: async () => copy({ records: [...records.values()], ops, meta }),
    save: async (c) => {
      for (const r of c.records || []) records.set(keyOf(r.kind, r.id), copy(r));
      for (const [k, id] of c.forget || []) records.delete(keyOf(k, id));
      if (c.removeOps) ops = ops.filter((o) => !c.removeOps.includes(o.id));
      if (c.addOps) ops.push(...copy(c.addOps));
      if (c.meta) meta = { ...meta, ...copy(c.meta) };
    },
    wipe: async () => { records = new Map(); ops = []; meta = {}; },
  };
}
