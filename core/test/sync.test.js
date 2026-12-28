import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, createReplica, canonical, checkOp, mergeOp, keyOf, generateId } from '../src/index.js';
import { createFakeServer, memoryStorage } from './fake-server.js';

async function phone(server, { storage = memoryStorage(), user = 'u1', ...options } = {}) {
  const c = createClient({ storage, api: server.api, autoSync: false, timeZone: () => 'UTC', ...options });
  await c.init(user);
  return Object.assign(c, { storage });
}
const titles = (c) => c.tasks.getTasks().map((t) => t.title).sort();
const same = (a, b) => assert.equal(canonical(a.tasks.getTasks().sort((x, y) => (x.id < y.id ? -1 : 1))), canonical(b.tasks.getTasks().sort((x, y) => (x.id < y.id ? -1 : 1))));

test('merging gives the same result in any order, and applying twice changes nothing', () => {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  for (let round = 0; round < 300; round++) {
    const ops = Array.from({ length: 12 }, () => ({ id: generateId(), kind: 'task', rid: 'a', at: 1 + Math.floor(Math.random() * 6), set: pick([{ title: pick(['x', 'y', 'z']) }, { priority: pick(['low', 'high']) }, { due: { dueDate: pick([null, '2026-01-01']), dueTime: null, repeat: null } }, { deletedAt: pick([null, '2026-01-01T00:00:00.000Z']) }]) }));
    const run = (list) => canonical(list.reduce((r, op) => mergeOp(r, op), null));
    const shuffled = [...ops].sort(() => Math.random() - 0.5);
    assert.equal(run(ops), run(shuffled));
    assert.equal(run(ops), run([...ops, ...shuffled]));
  }
});

test('two phones edit different parts of the same task offline: both edits are kept', async () => {
  const server = createFakeServer();
  const [a, b] = [await phone(server), await phone(server)];
  const { id } = a.tasks.createTask({ title: 'Report', dueDate: '2030-01-10' });
  await a.sync(); await b.sync();
  assert.deepEqual(titles(b), ['Report']);
  a.tasks.updateTask(id, { title: 'Final report' });
  b.tasks.updateTask(id, { priority: 'high', dueDate: '2030-02-01' });
  await a.sync(); await b.sync(); await a.sync();
  same(a, b);
  const t = a.tasks.getTask(id);
  assert.deepEqual([t.title, t.priority, t.dueDate], ['Final report', 'high', '2030-02-01']);
});

test('the later edit of the same field wins, whichever phone syncs first', async () => {
  const server = createFakeServer(); let clock = 1_900_000_000_000;
  const now = () => clock;
  const [a, b] = [await phone(server, { now }), await phone(server, { now })];
  const { id } = a.tasks.createTask({ title: 'One' }); await a.sync(); await b.sync();
  clock += 1000; a.tasks.updateTask(id, { title: 'Earlier' });
  clock += 1000; b.tasks.updateTask(id, { title: 'Later' });
  await b.sync(); await a.sync(); await b.sync();
  assert.equal(a.tasks.getTask(id).title, 'Later'); same(a, b);
});

test('deleting, undoing and custom stages sync', async () => {
  const server = createFakeServer();
  const [a, b] = [await phone(server), await phone(server)];
  const x = a.tasks.createTask({ title: 'X' }); a.tasks.createTask({ title: 'Y' });
  const st = a.tasks.addStage('Waiting', 'amber'); a.tasks.setTaskStage(x.id, st.id);
  await a.sync(); await b.sync();
  assert.equal(b.tasks.getTask(x.id).stage, st.id);
  assert.deepEqual(b.tasks.getStages().map((s) => s.name), a.tasks.getStages().map((s) => s.name));
  b.tasks.deleteTask(x.id); await b.sync(); await a.sync();
  assert.deepEqual(titles(a), ['Y']);
  assert.ok(a.tasks.canRestore(x.id), 'undo works for something another phone deleted');
  a.tasks.restoreTasks([x.id]); await a.sync(); await b.sync();
  assert.deepEqual(titles(b), ['X', 'Y']); same(a, b);
  a.tasks.moveStage(st.id, -1); a.tasks.deleteStage(st.id); await a.sync(); await b.sync();
  assert.deepEqual(b.tasks.getStages().map((s) => s.id), ['todo', 'in_progress', 'done']);
  same(a, b);
});

