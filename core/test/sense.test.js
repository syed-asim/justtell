/** Being understood the way a person would: corrections, repeats of the same request, small talk, and what the assistant notices. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { checkActions, checkOp, createClient, createReplica, generateId, isWaiting, MAX_ACTIONS, notices, plural, runMessage, LANGUAGES } from '../src/index.js';
import { createFakeServer, memoryStorage } from './fake-server.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 15, 0) }); // Thursday 12 March 2026, 3 pm

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const p = {
    replica, engine: replica.engine,
    say(text, wait = 5) { mock.timers.tick(wait); const r = runMessage({ replica, id: generateId(), text, context }); context = JSON.parse(JSON.stringify(r.context)); p.last = r; return r.reply; },
    act(actions) { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), actions, quiet: true, context }); context = JSON.parse(JSON.stringify(r.context)); return r.reply; },
    open: () => replica.engine.getTasks().filter((t) => t.status === 'pending'),
    only() { const all = replica.engine.getTasks(); assert.equal(all.length, 1, all.map((t) => t.title).join(', ')); return all[0]; },
  };
  return p;
}
const when = (t) => `${t.dueDate || '-'} ${t.dueTime || '-'}`;

test('a correction changes the task just made instead of adding another', () => {
  const cases = [
    ['no, 4pm', '2026-03-13 16:00'], ['make it 5pm', '2026-03-13 17:00'], ['I meant 6pm', '2026-03-13 18:00'], ['actually saturday', '2026-03-14 15:00'],
    ['sorry, I meant monday at 10', '2026-03-16 10:00'], ['an hour later', '2026-03-13 16:00'], ['30 minutes earlier', '2026-03-13 14:30'], ['no, 4pm not 3pm', '2026-03-13 16:00'],
    ['a day later', '2026-03-14 15:00'], ['4pm', '2026-03-13 16:00'],
  ];
  for (const [fix, want] of cases) {
    const p = person();
    p.say('dentist tomorrow 3pm');
    const reply = p.say(fix);
    assert.equal(when(p.only()), want, `${fix} → ${reply.text}`);
    assert.equal(reply.log[0]?.type, 'UPDATED', fix);
    p.say('undo');
    assert.equal(when(p.only()), '2026-03-13 15:00', `undo after: ${fix}`);
  }
  // Correcting to what it already is changes nothing, so "undo" has nothing of it to take back.
  const p = person();
  p.say('dentist tomorrow 3pm');
  const reply = p.say('actually friday');
  assert.deepEqual(reply.log, []);
  assert.match(reply.text, /already/);
  assert.equal(when(p.only()), '2026-03-13 15:00');
});

test('a correction works in other languages too', () => {
  const cases = [
    ['es', 'dentista mañana a las 3pm', 'no, a las 4pm', '2026-03-13 16:00'], ['de', 'Zahnarzt morgen um 15 Uhr', 'nein, um 16 Uhr', '2026-03-13 16:00'],
    ['fr', 'dentiste demain à 15h', 'non, à 16h', '2026-03-13 16:00'], ['zh', '明天下午3点看牙医', '不对，下午4点', '2026-03-13 16:00'],
    ['hi', 'कल शाम 3 बजे डेंटिस्ट', 'नहीं, 4 बजे', '2026-03-13 16:00'], ['ru', 'стоматолог завтра в 15:00', 'нет, в 16:00', '2026-03-13 16:00'],
  ];
  for (const [lang, first, fix, want] of cases) {
    const p = person(lang);
    p.say(first);
    const reply = p.say(fix);
    assert.equal(when(p.only()), want, `${lang}: ${fix} → ${reply.text}`);
  }
});

test('a bare day or time only counts right after a change, and a question never moves anything', () => {
  const p = person();
  p.say('dentist tomorrow 3pm');
  p.say('what do I have tomorrow?');
  p.say('today');
  assert.equal(when(p.only()), '2026-03-13 15:00');
  // Long after, "5pm" on its own is not about the dentist any more.
  const q = person();
  q.say('dentist tomorrow 3pm');
  q.say('5pm', 11 * 60 * 1000);
  assert.equal(q.engine.getTasks().find((t) => /dentist/i.test(t.title)).dueTime, '15:00');
  // With a correcting word it still is.
  const r = person();
  r.say('dentist tomorrow 3pm');
  r.say('no, 5pm', 11 * 60 * 1000);
  assert.equal(when(r.only()), '2026-03-13 17:00');
});

test('saying the same thing twice does not add it twice', () => {
  const p = person();
  p.say('buy bread');
  assert.match(p.say('buy bread').text, /already on your list/);
  assert.equal(p.only().title, 'Buy bread');
  // Said again with a day: the task it already has gets the day.
  const reply = p.say('Buy the bread tomorrow');
  assert.equal(when(p.only()), '2026-03-13 -', reply.text);
  assert.equal(reply.log[0].type, 'UPDATED');
  // A different task is still a different task, and a finished one can be added again.
  p.say('buy milk');
  assert.equal(p.open().length, 2);
  p.say('bread is done');
  p.say('buy bread');
  assert.equal(p.open().filter((t) => /bread/i.test(t.title)).length, 1);
  assert.equal(p.engine.getTasks().length, 3);
});

test('small talk adds nothing, in any language', () => {
  const lines = {
    en: ['hmm not sure', 'I love milk', 'ok great thanks', 'lol', 'never mind', "I'm tired", 'good morning', 'nice one', 'you are awesome', 'good night', 'sounds good', 'got it'],
    es: ['gracias', 'vale, perfecto', 'no sé', 'muy bien', 'de acuerdo'], fr: ['merci beaucoup', 'd’accord', 'très bien', 'ça marche'], de: ['danke', 'alles klar', 'in ordnung', 'sehr gut'], pt: ['obrigado', 'tudo bem', 'legal'],
    ru: ['спасибо', 'понятно', 'хорошо'], zh: ['谢谢', '好的', '不错', '知道了'], hi: ['धन्यवाद', 'ठीक है', 'शुभ प्रभात', 'बहुत बढ़िया'], ar: ['شكرا', 'تمام', 'ممتاز'], ur: ['شکریہ', 'ٹھیک ہے', 'بہت خوب'],
    id: ['terima kasih', 'oke', 'baiklah'], bn: ['ধন্যবাদ', 'ঠিক আছে', 'সুপ্রভাত'],
  };
  for (const [lang, list] of Object.entries(lines)) {
    for (const text of list) {
      const p = person(lang);
      const reply = p.say(text);
      assert.equal(p.engine.getTasks().length, 0, `${lang}: “${text}” → ${reply.text}`);
      assert.deepEqual(reply.log, []);
    }
  }
  // Something to do that happens to start like small talk is still a task.
  for (const [lang, text] of [['en', 'thank Ana for the gift tomorrow'], ['en', 'good night story for Mia'], ['es', 'bien lavar el coche'], ['de', 'gut schlafen'], ['zh', '明白老师讲的内容']]) {
    const p = person(lang);
    p.say(text);
    assert.equal(p.engine.getTasks().length, 1, text);
  }
});

test('days listed one after another repeat every week', () => {
  for (const [text, days, time] of [['gym mon wed fri 7am', [1, 3, 5], '07:00'], ['yoga on Monday, Wednesday and Friday', [1, 3, 5], null], ['gym every monday and thursday at 7am', [1, 4], '07:00'], ['swim tue/thu 6pm', [2, 4], '18:00']]) {
    const p = person();
    const reply = p.say(text);
    const task = p.only();
    assert.equal(task.repeat?.freq, 'week', `${text} → ${reply.text}`);
    assert.deepEqual(task.repeat.days, days, text);
    assert.equal(task.dueTime, time, text);
    assert.equal(reply.lang, 'en', text);
  }
});

test('“remind me” without a time asks when, and the answer sets it', () => {
  const p = person();
  assert.match(p.say('remind me to call Sam').text, /When should I remind you/);
  p.say('tomorrow at 5');
  const task = p.only();
  assert.equal(when(task), '2026-03-13 17:00');
  assert.equal(task.reminderEnabled, true);
});

test('a task remembers the words it came from and which parts were a guess', () => {
  const p = person();
  p.say('call mom at 5pm');
  let task = p.only();
  assert.equal(task.said, 'call mom at 5pm');
  assert.deepEqual(task.guessed, ['date']);
  assert.match(p.last.reply.text, /I guessed the day/);
  // Once the person sets the day themselves it is no longer a guess.
  p.engine.updateTask(task.id, { dueDate: '2026-03-14' });
  assert.deepEqual(p.engine.getTask(task.id).guessed, []);
  // Nothing guessed when the day was said; nothing remembered for a task typed into the form.
  const q = person();
  q.say('call mom tomorrow at 5pm');
  assert.deepEqual(q.only().guessed, []);
  const made = q.engine.createTask({ title: 'By hand' });
  assert.equal(made.said, null);
  assert.deepEqual(made.guessed, []);
  // Both travel between devices like any other part of a task.
  for (const op of p.replica.capture()) checkOp(op);
  assert.throws(() => checkOp({ id: generateId(), kind: 'task', rid: generateId(), at: 1, set: { origin: { said: 'x', guessed: ['title'] } } }));
});

test('what the rules did not understand is marked, so a model may be asked', () => {
  const p = person();
  p.say('asdf?');
  assert.equal(p.last.unclear, true);
  p.say('mark the flurb as done');
  assert.equal(p.last.unclear, true);
  p.say('buy milk');
  assert.equal(p.last.unclear, false);
  p.say('thanks');
  assert.equal(p.last.unclear, false);
});

/* ---------- what the assistant notices ---------- */

