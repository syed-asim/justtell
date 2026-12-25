/** Stage three: tasks read out of a shared text or a photo wait for a yes; a reminder can be answered in words; the morning message. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FOUND, checkOp, createClient, createReplica, foundByRules, foundSay, generateId, morningMessage, offerActions, openOffer, plural, runMessage, translate, LANGUAGES } from '../src/index.js';
import { createFakeServer, memoryStorage } from './fake-server.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 8, 0) }); // Thursday 12 March 2026, 8 am
const TODAY = '2026-03-12'; const TOMORROW = '2026-03-13';

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const run = (options) => { mock.timers.tick(5); const r = runMessage({ replica, id: generateId(), context, ...options }); context = JSON.parse(JSON.stringify(r.context)); p.last = r; return r.reply; };
  const p = {
    replica, engine: replica.engine,
    say: (text, more = {}) => run({ text, ...more }),
    propose: (propose) => run({ text: '', propose, quiet: true }),
    answer: (yes, skip) => run({ answer: { yes, skip }, quiet: true }),
    offer: () => openOffer(context),
    task: (title) => replica.engine.getTasks().find((t) => t.title === title),
    add: (input) => replica.engine.createTask(input, 'manual'),
    titles: () => replica.engine.getTasks().map((t) => t.title).sort(),
  };
  return p;
}
const when = (t) => `${t.dueDate || '-'} ${t.dueTime || '-'}`;
const add = (title, more = {}) => ({ do: 'add', title, date: null, time: null, ...more });
/** What a model might read out of an email about a school trip. */
const EMAIL = [
  add('Sign the permission slip', { date: TOMORROW, said: 'Please return the signed slip by Friday.' }),
  add('Pay 12 euros for the trip', { said: 'The trip costs 12 euros per child.' }),
  add('Drop off at the school gate', { date: '2026-03-20', time: '07:00', guessed: ['time'], said: 'We leave early on the 20th.' }),
];

/* ---------- What may be offered ---------- */

test('found tasks: only new tasks, each once, never more than a screenful', () => {
  const p = person(); const kept = p.add({ title: 'Buy bread', dueDate: TODAY });
  const got = offerActions('found', [
    ...EMAIL,
    add('sign the permission slip'),
    { do: 'delete', id: kept.id },
    { do: 'move', id: kept.id, date: TOMORROW, time: null },
    add('Old thing', { date: '2026-03-01', time: '09:00', guessed: ['date', 'time'] }),
    add('Water the plants', { repeat: { freq: 'day' }, draft: 'Hello' }),
  ], p.engine.getTasks());
  assert.deepEqual(got.map((a) => a.title), ['Sign the permission slip', 'Pay 12 euros for the trip', 'Drop off at the school gate', 'Old thing', 'Water the plants']);
  assert.ok(got.every((a) => a.do === 'add'));
  assert.deepEqual(got[3], add('Old thing'), 'a day that has passed is dropped, with its time and what was guessed');
  assert.equal(got[4].repeat, undefined); assert.equal(got[4].draft, undefined);
  assert.deepEqual(got[2].guessed, ['time']);
  assert.equal(offerActions('found', Array.from({ length: 20 }, (_, i) => add(`Thing ${i}`)), []).length, MAX_FOUND);
  assert.deepEqual(offerActions('found', [{ do: 'add' }], []), [], 'a list that is not valid offers nothing');
});

test('found tasks: the words they came from are one clean line, and a guess needs something to be about', () => {
  const [a] = offerActions('found', [add('Call Sam', { said: '  Call\nSam \u202eback\u0000 please  ', guessed: ['date', 'time', 'title'], unsure: true })], []);
  assert.equal(a.said, 'Call Sam back please');
  assert.equal(a.guessed, undefined, 'no date and no time: nothing was guessed');
  assert.equal(a.unsure, true);
  assert.equal(offerActions('found', [add('Call Sam', { said: 'x'.repeat(900) })], [])[0].said.length, 300);
});

