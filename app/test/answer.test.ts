/** An answer on a reminder, carried out from start to finish with the real data engine: only the phone's own parts are stand-ins. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, addDays, createClient, toDateKey, type Client, type DataRecord, type Meta, type Op, type Storage } from '@justtell/core';
import { carryOut, readAnswer, type Phone } from '../src/reminders/plan.ts';

const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';
const NOW = new Date(2026, 2, 11, 10, 0).getTime(); // a Wednesday
const day = (n: number) => toDateKey(addDays(new Date(NOW), n));
/** Messages are read against the real clock: "tomorrow" is the day after the test runs. */
const real = (n: number) => toDateKey(addDays(new Date(), n));

function memory(): Storage {
  let records = new Map<string, DataRecord>(); let ops: Op[] = []; let meta: Partial<Meta> = {};
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  return {
    load: async () => copy({ records: [...records.values()], ops, meta }),
    save: async (c) => {
      for (const r of c.records || []) records.set(`${r.kind}:${r.id}`, copy(r));
      for (const [k, id] of c.forget || []) records.delete(`${k}:${id}`);
      if (c.removeOps) ops = ops.filter((o) => !c.removeOps!.includes(o.id));
      if (c.addOps) ops.push(...copy(c.addOps));
      if (c.meta) meta = { ...meta, ...copy(c.meta) };
    },
    wipe: async () => { records = new Map(); ops = []; meta = {}; },
  };
}
// No connection: the phone's own rules answer, as they do when a reminder is answered offline.
const offline = { sync: async () => { throw new ApiError('offline'); }, message: async () => { throw new ApiError('offline'); } };
async function open(storage: Storage, language = 'en'): Promise<Client> {
  const client = createClient({ storage, api: offline, autoSync: false, now: () => NOW, language, timeZone: () => 'UTC', locale: () => 'en-US' });
  await client.init('user-1');
  return client;
}
function standIn(screens = false) {
  const seen = { dismissed: [] as string[], snoozed: [] as [string, number][], shown: [] as { title: string; body: string }[], opened: [] as string[], home: 0 };
  const phone: Phone = {
    dismiss: (id) => { seen.dismissed.push(id); },
    snooze: (taskId, at) => { seen.snoozed.push([taskId, at]); },
    show: async (reply) => { seen.shown.push(reply); },
    ...(screens ? { open: (id: string) => { seen.opened.push(id); }, home: () => { seen.home++; } } : {}),
  };
  return { phone, seen };
}
/** The answer as Android hands it to the background task: the notification's data still as text. */
const handed = (taskId: string, action: string, text?: string) =>
  readAnswer({ actionIdentifier: action, ...(text === undefined ? {} : { userText: text }), notification: { date: NOW, request: { identifier: `jt|${taskId}|${NOW}|sig`, trigger: null, content: { title: 'x', body: 'y', dataString: JSON.stringify({ taskId }) } } } })!;

test('“Done” with the app closed finishes the task, and the app finds it finished when it is opened', async () => {
  const storage = memory();
  const client = await open(storage);
  const task = client.tasks.createTask({ title: 'Call the dentist', dueDate: day(0), dueTime: '16:00' });
  const { phone, seen } = standIn();
  assert.deepEqual(await carryOut(client, handed(task.id, 'done'), { language: 'en', phone, quiet: true, now: NOW }), { do: 'done', taskId: task.id });
  assert.equal(client.tasks.getTask(task.id)!.status, 'completed');
  assert.deepEqual(seen, { dismissed: [`jt|${task.id}|${NOW}|sig`], snoozed: [], shown: [], opened: [], home: 0 });
  await client.flush();
  const later = await open(storage); // the app, opened afterwards
  assert.equal(later.tasks.getTask(task.id)!.status, 'completed');
  assert.equal(later.status().waiting > 0, true, 'the change still waits to be sent to the server');
});