test('changes made offline survive closing the app and are sent later', async () => {
  const server = createFakeServer(); const storage = memoryStorage();
  let a = await phone(server, { storage });
  server.fail('down');
  await a.sync();
  assert.equal(a.status().online, false);
  a.tasks.createTask({ title: 'Offline one' }); a.setSetting('snoozeMinutes', 15);
  const reply = await a.sendMessage('Call Ana tomorrow at 5pm');
  assert.equal(reply.log[0].type, 'ADDED');
  assert.equal(a.status().waiting > 0, true);
  await a.stop();
  a = await phone(server, { storage });
  assert.deepEqual(titles(a), ['Call Ana', 'Offline one']);
  assert.equal(a.messages().length, 2);
  server.fail(null);
  assert.equal(await a.sync(), true);
  assert.equal(a.status().waiting, 0);
  const b = await phone(server); await b.sync();
  assert.deepEqual(titles(b), ['Call Ana', 'Offline one']);
  assert.equal(b.settings().snoozeMinutes, 15);
  assert.deepEqual(b.messages().map((m) => m.text), a.messages().map((m) => m.text));
});

test('an answer that never arrives does not create anything twice', async () => {
  const server = createFakeServer(); const a = await phone(server); await a.sync();
  server.fail('lost');
  await a.sendMessage('Buy milk tomorrow, call Sam on friday');
  a.setOnline(true); await a.sync();
  server.fail(null); await a.sync();
  const b = await phone(server); await b.sync();
  assert.deepEqual(titles(a), ['Buy milk', 'Call Sam']); same(a, b);
  assert.equal(b.messages().length, 2);
});

test('completing a repeating task on two phones offline moves it once', async () => {
  const server = createFakeServer(); const [a, b] = [await phone(server), await phone(server)];
  const { id } = a.tasks.createTask({ title: 'Water plants', dueDate: '2030-01-01', repeat: { freq: 'day' } }); await a.sync(); await b.sync();
  a.tasks.completeTask(id); b.tasks.completeTask(id);
  await a.sync(); await b.sync(); await a.sync(); same(a, b);
  assert.equal(a.tasks.getTasks().length, 2);
  assert.equal(a.tasks.getTask(id).dueDate, '2030-01-02');
});

test('messages keep their context between server and phone', async () => {
  const server = createFakeServer(); const a = await phone(server); await a.sync();
  await a.sendMessage('Dentist on friday');
  assert.equal(server.calls.message, 1);
  server.fail('down'); await a.sync();
  const r = await a.sendMessage('delete it');
  assert.equal(r.log[0].type, 'DELETED');
  server.fail(null); a.setOnline(true); await a.sync();
  const undo = await a.sendMessage('undo');
  assert.equal(undo.log[0].type, 'RESTORED', undo.text);
  assert.deepEqual(titles(a), ['Dentist']);
  a.clearChat(); assert.equal(a.messages().length, 0); await a.sync();
  const b = await phone(server); await b.sync(); assert.equal(b.messages().length, 0);
});

test('a phone with a wrong clock does not win every conflict', async () => {
  const server = createFakeServer();
  const a = await phone(server, { now: () => Date.now() + 86_400_000 }); const b = await phone(server);
  await a.sync();
  const { id } = a.tasks.createTask({ title: 'One' }); await a.sync(); await b.sync();
  await new Promise((r) => setTimeout(r, 5));
  b.tasks.updateTask(id, { title: 'Two' }); await b.sync(); await a.sync();
  assert.equal(a.tasks.getTask(id).title, 'Two');
});