/* ---------- Saying yes ---------- */

test('nothing is added before a yes; then all of it, with where each came from; one undo takes it back', () => {
  const p = person();
  const reply = p.propose({ kind: 'found', actions: EMAIL });
  assert.equal(reply.text, 'I found 3 things to do.');
  assert.deepEqual(p.titles(), [], 'nothing yet');
  assert.equal(p.offer().kind, 'found');

  const done = p.answer(true);
  assert.equal(done.text, 'Added 3 tasks.');
  assert.equal(done.log.length, 3);
  assert.equal(p.offer(), null);
  assert.equal(when(p.task('Sign the permission slip')), `${TOMORROW} -`);
  assert.equal(p.task('Sign the permission slip').said, 'Please return the signed slip by Friday.');
  assert.equal(when(p.task('Drop off at the school gate')), '2026-03-20 07:00');
  assert.deepEqual(p.task('Drop off at the school gate').guessed, ['time'], 'the time is marked as a guess');
  assert.deepEqual(p.task('Pay 12 euros for the trip').guessed, []);

  p.say('undo');
  assert.deepEqual(p.titles(), []);
});

test('a line can be left out, and “no” adds nothing', () => {
  const p = person();
  p.propose({ kind: 'found', actions: EMAIL });
  assert.equal(p.answer(true, [1]).text, 'Added 2 tasks.');
  assert.deepEqual(p.titles(), ['Drop off at the school gate', 'Sign the permission slip']);

  const q = person();
  q.propose({ kind: 'found', actions: EMAIL });
  q.say('no');
  assert.deepEqual(q.titles(), []);
  assert.equal(q.offer(), null);
});

test('what could not be read for certain is a question: a typed yes leaves it out, a tap on Yes takes it in', () => {
  const list = [add('Milk'), add('Eggs'), add('Bulbs', { unsure: true, said: 'bu1bs' })];
  const p = person();
  assert.equal(p.propose({ kind: 'found', actions: list }).text, 'I found 2 things to do. And one question.');
  assert.equal(p.say('yes').text, 'Added 2 tasks.');
  assert.deepEqual(p.titles(), ['Eggs', 'Milk']);

  const q = person();
  q.propose({ kind: 'found', actions: list });
  assert.equal(q.answer(true, []).text, 'Added 3 tasks.');
  assert.deepEqual(q.titles(), ['Bulbs', 'Eggs', 'Milk']);

  const r = person();
  assert.equal(r.propose({ kind: 'found', actions: [add('Bulbs', { unsure: true })] }).text, 'I’m not sure I read this right.');
  r.say('yes');
  assert.deepEqual(r.titles(), [], 'only a question: a typed yes adds nothing');
});

test('a found task that is already on the list is not added twice, and says so', () => {
  const p = person(); p.add({ title: 'Milk' });
  p.propose({ kind: 'found', actions: [add('Milk'), add('Eggs')] });
  const done = p.answer(true);
  assert.equal(p.titles().filter((t) => t === 'Milk').length, 1);
  assert.ok(done.text.startsWith('Added 1 task.'), done.text);
  assert.ok(done.text.includes('Milk'), 'it says which one was already there');
});

test('the sentence above found tasks counts in every language', () => {
  for (const lang of LANGUAGES) {
    const said = foundSay([add('a'), add('b'), add('c', { unsure: true })], lang);
    assert.ok(said.length > 8, `${lang}: ${said}`);
    assert.ok(!said.includes('{'), `${lang}: ${said}`);
    for (const key of ['a.foundSay', 'a.foundAsk', 'a.foundOnlyAsk', 'a.foundAdded', 'offer.addN', 'notify.morning']) for (const n of [1, 2, 3, 5, 11, 21]) assert.ok(!plural(lang, key, n).includes('{'), `${lang} ${key} ${n}`);
  }
});

/* ---------- On the phone ---------- */