test('“Snooze” sets the reminder again after the person’s own snooze time, and changes nothing else', async () => {
  const client = await open(memory());
  const task = client.tasks.createTask({ title: 'Water the plants', dueDate: day(0), dueTime: '09:00' });
  client.setSetting('snoozeMinutes', 25);
  const { phone, seen } = standIn();
  await carryOut(client, handed(task.id, 'snooze'), { language: 'en', phone, quiet: true, now: NOW });
  assert.deepEqual(seen.snoozed, [[task.id, NOW + 25 * 60_000]]);
  assert.equal(client.tasks.getTask(task.id)!.status, 'pending');
  assert.equal(seen.shown.length, 0);
});

test('typed words are about the reminded task, and the assistant’s reply comes back as a notification', async () => {
  const client = await open(memory());
  const task = client.tasks.createTask({ title: 'Call the dentist', dueDate: day(0), dueTime: '16:00' });
  const other = client.tasks.createTask({ title: 'Call the bank', dueDate: day(0), dueTime: '11:00' });
  const { phone, seen } = standIn();
  await carryOut(client, handed(task.id, 'tell', ' tomorrow at 5pm '), { language: 'en', phone, quiet: true, now: NOW });
  const moved = client.tasks.getTask(task.id)!;
  assert.deepEqual([moved.dueDate, moved.dueTime], [real(1), '17:00']);
  assert.deepEqual([client.tasks.getTask(other.id)!.dueDate, client.tasks.getTask(other.id)!.dueTime], [day(0), '11:00']);
  assert.equal(seen.shown.length, 1);
  assert.equal(seen.shown[0]!.title, 'You said: tomorrow at 5pm');
  assert.match(seen.shown[0]!.body, /Call the dentist/);
  assert.match(seen.shown[0]!.body, /5:00 PM/);
  assert.equal(client.undoable() !== null, true, 'it can be undone in the app, like any message');
});

test('with the app in front the reply shows on the first screen, not as another notification', async () => {
  const client = await open(memory());
  const task = client.tasks.createTask({ title: 'Call the dentist', dueDate: day(0), dueTime: '16:00' });
  const { phone, seen } = standIn(true);
  await carryOut(client, handed(task.id, 'tell', 'done'), { language: 'en', phone, quiet: false, now: NOW });
  assert.equal(client.tasks.getTask(task.id)!.status, 'completed');
  assert.deepEqual([seen.shown.length, seen.home], [0, 1]);
});

test('a tap on the reminder opens its task; on a finished task, “Done” has nothing left to do', async () => {
  const client = await open(memory());
  const task = client.tasks.createTask({ title: 'Pay rent', dueDate: day(0) });
  const { phone, seen } = standIn(true);
  assert.deepEqual(await carryOut(client, handed(task.id, DEFAULT), { language: 'en', phone, quiet: false, now: NOW }), { do: 'open', taskId: task.id });
  assert.deepEqual(seen.opened, [task.id]);
  client.tasks.completeTask(task.id);
  assert.equal(await carryOut(client, handed(task.id, 'done'), { language: 'en', phone, quiet: true, now: NOW }), null);
  assert.equal(await carryOut(client, handed('a-task-that-is-gone', 'snooze'), { language: 'en', phone, quiet: true, now: NOW }), null);
  assert.equal(seen.dismissed.length, 3, 'the notification goes away in every case');
  assert.deepEqual(seen.snoozed, []);
});

test('words typed on the morning message are a message like any other; the reply is in the app’s language', async () => {
  const client = await open(memory(), 'es');
  client.setSetting('language', 'es');
  const { phone, seen } = standIn();
  const answer = readAnswer({ actionIdentifier: 'tell', userText: 'comprar pan mañana', notification: { request: { identifier: 'jt|morning|x|y', content: { dataString: JSON.stringify({ morning: day(0) }) } } } })!;
  await carryOut(client, answer, { language: 'es', phone, quiet: true, now: NOW });
  assert.deepEqual(client.tasks.getTasks().map((t) => [t.title, t.dueDate]), [['Comprar pan', real(1)]]);
  assert.match(seen.shown[0]!.title, /^Has dicho: comprar pan mañana|^Dijiste: comprar pan mañana/);
  assert.match(seen.shown[0]!.body, /Comprar pan/);
});