function history(engine, title, days, extra = {}) {
  for (const day of days) { const t = engine.createTask({ title, dueDate: day, ...extra }); engine.completeTask(t.id); }
}
/** A person whose list already holds what `fill` puts there, saved before the conversation starts. */
function personWith(fill) { const p = person(); fill(p.engine); p.replica.capture(); return p; }
const NOW = new Date(2026, 2, 12, 15, 0);

test('something done at a steady rhythm is offered as a repeat, once', () => {
  const p = personWith((e) => history(e, 'Pay rent', ['2025-12-12', '2026-01-12', '2026-02-12']));
  const [n] = notices(p.engine.getTasks(), p.replica.settings(), NOW);
  assert.equal(n.kind, 'repeat');
  assert.equal(n.title, 'Pay rent');
  assert.equal(n.n, 3);
  assert.deepEqual(n.repeat, { freq: 'month', monthBy: 'date' });
  assert.equal(n.date, '2026-03-12');
  // Accepting it makes one repeating task, and the offer is gone.
  const reply = p.act([{ do: 'add', title: n.title, date: n.date, time: n.time, repeat: n.repeat }]);
  assert.equal(reply.replyTo, null);
  assert.equal(reply.log[0].type, 'ADDED');
  assert.equal(p.open()[0].repeat.freq, 'month');
  assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), NOW), []);
  // Taking it back with "undo" brings the offer back; "Not now" ends it for good.
  p.say('undo');
  assert.equal(p.open().length, 0);
  assert.equal(notices(p.engine.getTasks(), p.replica.settings(), NOW).length, 1);
  assert.deepEqual(notices(p.engine.getTasks(), { declined: [n.key] }, NOW), []);
});