const phone = async (server, extra = {}) => { const c = createClient({ storage: memoryStorage(), api: server.api, autoSync: false, now: () => Date.now(), ...extra }); await c.init('user-1'); return c; };

test('a shared text is read by the server and waits on the phone for a yes', async () => {
  const seen = [];
  const server = createFakeServer({ reader: (input) => { seen.push(input); return EMAIL; } });
  const a = await phone(server);
  const { offer, why } = await a.read({ text: '  Dear parents, …  ' });
  assert.equal(why, 'found');
  assert.equal(seen[0].text, 'Dear parents, …');
  assert.equal(seen[0].language, 'en');
  assert.equal(offer.say, 'I found 3 things to do.');
  assert.equal(a.offer().kind, 'found');
  assert.equal(a.tasks.getTasks().length, 0);

  const reply = a.answerOffer(true, [2]);
  assert.equal(reply.text, 'Added 2 tasks.');
  assert.equal(a.tasks.getTasks().length, 2);
  assert.equal(a.offer(), null);
  await a.sync();
  assert.equal([...server.records.values()].filter((r) => r.kind === 'task').length, 2, 'the new tasks reach the server like any other');
});

test('a photo goes to the server as it is; nothing in it means nothing is offered', async () => {
  const seen = [];
  const server = createFakeServer({ reader: (input) => { seen.push(input); return input.image === 'AAAA' ? [add('Milk'), add('Bulbs', { unsure: true })] : null; } });
  const a = await phone(server);
  const first = await a.read({ image: 'AAAA', type: 'image/jpeg' });
  assert.equal(first.offer.say, 'I found 1 thing to do. And one question.');
  assert.deepEqual([seen[0].image, seen[0].type, seen[0].text], ['AAAA', 'image/jpeg', undefined]);
  const second = await a.read({ image: 'BBBB', type: 'image/png' });
  assert.deepEqual(second, { offer: null, why: 'nothing' });
  assert.equal(a.offer().kind, 'found', 'the earlier one is still waiting');
  assert.deepEqual(await a.read({}), { offer: null, why: 'nothing' });
});

test('without a model or a connection a text becomes one task to offer, and a photo can’t be read', async () => {
  const server = createFakeServer(); // no reader: the server has no model
  const a = await phone(server);
  const { offer, why } = await a.read({ text: '\n\nSchool trip on the 20th\nDear parents, please…' });
  assert.equal(why, 'found');
  assert.equal(offer.say, translate('en', 'a.foundPlain'));
  assert.deepEqual(offer.actions, [{ do: 'add', title: 'School trip on the 20th', date: null, time: null, repeat: null }]);
  assert.deepEqual(await a.read({ image: 'AAAA', type: 'image/jpeg' }), { offer: null, why: 'unavailable' });

  server.fail('down');
  const b = await phone(createFakeServer({ reader: () => EMAIL }));
  const off = createFakeServer({ reader: () => EMAIL }); off.fail('down');
  const c = await phone(off);
  assert.equal((await c.read({ text: 'Renew the passport' })).offer.actions[0].title, 'Renew the passport');
  assert.deepEqual(await c.read({ image: 'AAAA', type: 'image/jpeg' }), { offer: null, why: 'unavailable' });
  assert.equal((await b.read({ text: 'x' })).offer.actions.length, 3);
});

test('a link alone is offered as it is: the model is not asked, and no page is fetched', async () => {
  const seen = [];
  const a = await phone(createFakeServer({ reader: (input) => { seen.push(input); return EMAIL; } }));
  const { offer, why } = await a.read({ text: ' https://example.com/forms/trip?id=7 ' });
  assert.equal(why, 'found');
  assert.deepEqual(offer.actions.map((x) => x.title), ['https://example.com/forms/trip?id=7']);
  assert.equal(seen.length, 0);
  await a.read({ text: 'See https://example.com/forms and send it back' });
  assert.equal(seen.length, 1);
});

