/** The phone's database code, on the SQLite that comes with Node. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createClient, type Api } from '@justtell/core';
import { createSqlStorage, type Sql } from '../src/state/sql-storage.ts';

function open(db = new DatabaseSync(':memory:')) {
  let fail = false;
  const sql: Sql = {
    execAsync: async (s) => { db.exec(s); },
    runAsync: async (s, p) => { if (fail && s.includes('outbox')) throw new Error('disk full'); return db.prepare(s).run(...p); },
    getAllAsync: async <T>(s: string) => db.prepare(s).all() as T[],
    withTransactionAsync: async (fn) => { db.exec('BEGIN'); try { await fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  return { db, storage: () => createSqlStorage(async () => sql), break: (v: boolean) => { fail = v; } };
}
const offline = { sync: async () => { throw new Error('offline'); }, message: async () => { throw new Error('offline'); } } as unknown as Api;

test('tasks, waiting changes and messages are still there after closing the app', async () => {
  const phone = open();
  const a = createClient({ storage: phone.storage(), api: offline, autoSync: false, timeZone: () => 'UTC' });
  await a.init('me'); a.setOnline(false);
  const task = a.tasks.createTask({ title: 'خریدنا "milk" \' ; DROP TABLE records', dueDate: '2030-01-01', repeat: { freq: 'day' } });
  await a.sendMessage('Call Ana tomorrow at 5pm'); await a.stop();
  const b = createClient({ storage: phone.storage(), api: offline, autoSync: false });
  await b.init('me');
  const plain = (c: typeof a) => ({ ...c.tasks.getTask(task.id), updatedAt: '' }); // that one is worked out from the changes
  assert.deepEqual(plain(b), plain(a));
  assert.equal(b.tasks.getTasks().length, 2); assert.equal(b.messages().length, 2); assert.equal(b.status().waiting, a.status().waiting);
  assert.ok(b.status().waiting >= 4);
});

test('a save that fails halfway changes nothing', async () => {
  const phone = open(); const s = phone.storage(); await s.load();
  const op = { id: 'o1', kind: 'task' as const, rid: 'r', at: 1, set: { title: 'x' } }; const record = { kind: 'task' as const, id: 'r', data: { title: 'x' }, times: { title: 1 } };
  phone.break(true); await assert.rejects(s.save({ records: [record], addOps: [op] }));
  phone.break(false); assert.deepEqual(await s.load(), { records: [], ops: [], meta: {} });
  await s.save({ records: [record], addOps: [op], meta: { since: 3 } }); await s.save({ addOps: [op] });
  assert.deepEqual(await s.load(), { records: [record], ops: [op], meta: { since: 3 } });
  await s.save({ removeOps: ['o1'], forget: [['task', 'r']] }); assert.deepEqual((await s.load()).records, []);
  await s.wipe(); assert.deepEqual(await s.load(), { records: [], ops: [], meta: {} });
});
