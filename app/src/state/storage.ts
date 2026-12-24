import type { DataRecord, Meta, Op, Storage } from '@justtell/core';
import { kv } from './kv';

/** Web: everything in one localStorage entry. Phones use storage.native.ts. */
export function openStorage(): Storage {
  type Saved = { records: Record<string, DataRecord>; ops: Op[]; meta: Partial<Meta> };
  const read = (): Saved => { try { return JSON.parse(kv.get('data') || '') as Saved; } catch { return { records: {}, ops: [], meta: {} }; } };
  return {
    async load() { const s = read(); return { records: Object.values(s.records), ops: s.ops, meta: s.meta }; },
    async save({ records = [], addOps = [], removeOps = [], forget = [], meta = {} }) {
      const s = read();
      for (const r of records) s.records[`${r.kind}:${r.id}`] = r;
      for (const [kind, id] of forget) delete s.records[`${kind}:${id}`];
      const gone = new Set(removeOps);
      s.ops = [...s.ops.filter((o) => !gone.has(o.id)), ...addOps];
      s.meta = { ...s.meta, ...meta };
      kv.set('data', JSON.stringify(s));
    },
    async wipe() { kv.set('data', null); },
  };
}