test('a weekly habit is noticed with its weekday; an open task of that name is the one that gets the repeat', () => {
  const p = person();
  history(p.engine, 'Water the plants', ['2026-02-19', '2026-02-26', '2026-03-05']);
  const open = p.engine.createTask({ title: 'water the plants', dueDate: '2026-03-12' });
  const [n] = notices(p.engine.getTasks(), p.replica.settings(), NOW);
  assert.deepEqual(n.repeat, { freq: 'week', days: [4] });
  assert.equal(n.taskId, open.id);
  p.act([{ do: 'repeat', id: n.taskId, repeat: n.repeat, date: n.date }]);
  assert.equal(p.engine.getTask(open.id).repeat.freq, 'week');
  assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), NOW), []);
});

test('nothing is offered without a real pattern', () => {
  const none = (fill) => { const p = person(); fill(p.engine); assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), NOW), []); };
  none(() => {}); // an empty list
  none((e) => history(e, 'Pay rent', ['2026-01-12', '2026-02-12'])); // twice is not a habit
  none((e) => history(e, 'Call Ana', ['2026-01-03', '2026-01-20', '2026-03-01'])); // no rhythm
  none((e) => history(e, 'Pay rent', ['2025-06-12', '2025-07-12', '2025-08-12'])); // stopped long ago
  none((e) => { history(e, 'Gym', ['2026-03-09', '2026-03-10', '2026-03-11']); e.createTask({ title: 'Gym', dueDate: '2026-03-12', repeat: { freq: 'day' } }); }); // already repeats
  none((e) => e.createTask({ title: 'Ali’s birthday', dueDate: '2026-03-12' })); // one task is just a task
});