test('long histories arrive in pages, and big queues leave in batches', async () => {
  const server = createFakeServer({ page: 40 }); const a = await phone(server);
  for (let i = 0; i < 450; i++) a.tasks.createTask({ title: `T${i}` });
  await a.sync(); assert.equal(a.status().waiting, 0);
  const b = await phone(server); await b.sync();
  assert.equal(b.tasks.getTasks().length, 450);
});

test('something the server refuses is dropped instead of being sent forever', async () => {
  const server = createFakeServer(); const a = await phone(server);
  a.tasks.createTask({ title: 'Fine' });
  const { sync } = server.api;
  server.api.sync = async (body) => { const r = await sync({ ...body, ops: body.ops.slice(1) }); return { ...r, rejected: body.ops.slice(0, 1).map((o) => o.id) }; };
  a.tasks.createTask({ title: 'Also fine' }); await a.sync();
  assert.deepEqual(titles(a), ['Also fine']); assert.equal(a.status().waiting, 0);
});

test('a session that ended keeps the data and stops syncing until signing in again', async () => {
  const server = createFakeServer(); const a = await phone(server); await a.sync();
  const { sync } = server.api; const { ApiError } = await import('../src/index.js');
  server.api.sync = async () => { throw new ApiError('signed_out', 401); };
  a.tasks.createTask({ title: 'Kept' }); await a.sync();
  assert.equal(a.status().signedOut, true);
  assert.equal((await a.sendMessage('Buy bread')).log.length, 1);
  server.api.sync = sync; await a.signedIn();
  assert.equal(a.status().waiting, 0); assert.deepEqual(titles(a), ['Buy bread', 'Kept']);
});

test('another person signing in on the phone never sees the previous data', async () => {
  const server = createFakeServer(); const storage = memoryStorage();
  const a = await phone(server, { storage }); a.tasks.createTask({ title: 'Private' }); await a.stop();
  const b = await phone(createFakeServer(), { storage, user: 'u2' });
  assert.equal(b.tasks.getTasks().length, 0); assert.equal(b.status().waiting, 0);
});

test('changes that are not valid are refused', () => {
  const good = { id: 'a', kind: 'task', rid: 'r', at: 5, set: { title: 'Hi' } };
  assert.deepEqual(checkOp(good).set, { title: 'Hi' });
  for (const bad of [null, {}, { ...good, kind: 'user' }, { ...good, kind: '__proto__' }, { ...good, rid: '../x' }, { ...good, at: 'now' }, { ...good, set: {} }, { ...good, set: { title: '' } }, { ...good, set: { title: 'x'.repeat(201) } }, { ...good, set: { rev: 5 } }, { ...good, set: { constructor: 1 } },
    { ...good, set: { due: { dueDate: '2026-02-30' } } }, { ...good, set: { due: { dueDate: '2026-02-01', repeat: { freq: 'minute' } } } }, { ...good, set: { due: { dueDate: '2026-02-01', repeat: { freq: 'hour', every: 24 } } } }, { ...good, set: { reminder: { reminderEnabled: 'yes' } } }, { ...good, set: { alert: { alarmSound: true, alertRepeat: 7 } } }, { ...good, kind: 'settings', set: { snoozeMinutes: 5 } }, { ...good, kind: 'message', set: { body: { role: 'system', text: 'x' } } }]) assert.throws(() => checkOp(bad), JSON.stringify(bad));
});

test('names of the built-in stages follow the language until they are changed', () => {
  const r = createReplica({ language: 'es' });
  assert.deepEqual(r.engine.getStages().map((s) => s.name), ['Por hacer', 'En curso', 'Hecho']);
  r.put('settings', 'main', { language: 'fr' });
  assert.equal(r.engine.getStages()[0].name, 'À faire');
  r.engine.updateStage('todo', { name: 'Inbox' }); r.capture(); r.put('settings', 'main', { language: 'de' });
  assert.deepEqual(r.engine.getStages().map((s) => s.name), ['Inbox', 'In Arbeit', 'Erledigt']);
  assert.equal(r.record('stage', 'done'), null);
  assert.ok(keyOf('stage', 'todo'));
});