test('the rules name a shared text after its first line, cut where a title should end', () => {
  assert.deepEqual(foundByRules('  Invoice 42 due:  \nplease pay'), [{ do: 'add', title: 'Invoice 42 due', date: null, time: null, repeat: null }]);
  const long = foundByRules(`${'word '.repeat(40)}end`)[0].title;
  assert.ok(long.length <= 91 && long.endsWith('…') && !long.includes('  '), long);
  assert.equal(foundByRules(' \n --- \n'), null);
  assert.equal(foundByRules(''), null);
});

/* ---------- Answering a reminder ---------- */

test('an answer to a reminder is about that task', () => {
  const p = person();
  const bank = p.add({ title: 'Call the bank', dueDate: TODAY, dueTime: '11:00' });
  p.add({ title: 'Buy bread', dueDate: TODAY });
  p.say('tomorrow at 5', { about: bank.id });
  assert.equal(when(p.task('Call the bank')), `${TOMORROW} 17:00`);
  assert.equal(when(p.task('Buy bread')), `${TODAY} -`);
  assert.equal(p.titles().length, 2, 'no task called “tomorrow at 5”');

  p.say('done', { about: bank.id });
  assert.equal(p.task('Call the bank').status, 'completed');

  // Something else said from the same place is still understood as usual.
  p.say('buy milk tomorrow', { about: bank.id });
  assert.equal(when(p.task('Buy milk')), `${TOMORROW} -`);
  // A task that is gone, or nonsense in its place, changes nothing about how the message is read.
  p.say('pick up the keys', { about: 'no-such-task' });
  assert.ok(p.task('Pick up the keys'));
  p.say('water the plants', { about: { id: bank.id } });
  assert.ok(p.task('Water the plants'));
});

test('an answer to a reminder that only makes a new task without a day is marked, so a model can be asked', () => {
  const p = person();
  const bank = p.add({ title: 'Call the bank', dueDate: TODAY, dueTime: '11:00' });
  p.say('they never picked up', { about: bank.id });
  assert.equal(p.last.loose, true);
  p.say('buy milk tomorrow', { about: bank.id });
  assert.equal(p.last.loose, false, 'a task with a day is a task');
  p.say('in an hour', { about: bank.id });
  assert.equal(p.last.loose, false);
  p.say('they never picked up');
  assert.equal(p.last.loose, false, 'typed in the app, it is a task as always');
});

test('a time said in words is a time, the way speech comes out as text', () => {
  const p = person();
  const cases = [
    ['call the dentist tomorrow at ten', 'Call the dentist', `${TOMORROW} 10:00`],
    ['standup at quarter to ten tomorrow', 'Standup', `${TOMORROW} 09:45`],
    ['meet the team tomorrow at half past nine', 'Meet the team', `${TOMORROW} 09:30`],
    ['pick up the kids today at three pm', 'Pick up the kids', `${TODAY} 15:00`],
    ['gym tomorrow at six forty-five am', 'Gym', `${TOMORROW} 06:45`],
    ["dinner with ana tomorrow at eight o'clock", 'Dinner with ana', `${TOMORROW} 08:00`],
    ['flight tomorrow at eleven fifty five p.m.', 'Flight', `${TOMORROW} 23:55`],
    // Numbers that are no time stay in the title.
    ['buy ten eggs', 'Buy ten eggs', '- -'],
    ['look at one more house', 'Look at one more house', '- -'],
    ['sell the car at ten thousand', 'Sell the car at ten thousand', '- -'],
  ];
  for (const [text, title, due] of cases) { p.say(text); assert.equal(p.task(title) && when(p.task(title)), due, text); }
});

test('“not today” answers a question, it is not a task', () => {
  const p = person();
  for (const text of ['not today', 'Not now', 'not yet.', 'no, not today']) p.say(text);
  assert.deepEqual(p.titles(), []);
});