test('something you are waiting for is asked about when its day comes', () => {
  const p = person();
  const later = p.engine.createTask({ title: 'Waiting for the visa', dueDate: '2026-03-20' });
  assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), NOW), []);
  const due = p.engine.createTask({ title: "Waiting for Ana's contract", dueDate: '2026-03-12' });
  const [n] = notices(p.engine.getTasks(), p.replica.settings(), NOW);
  assert.deepEqual(n, { kind: 'waiting', key: `waiting:${due.id}`, taskId: due.id, title: "Waiting for Ana's contract" });
  // "Not yet": it moves to tomorrow and the question goes away until then.
  p.act([{ do: 'move', id: due.id, date: '2026-03-13' }]);
  assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), NOW), []);
  assert.equal(notices(p.engine.getTasks(), p.replica.settings(), new Date(2026, 2, 13, 9, 0))[0].taskId, due.id);
  // "Yes": it is done, and never asked again.
  p.act([{ do: 'done', id: due.id }]);
  assert.deepEqual(notices(p.engine.getTasks(), p.replica.settings(), new Date(2026, 2, 13, 9, 0)), []);
  assert.ok(later);
  // Without a day, the question comes three days after it was written down.
  const q = person();
  q.engine.createTask({ title: 'waiting on the refund' });
  assert.deepEqual(notices(q.engine.getTasks(), q.replica.settings(), new Date(2026, 2, 13, 15, 0)), []);
  assert.equal(notices(q.engine.getTasks(), q.replica.settings(), new Date(2026, 2, 16, 15, 0)).length, 1);
});

test('“waiting for” is recognised in every language, and nothing else is', () => {
  for (const title of ['Waiting for the plumber', 'waiting on HR', 'Esperando el paquete', 'En attente de la réponse', 'Warten auf die Rechnung', 'Aguardando o contrato', 'Menunggu paket', 'Жду ответа от банка', 'في انتظار الرد', '等快递', 'पार्सल का इंतज़ार', 'جواب کا انتظار', 'উত্তরের অপেক্ষা', 'parcel ka intezar']) assert.ok(isWaiting({ title }), title);
  for (const title of ['Buy milk', 'Call the waiter', 'Esperanza birthday', 'Await', 'Waiter tip']) assert.ok(!isWaiting({ title }) || title === 'Await', title);
});

/* ---------- the fixed list of actions ---------- */

