/** The phone's database: the records, and the changes that still have to be sent. */
import type { DataRecord, Meta, Op, Storage } from '@justtell/core';

/** The part of a SQLite connection this needs (expo-sqlite, or Node's own in tests). */
export interface Sql {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(sql: string): Promise<T[]>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, times TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, op TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
`;

export function createSqlStorage(open: () => Promise<Sql>): Storage {
  let ready: Promise<Sql> | null = null;
  const db = () => (ready ||= open().then(async (sql) => { await sql.execAsync(SCHEMA); return sql; }));
  return {
    async load() {
      const sql = await db();
      const records = await sql.getAllAsync<{ kind: DataRecord['kind']; id: string; data: string; times: string }>('SELECT kind, id, data, times FROM records');
      const ops = await sql.getAllAsync<{ op: string }>('SELECT op FROM outbox ORDER BY seq');
      const meta = await sql.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM meta');
      return {
        records: records.map((r) => ({ kind: r.kind, id: r.id, data: JSON.parse(r.data), times: JSON.parse(r.times) })),
        ops: ops.map((o) => JSON.parse(o.op) as Op),
        meta: Object.fromEntries(meta.map((m) => [m.key, JSON.parse(m.value)])) as Partial<Meta>,
      };
    },
    async save({ records = [], addOps = [], removeOps = [], forget = [], meta = {} }) {
      const sql = await db();
      // All or nothing: a record and the change that made it are never saved separately.
      await sql.withTransactionAsync(async () => {
        for (const r of records) await sql.runAsync('INSERT INTO records (kind, id, data, times) VALUES (?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, times = excluded.times', [r.kind, r.id, JSON.stringify(r.data), JSON.stringify(r.times)]);
        for (const [kind, id] of forget) await sql.runAsync('DELETE FROM records WHERE kind = ? AND id = ?', [kind, id]);
        for (const op of addOps) await sql.runAsync('INSERT OR IGNORE INTO outbox (id, op) VALUES (?, ?)', [op.id, JSON.stringify(op)]);
        for (const id of removeOps) await sql.runAsync('DELETE FROM outbox WHERE id = ?', [id]);
        for (const [key, value] of Object.entries(meta)) await sql.runAsync('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value ?? null)]);
      });
    },
    async wipe() {
      const sql = await db();
      await sql.withTransactionAsync(async () => { for (const t of ['records', 'outbox', 'meta']) await sql.runAsync(`DELETE FROM ${t}`, []); });
    },
  };
}