test('an answer to a reminder reaches the server with the task it is about', async () => {
  const server = createFakeServer();
  const a = await phone(server);
  const bank = a.tasks.createTask({ title: 'Call the bank', dueDate: TODAY, dueTime: '11:00' });
  await a.sendMessage('friday', { about: bank.id });
  assert.equal(server.calls.message, 1);
  assert.equal(a.tasks.getTask(bank.id).dueDate, '2026-03-13');
  // And on the phone alone, when the server can't be reached.
  server.fail('down');
  await a.sendMessage('monday at 9', { about: bank.id });
  assert.equal(when(a.tasks.getTask(bank.id)), '2026-03-16 09:00');
});

/* ---------- The morning message ---------- */

const full = () => {
  const p = person();
  p.add({ title: 'Dentist', dueDate: TODAY, dueTime: '15:00' });
  p.add({ title: 'Standup', dueDate: TODAY, dueTime: '09:30' });
  p.add({ title: 'Write the report', dueDate: TODAY });
  p.add({ title: 'Buy bread', dueDate: TODAY });
  return p;
};
const at = (h, m = 0, day = 12) => new Date(2026, 2, day, h, m);

test('the morning message comes on a full day, before the reminders, and says what is first', () => {
  const p = full(); const tasks = p.engine.getTasks(); const settings = p.replica.settings();
  const m = morningMessage(tasks, settings, at(6));
  assert.equal(m.day, TODAY);
  assert.equal(m.at.getTime(), at(8).getTime());
  assert.equal(m.n, 4);
  assert.equal(m.first.title, 'Standup');
  // Reminders at 7: the message comes half an hour before them. Never before 5.
  assert.equal(morningMessage(tasks, { ...settings, defaultReminderTime: '07:00' }, at(6)).at.getTime(), at(6, 30).getTime());
  assert.equal(morningMessage(tasks, { ...settings, defaultReminderTime: '04:00' }, at(3)).at.getTime(), at(5).getTime());
});

test('no morning message on a light day, when it is switched off, after a plan was turned down twice, or twice for one day', () => {
  const p = full(); const tasks = p.engine.getTasks(); const settings = p.replica.settings();
  assert.equal(settings.morning, true, 'on unless switched off');
  assert.equal(morningMessage(tasks.slice(0, 2), settings, at(6)), null, 'two things with a time: nothing to plan');
  assert.equal(morningMessage(tasks, { ...settings, morning: false }, at(6)), null);
  assert.equal(morningMessage(tasks, { ...settings, plan: { day: null, no: 2 } }, at(6)), null);
  assert.equal(morningMessage(tasks, { ...settings, plan: { day: TODAY, no: 0 } }, at(6)), null, 'the plan was already asked for today');
  // After eight it is about tomorrow: what is left from today counts, a day that will be empty does not.
  const later = morningMessage(tasks, settings, at(9));
  assert.equal(later.day, TOMORROW);
  assert.equal(later.at.getTime(), at(8, 0, 13).getTime());
  assert.equal(later.first, null, 'nothing with a time on that day yet');
  assert.equal(morningMessage([], settings, at(6)), null);
});

test('the morning message can be switched off, and that is kept and synced', async () => {
  const server = createFakeServer();
  const a = await phone(server);
  for (const [title, dueTime] of [['Dentist', '15:00'], ['Write the report', null], ['Buy bread', null]]) a.tasks.createTask({ title, dueDate: TODAY, dueTime });
  assert.equal(a.morning(at(6)).n, 3);
  a.setSetting('morning', false);
  assert.equal(a.morning(at(6)), null);
  await a.sync();
  const b = await phone(server); await b.sync();
  assert.equal(b.settings().morning, false);
  assert.throws(() => checkOp({ id: 'a', kind: 'settings', rid: 'main', at: 5, set: { morning: 'yes' } }), 'the server takes only on or off');
  assert.equal(checkOp({ id: 'a', kind: 'settings', rid: 'main', at: 5, set: { morning: true } }).set.morning, true);
});