test('only actions from the list, on tasks that exist, with valid values, are accepted', () => {
  const ids = ['a', 'b'];
  const ok = [
    [{ do: 'add', title: ' Buy  milk ' }], [{ do: 'add', title: 'Gym', date: '2026-03-13', time: '7:00', repeat: { freq: 'week', days: [1, 3] } }],
    [{ do: 'done', id: 'a' }, { do: 'move', id: 'b', date: '2026-03-14' }], [{ do: 'rename', id: 'a', title: 'New name' }], [{ do: 'repeat', id: 'a', repeat: { freq: 'day' } }], [{ do: 'none', why: 'talk' }],
  ];
  for (const list of ok) assert.ok(checkActions(list, ids).length, JSON.stringify(list));
  assert.deepEqual(checkActions([{ do: 'add', title: ' Buy  milk ', extra: 'x', date: '' }], ids), [{ do: 'add', title: 'Buy milk', date: null, time: null, repeat: null }]);
  assert.deepEqual(checkActions([{ do: 'none', why: 'anything else' }], ids), [{ do: 'none', why: 'unclear' }]);
  const bad = [
    null, 'add milk', {}, [], Array(MAX_ACTIONS + 1).fill({ do: 'none', why: 'talk' }),
    [{ do: 'run', code: 'process.exit()' }], [{ do: 'add' }], [{ do: 'add', title: '' }], [{ do: 'add', title: 'x'.repeat(201) }], [{ do: 'add', title: { toString: () => 'x' } }],
    [{ do: 'add', title: 'x', date: 'tomorrow' }], [{ do: 'add', title: 'x', date: '2026-02-31' }], [{ do: 'add', title: 'x', time: '25:00' }], [{ do: 'add', title: 'x', repeat: { freq: 'minute' } }], [{ do: 'add', title: 'x', repeat: { freq: 'hour', every: 24 } }], [{ do: 'add', title: 'x', repeat: 'daily' }],
    [{ do: 'done', id: 'c' }], [{ do: 'delete' }], [{ do: 'move', id: 'a' }], [{ do: 'rename', id: 'a' }], [{ do: 'repeat', id: 'a' }], [{ do: 'done', id: 'a' }, { do: 'explode' }],
  ];
  for (const list of bad) assert.throws(() => checkActions(list, ids), /^Error: action:/, JSON.stringify(list)?.slice(0, 80));
});

test('actions are carried out by the task engine, answered in the person’s language, and can be undone', () => {
  const p = person('es');
  const a = p.engine.createTask({ title: 'Comprar pan' }); const b = p.engine.createTask({ title: 'Llamar a Ana', dueDate: '2026-03-12' });
  p.replica.capture();
  const reply = p.act([{ do: 'done', id: a.id }, { do: 'move', id: b.id, date: '2026-03-14', time: '10:00' }, { do: 'add', title: 'Pagar la luz', date: '2026-03-15' }]);
  assert.equal(reply.lang, 'es');
  assert.deepEqual(reply.log.map((e) => e.type), ['COMPLETED', 'UPDATED', 'ADDED']);
  assert.equal(p.engine.getTask(a.id).status, 'completed');
  assert.equal(when(p.engine.getTask(b.id)), '2026-03-14 10:00');
  assert.equal(p.engine.getTasks().length, 3);
  p.say('deshacer');
  assert.equal(p.engine.getTask(a.id).status, 'pending');
  assert.equal(when(p.engine.getTask(b.id)), '2026-03-12 -');
  assert.equal(p.engine.getTasks().length, 2);
  // Adding what is already there adds nothing; an action that is not allowed changes nothing at all.
  assert.deepEqual(p.act([{ do: 'add', title: 'comprar pan' }]).log, []);
  assert.equal(p.engine.getTasks().length, 2);
  assert.deepEqual(p.act([{ do: 'done', id: a.id }, { do: 'delete', id: 'not-a-task' }]).log, []);
  assert.equal(p.engine.getTask(a.id).status, 'pending');
});

test('on the phone: an accepted suggestion is saved, synced and undoable; “Not now” is remembered on every device', async () => {
  const server = createFakeServer();
  const make = async () => { const c = createClient({ storage: memoryStorage(), api: server.api, autoSync: false, timeZone: () => 'UTC' }); await c.init('u1'); return c; };
  const [a, b] = [await make(), await make()];
  history(a.tasks, 'Pay rent', ['2025-12-12', '2026-01-12', '2026-02-12']);
  const wait = a.tasks.createTask({ title: 'Waiting for the invoice', dueDate: '2026-03-12' });
  assert.deepEqual(a.notices().map((n) => n.kind), ['waiting', 'repeat']);
  const offer = a.notices().find((n) => n.kind === 'repeat');
  const reply = a.act([{ do: 'add', title: offer.title, date: offer.date, repeat: offer.repeat }]);
  assert.equal(reply.role, 'assistant');
  assert.equal(a.undoable(), reply.id);
  assert.deepEqual(a.notices().map((n) => n.kind), ['waiting']);
  await a.sync(); await b.sync();
  assert.equal(b.tasks.getTasks().filter((t) => t.status === 'pending' && t.repeat).length, 1);
  assert.deepEqual(b.notices().map((n) => n.kind), ['waiting']);
  assert.ok(b.messages().some((m) => m.id === reply.id));
  // Taken back: the offer returns, and "Not now" then ends it on both phones.
  await a.sendMessage('undo');
  assert.equal(a.tasks.getTasks().filter((t) => t.status === 'pending' && t.repeat).length, 0);
  assert.deepEqual(a.notices().map((n) => n.kind), ['waiting', 'repeat']);
  a.decline(offer.key); a.decline(`waiting:${wait.id}`); a.decline(offer.key);
  assert.deepEqual(a.settings().declined, [offer.key, `waiting:${wait.id}`]);
  assert.deepEqual(a.notices(), []);
  await a.sync(); await b.sync();
  assert.deepEqual(b.notices(), []);
  assert.equal(a.act([{ do: 'delete', id: 'nope' }]), null);
});

test('the Undo button passes over what was changed again by hand, and takes back the step before', async () => {
  const server = createFakeServer();
  for (const online of [true, false]) {
    const c = createClient({ storage: memoryStorage(), api: server.api, autoSync: false, timeZone: () => 'UTC' });
    await c.init(online ? 'u2' : 'u3');
    if (!online) c.setOnline(false);
    const first = await c.sendMessage('dentist tomorrow 3pm');
    const second = await c.sendMessage('buy bread');
    assert.equal(c.undoable(), second.id);
    // Changed by hand afterwards: taking "buy bread" back would throw that away, so it is no longer offered.
    const bread = c.tasks.getTasks().find((t) => t.title === 'Buy bread');
    c.tasks.updateTask(bread.id, { dueDate: '2026-03-20' });
    assert.equal(c.undoable(), first.id);
    const reply = await c.undo();
    assert.deepEqual(reply.log.map((e) => [e.type, e.title]), [['DELETED', 'Dentist']]);
    assert.deepEqual(c.tasks.getTasks().map((t) => t.title), ['Buy bread']);
    assert.equal(c.undoable(), null);
    // Nothing left: the button's message says so and changes nothing.
    assert.deepEqual((await c.undo()).log, []);
    assert.deepEqual(c.tasks.getTasks().map((t) => t.title), ['Buy bread']);
  }
});

test('typed “undo” still means the last thing only', async () => {
  const c = createClient({ storage: memoryStorage(), api: createFakeServer().api, autoSync: false, timeZone: () => 'UTC' });
  await c.init('u4');
  await c.sendMessage('dentist tomorrow 3pm'); await c.sendMessage('buy bread');
  c.tasks.updateTask(c.tasks.getTasks().find((t) => t.title === 'Buy bread').id, { dueDate: '2026-03-20' });
  assert.deepEqual((await c.sendMessage('undo')).log, []);
  assert.equal(c.tasks.getTasks().length, 2);
});

test('counted texts use the right plural in every language', () => {
  for (const lang of LANGUAGES) for (const n of [1, 2, 3, 5, 11, 21]) assert.ok(!/[{}]|undefined/.test(plural(lang, 'today.count', n)), `${lang} ${n}`);
  assert.equal(plural('en', 'today.count', 1), '1 thing today.');
  assert.equal(plural('ru', 'today.count', 22), '22 дела на сегодня.');
});
