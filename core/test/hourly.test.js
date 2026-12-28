/** A task that comes back every so many hours, and the rest of a task's form filled in by an action. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { checkActions, expandAll, createReplica, generateId, normalizeRepeat, nextSlot, repeatLabel, runMessage, LANGUAGES } from '../src/index.js';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 12, 9, 15) }); // Thursday 12 March 2026, a quarter past nine
const at = (h, m = 0, day = 12) => mock.timers.setTime(new Date(2026, 2, day, h, m).getTime());
const when = (t) => `${t.dueDate} ${t.dueTime}`;

function person(language = 'en') {
  const replica = createReplica({ language });
  let context = null;
  const run = (more) => { const r = runMessage({ replica, id: generateId(), context, ...more }); context = JSON.parse(JSON.stringify(r.context)); return r.reply; };
  return { engine: replica.engine, say: (text) => run({ text }), act: (actions, inWords = null) => run({ actions, inWords }), only() { const open = replica.engine.getTasks().filter((t) => t.status === 'pending'); assert.equal(open.length, 1, open.map((t) => t.title).join(', ')); return open[0]; } };
}

test('from 10, every 2 hours: 12, 2 pm, 4 pm, and the day after it starts again at 10', () => {
  at(9, 15);
  const { engine } = person();
  const made = engine.createTask({ title: 'Water the seedlings', dueTime: '10:00', repeat: { freq: 'hour', every: 2 } });
  assert.equal(when(made), '2026-03-12 10:00');
  assert.deepEqual([made.repeat.freq, made.repeat.every, made.repeat.first, made.repeat.last], ['hour', 2, '10:00', null]);
  assert.equal(new Date(made.reminderAt).getHours(), 10);
  const done = (h, m) => { at(h, m); const copy = engine.completeTask(made.id); return [when(engine.getTask(made.id)), copy.nextDueTime, copy.status]; };
  assert.deepEqual(done(10, 5), ['2026-03-12 12:00', '12:00', 'completed']);
  assert.deepEqual(done(12, 40), ['2026-03-12 14:00', '14:00', 'completed']);
  // Ticked off late: the time that has passed meanwhile is not where it comes back.
  assert.deepEqual(done(16, 10), ['2026-03-12 18:00', '18:00', 'completed']);
  assert.equal(new Date(engine.getTask(made.id).reminderAt).getHours(), 18);
  // Past the day's last one: tomorrow, at the first time again.
  assert.deepEqual(done(22, 30), ['2026-03-13 10:00', '10:00', 'completed']);
  assert.equal(engine.getTask(made.id).repeat.count, 4);
  // Days later it is today's next time, not a time from the days in between.
  at(15, 10, 16); engine.completeTask(made.id);
  assert.equal(when(engine.getTask(made.id)), '2026-03-16 16:00');
  at(9, 15);
});

test('an hourly task finds its first time by itself, and never starts in the past', () => {
  at(14, 20);
  const { engine } = person();
  // No time: counted from 9 in the morning, and the next of those times. On a later day: 9 itself.
  const stretch = engine.createTask({ title: 'Stretch', repeat: { freq: 'hour' } });
  assert.deepEqual([when(stretch), stretch.repeat.first], ['2026-03-12 15:00', '09:00']);
  assert.equal(when(engine.createTask({ title: 'Checks', repeat: { freq: 'hour', every: 4 } })), '2026-03-12 17:00');
  assert.equal(when(engine.createTask({ title: 'Later', dueDate: '2026-03-14', repeat: { freq: 'hour', every: 3 } })), '2026-03-14 09:00');
  // "From 10, every 2 hours", said in the afternoon: the next of those times, and 10 stays the day's first.
  const water = engine.createTask({ title: 'Water', dueTime: '10:00', repeat: { freq: 'hour', every: 2 } });
  assert.deepEqual([when(water), water.repeat.first], ['2026-03-12 16:00', '10:00']);
  // Said in the evening, the evening does not become the start of every day after.
  at(21, 20);
  const evening = engine.createTask({ title: 'Evening', repeat: { freq: 'hour', every: 2 } });
  assert.deepEqual([when(evening), evening.repeat.first], ['2026-03-12 23:00', '09:00']);
  at(23, 30);
  assert.equal(when(engine.createTask({ title: 'Night', repeat: { freq: 'hour' } })), '2026-03-13 09:00');
  at(7, 0);
  assert.equal(when(engine.createTask({ title: 'Early', repeat: { freq: 'hour', every: 2 } })), '2026-03-12 09:00');
  at(9, 15);
});

test('a last time of the day, an end, and counting from when it was done', () => {
  at(9, 15);
  const { engine } = person();
  const t = engine.createTask({ title: 'Ward round', dueDate: '2026-03-13', dueTime: '10:00', repeat: { freq: 'hour', every: 2, last: '15:00', until: '2026-03-13' } });
  const steps = [];
  at(10, 1, 13);
  for (let i = 0; i < 6 && engine.getTask(t.id).status === 'pending'; i++) { engine.completeTask(t.id); steps.push(engine.getTask(t.id).status === 'pending' ? when(engine.getTask(t.id)) : 'over'); mock.timers.tick(2 * 3_600_000); }
  assert.deepEqual(steps, ['2026-03-13 12:00', '2026-03-13 14:00', 'over']);
  // Without an end it goes on the next morning.
  at(9, 15);
  const daily = engine.createTask({ title: 'Checks', dueTime: '10:00', repeat: { freq: 'hour', every: 4, last: '18:00' } });
  at(18, 30); engine.completeTask(daily.id);
  assert.equal(when(engine.getTask(daily.id)), '2026-03-13 10:00');
  // Counted from finishing: so many hours from now.
  at(9, 15);
  const oven = engine.createTask({ title: 'Oven', dueTime: '10:00', repeat: { freq: 'hour', every: 3, from: 'completion' } });
  at(11, 20); engine.completeTask(oven.id);
  assert.equal(when(engine.getTask(oven.id)), '2026-03-12 14:20');
  at(9, 15);
});

test('a new time for an hourly task is where its day starts from then on; another day keeps the time', () => {
  at(9, 0);
  const { engine } = person();
  const t = engine.createTask({ title: 'Pills', dueTime: '10:00', repeat: { freq: 'hour', every: 4 } });
  assert.equal(engine.updateTask(t.id, { dueTime: '08:00' }).after.repeat.first, '08:00');
  const moved = engine.updateTask(t.id, { dueDate: '2026-03-14' }).after;
  assert.deepEqual([when(moved), moved.repeat.first, moved.repeat.start], ['2026-03-14 08:00', '08:00', '2026-03-14']);
  // A task that had a day and a time becomes hourly from that time.
  const plain = engine.createTask({ title: 'Report', dueDate: '2026-03-13', dueTime: '11:00' });
  const hourly = engine.updateTask(plain.id, { repeat: { freq: 'hour', every: 2 } }).after;
  assert.deepEqual([when(hourly), hourly.repeat.first], ['2026-03-13 11:00', '11:00']);
  at(9, 15);
});

test('what an hourly rule may be, and what it is called', () => {
  assert.equal(normalizeRepeat({ freq: 'hour', every: 23 }).ok, true);
  for (const bad of [{ freq: 'hour', every: 24 }, { freq: 'hour', every: 0 }, { freq: 'minute' }]) assert.equal(normalizeRepeat(bad).ok, false, JSON.stringify(bad));
  // A last time before the first one would leave no time at all: it is dropped.
  assert.equal(normalizeRepeat({ freq: 'hour', first: '10:00', last: '08:00' }).value.last, null);
  assert.deepEqual(nextSlot({ every: 2, first: '10:00', last: '18:00' }, '2026-03-12', '16:00'), { date: '2026-03-12', time: '18:00' });
  assert.deepEqual(nextSlot({ every: 2, first: '10:00', last: '18:00' }, '2026-03-12', '18:00'), { date: '2026-03-13', time: '10:00' });
  assert.deepEqual(nextSlot({ every: 5, first: '09:30' }, '2026-03-31', '19:30'), { date: '2026-04-01', time: '09:30' });
  const rule = (more) => normalizeRepeat({ freq: 'hour', first: '10:00', start: '2026-03-12', ...more }).value;
  assert.equal(repeatLabel(rule({ every: 2 }), 'en'), 'Every 2 hours');
  assert.equal(repeatLabel(rule({}), 'en'), 'Every hour');
  assert.equal(repeatLabel(rule({ every: 2 }), 'en', { short: true }), 'Every 2 hours');
  assert.match(repeatLabel(rule({ every: 2, last: '18:00' }), 'en'), /^Every 2 hours, last at 6:00/);
  assert.equal(repeatLabel(rule({ every: 2 }), 'de'), 'Alle 2 Stunden');
  assert.equal(repeatLabel(rule({}), 'es'), 'Cada hora');
  // Every language has its own words for it.
  for (const lang of LANGUAGES) for (const r of [rule({}), rule({ every: 3 }), rule({ every: 3, last: '18:00' }), rule({ every: 2, from: 'completion' })]) {
    const label = repeatLabel(r, lang);
    assert.ok(label && !/repeat\.|undefined|\{/.test(label), `${lang}: ${label}`);
  }
});

test('the rules: “every two hours”, “hourly”, and hours that are really days', () => {
  at(15, 10);
  const cases = [
    ['remind me to stretch my back every two hours', 'Stretch my back', '2026-03-12 17:00', 'hour', 2],
    ['check on grandpa every 2 hours from 10am tomorrow', 'Check on grandpa', '2026-03-13 10:00', 'hour', 2],
    ['drink water hourly', 'Drink water', '2026-03-12 16:00', 'hour', 1],
    ['take pills every 6 hours', 'Take pills', '2026-03-12 21:00', 'hour', 6],
    ['backup every 48 hours', 'Backup', '2026-03-12 null', 'day', 2],
  ];
  for (const [text, title, date, freq, every] of cases) {
    const p = person(); const reply = p.say(text); const t = p.only();
    assert.deepEqual([t.title, when(t), t.repeat.freq, t.repeat.every], [title, date, freq, every], `${text} → ${reply.text}`);
  }
  const p = person(); assert.match(p.say('stretch every two hours at 4pm').text, /repeats every 2 hours/);
  // Done once, it comes back two hours on, and the reply says when.
  assert.match(p.say('I did the stretch').text, /6:00/);
  assert.equal(when(p.only()), '2026-03-12 18:00');
  at(9, 15);
});

test('an action fills in the rest of the form, for a new task and for one that is there', () => {
  at(9, 15);
  const p = person();
  const reply = p.act([{ do: 'add', title: 'Give Bella her eye drops', date: '2026-03-13', time: '10:00', repeat: { freq: 'hour', every: 2, last: '18:00', until: '2026-03-13' }, notes: 'Two drops in each eye', priority: 'high', category: 'Pets', remind: 15, alarm: true, again: 10 }]);
  const t = p.only();
  assert.deepEqual([when(t), t.description, t.priority, t.category, t.reminderEnabled, t.reminderOffset, t.alarmSound, t.alertRepeat], ['2026-03-13 10:00', 'Two drops in each eye', 'high', 'Pets', true, 15, true, 10]);
  assert.deepEqual([t.repeat.freq, t.repeat.every, t.repeat.first, t.repeat.last, t.repeat.until], ['hour', 2, '10:00', '18:00', '2026-03-13']);
  assert.equal(new Date(t.reminderAt).getMinutes(), 45);
  assert.match(reply.log[0].detail, /Every 2 hours.*High/);
  // Settings of a task that is there. No reminder at all switches the alarm off with it.
  const set = p.act([{ do: 'set', id: t.id, priority: 'low', remind: false, notes: 'Left eye only from Friday' }]);
  const after = p.only();
  assert.deepEqual([after.priority, after.reminderEnabled, after.alarmSound, after.alertRepeat, after.description], ['low', false, false, 0, 'Left eye only from Friday']);
  assert.deepEqual(set.log.map((e) => e.type), ['UPDATED']);
  p.say('undo');
  assert.deepEqual([p.only().priority, p.only().reminderEnabled], ['high', true]);
  // Another rhythm keeps the time the day starts at, wherever the task is in its day.
  at(12, 30, 13); p.engine.completeTask(t.id);
  assert.equal(when(p.only()), '2026-03-13 14:00');
  p.act([{ do: 'repeat', id: t.id, repeat: { freq: 'hour', every: 3 } }]);
  assert.deepEqual([p.only().repeat.every, p.only().repeat.first], [3, '10:00']);
  // Without a day and a time an hourly task counts from the morning and starts at its next time.
  at(14, 20, 12);
  const q = person(); q.act([{ do: 'add', title: 'Stretch', repeat: { freq: 'hour', every: 1 } }]);
  assert.equal(when(q.only()), '2026-03-12 15:00');
  at(9, 15);
});

test('a task that is there becomes hourly from a new day and time in one go, and is shown once', () => {
  at(11, 16);
  const p = person();
  p.act([{ do: 'add', title: 'Turn the patience in bed 4', date: '2026-03-12', time: '10:00', repeat: { freq: 'hour', every: 2 } }]);
  const id = p.only().id;
  // One action: the rhythm, and the day and time it starts at.
  const one = p.act([{ do: 'repeat', id, repeat: { freq: 'hour', every: 2, last: '18:00', until: '2026-03-13' }, date: '2026-03-13', time: '09:00' }, { do: 'rename', id, title: 'turn the patient in bed 4' }], 'Bed 4 is set for tomorrow, every two hours from 9 to 6.');
  assert.deepEqual([when(p.only()), p.only().repeat.first, p.only().repeat.last, p.only().title], ['2026-03-13 09:00', '09:00', '18:00', 'Turn the patient in bed 4']);
  // Renamed and made to repeat: still one entry for the task, as it is now.
  assert.deepEqual(one.log.map((e) => [e.type, e.title]), [['UPDATED', 'Turn the patient in bed 4']]);
  assert.match(one.log[0].detail, /9:00.*Every 2 hours, last at 6:00/);
  assert.equal(one.text, 'Bed 4 is set for tomorrow, every two hours from 9 to 6.');
  // It was to end on the 13th: moved a day on, it ends a day later, where it would otherwise have no day left.
  p.act([{ do: 'move', id, date: '2026-03-14' }]);
  assert.deepEqual([when(p.only()), p.only().repeat.until], ['2026-03-14 09:00', '2026-03-14']);
  // The older way, a move next to a repeat, ends up the same and is shown once too.
  const two = p.act([{ do: 'move', id, date: '2026-03-15', time: '10:00' }, { do: 'repeat', id, repeat: { freq: 'hour', every: 3 } }]);
  assert.deepEqual([when(p.only()), p.only().repeat.every, two.log.length, two.log[0].type], ['2026-03-15 10:00', 3, 1, 'UPDATED']);
  assert.match(two.log[0].detail, /10:00.*Every 3 hours/);
  p.say('undo');
  assert.deepEqual([when(p.only()), p.only().repeat.every], ['2026-03-14 09:00', 2]);
  at(9, 15);
});

test('a time without a day is the next time it comes', () => {
  at(21, 40);
  const p = person();
  p.act([{ do: 'add', title: 'Pay the electricity bill', time: '06:00' }, { do: 'add', title: 'Lock the back door', time: '22:30' }]);
  const due = Object.fromEntries(p.engine.getTasks().map((t) => [t.title, when(t)]));
  assert.deepEqual(due, { 'Pay the electricity bill': '2026-03-13 06:00', 'Lock the back door': '2026-03-12 22:30' });
  at(9, 15);
});

test('everything marked as done at once: counted in one line, and a task that repeats is said to be back', () => {
  at(9, 15);
  const p = person();
  p.act([{ do: 'add', title: 'Pay the rent' }, { do: 'add', title: 'Post the parcel' }, { do: 'add', title: 'Water the garden', time: '19:00', repeat: { freq: 'day' } }]);
  const ids = p.engine.getTasks().map((t) => t.id);
  const all = p.act(ids.map((id) => ({ do: 'done', id })));
  const lines = all.text.split('\n');
  assert.equal(lines[0], 'Done. Changes made: 3');
  // The one that repeats is open again, for tomorrow, and the reply says why it is still there.
  assert.equal(lines.length, 2); assert.match(lines[1], /Water the garden/);
  assert.deepEqual(p.engine.getTasks().filter((t) => t.status === 'pending').map((t) => [t.title, when(t)]), [['Water the garden', '2026-03-13 19:00']]);
  at(9, 15);
});

test('“all” of a group is picked by code from the whole list: by day, by category, finished or open, with exceptions', () => {
  at(9, 15);
  const p = person();
  p.act([
    { do: 'add', title: 'Pay the rent', date: '2026-03-12', category: 'Home' }, { do: 'add', title: 'Post the parcel', date: '2026-03-12' },
    { do: 'add', title: 'Call the bank', date: '2026-03-10' }, { do: 'add', title: 'Team retro', date: '2026-03-13', category: 'Work' },
    { do: 'add', title: 'Sort the garage' }, { do: 'add', title: 'Invoice Kemal', date: '2026-03-12', category: 'Work' },
  ]);
  const all = p.engine.getTasks(); const id = (title) => all.find((t) => t.title === title).id;
  const pick = (a) => expandAll([{ do: 'all', ...a }], p.engine.getTasks(), new Date()).map((x) => (x.id ? p.engine.getTask(x.id).title : x.why)).sort();
  assert.deepEqual(pick({ change: 'done' }), ['Call the bank', 'Invoice Kemal', 'Pay the rent', 'Post the parcel', 'Sort the garage', 'Team retro']);
  assert.deepEqual(pick({ change: 'done', day: '2026-03-12' }), ['Invoice Kemal', 'Pay the rent', 'Post the parcel']);
  assert.deepEqual(pick({ change: 'done', day: 'before' }), ['Call the bank']);
  assert.deepEqual(pick({ change: 'done', day: 'none' }), ['Sort the garage']);
  assert.deepEqual(pick({ change: 'done', inCategory: 'work' }), ['Invoice Kemal', 'Team retro']);
  assert.deepEqual(pick({ change: 'done', day: '2026-03-12', except: [id('Pay the rent')] }), ['Invoice Kemal', 'Post the parcel']);
  assert.deepEqual(pick({ change: 'done', day: '2026-03-20' }), ['empty']);
  // A move or a setting goes along to every task picked.
  assert.deepEqual(expandAll([{ do: 'all', change: 'move', day: '2026-03-12', inCategory: 'Home', date: '2026-03-13', time: null }], p.engine.getTasks()), [{ do: 'move', id: id('Pay the rent'), date: '2026-03-13', time: null }]);
  assert.deepEqual(expandAll([{ do: 'all', change: 'set', inCategory: 'Work', priority: 'high', category: 'Clients' }], p.engine.getTasks()).map((x) => [x.priority, x.category]), [['high', 'Clients'], ['high', 'Clients']]);
  // Carried out: every one, and the finished ones can be reopened as a group.
  p.act([{ do: 'all', change: 'done' }]);
  assert.equal(p.engine.getTasks().filter((t) => t.status === 'pending').length, 0);
  assert.deepEqual(pick({ change: 'reopen' }).length, 6);
  // Nothing in a group: said so, and a model's sentence claiming otherwise is not shown.
  const none = p.act([{ do: 'all', change: 'done', among: 'open' }], 'All done!');
  assert.equal(none.text, 'There is nothing to change.');
  // A group with a change that isn't one is refused like any wrong action.
  assert.throws(() => checkActions(expandAll([{ do: 'all', change: 'explode' }], []), []), /^Error: action:/);
  at(9, 15);
});

test('only values a form could hold are accepted', () => {
  const ids = ['a'];
  for (const good of [
    [{ do: 'add', title: 'x', notes: 'n', priority: 'low', category: 'Home', remind: 0, alarm: false, again: 0 }],
    [{ do: 'add', title: 'x', remind: false }], [{ do: 'set', id: 'a', priority: 'high' }], [{ do: 'set', id: 'a', remind: 1440 }],
    [{ do: 'add', title: 'x', repeat: { freq: 'hour', every: 2, last: '18:00', until: '2026-03-20', limit: 5 } }],
    [{ do: 'repeat', id: 'a', repeat: { freq: 'day', until: '2026-04-01' } }],
    // null is "not said": the same as leaving the key out.
    [{ do: 'add', title: 'x', notes: null, priority: null, category: null, remind: null, alarm: null, again: null }],
  ]) assert.doesNotThrow(() => checkActions(good, ids), JSON.stringify(good));
  assert.deepEqual(checkActions([{ do: 'add', title: 'x', notes: null, priority: null, remind: null }], ids), [{ do: 'add', title: 'x', date: null, time: null, repeat: null }]);
  for (const bad of [
    [{ do: 'add', title: 'x', priority: 'urgent' }], [{ do: 'add', title: 'x', remind: 'soon' }], [{ do: 'add', title: 'x', remind: -1 }], [{ do: 'add', title: 'x', remind: 99999 }],
    [{ do: 'add', title: 'x', alarm: 'yes' }], [{ do: 'add', title: 'x', again: 500 }], [{ do: 'add', title: 'x', notes: 5 }],
    [{ do: 'set', id: 'a' }], [{ do: 'set', id: 'nope', priority: 'high' }], [{ do: 'set', id: 'a', title: 'only a title' }],
    [{ do: 'add', title: 'x', repeat: { freq: 'hour', every: 24 } }], [{ do: 'add', title: 'x', repeat: { freq: 'hour', last: '25:00' } }], [{ do: 'add', title: 'x', repeat: { freq: 'day', last: '18:00' } }],
    [{ do: 'add', title: 'x', repeat: { freq: 'day', until: 'soon' } }],
  ]) assert.throws(() => checkActions(bad, ids), /^Error: action:/, JSON.stringify(bad));
});

test('a model’s own reply stands when everything it listed was done; otherwise the app says what happened', () => {
  at(9, 15);
  const p = person();
  const words = 'The seedlings get water tomorrow, every two hours from 10.';
  assert.equal(p.act([{ do: 'add', title: 'Water the seedlings', date: '2026-03-13', time: '10:00', repeat: { freq: 'hour', every: 2 } }], words).text, words);
  // The same thing twice: it is on the list already, so the sentence would not be true.
  assert.equal(p.act([{ do: 'add', title: 'Buy milk' }], 'Milk is on your list.').text, 'Milk is on your list.');
  const again = p.act([{ do: 'add', title: 'Buy milk' }], 'I added milk again.');
  assert.match(again.text, /already on your list/);
  // Done, and wanted again: that is a new task, and the sentence is true.
  assert.doesNotMatch(p.act([{ do: 'done', id: p.engine.getTasks().find((t) => t.title === 'Buy milk').id }, { do: 'add', title: 'Buy milk' }], 'Milk is done, and on the list again.').text, /already/);
  // One line, of a length that fits the top of a phone; anything that is not text is not a reply.
  const long = p.act([{ do: 'add', title: 'Buy eggs' }], `Done.\n\n${'Very long. '.repeat(60)}`);
  assert.ok(long.text.length <= 280 && !long.text.includes('\n'));
  assert.equal(p.act([{ do: 'add', title: 'Buy bread' }], { not: 'text' }).text, 'Added “Buy bread”.');
  assert.equal(p.act([{ do: 'none', why: 'talk' }], 'You’re welcome.').text, 'You’re welcome.');
  // Without words of its own, several changes are counted in one line: each is a card under the reply.
  const q = person();
  const many = q.act([{ do: 'add', title: 'buy milk' }, { do: 'add', title: 'Call the bank' }, { do: 'add', title: 'élan vital lesen' }]);
  assert.equal(many.text, 'Added 3 tasks.'); assert.equal(many.log.length, 3);
  // A title starts with a capital, whatever the model wrote.
  assert.deepEqual(many.log.map((e) => e.title), ['Buy milk', 'Call the bank', 'Élan vital lesen']);
  const id = q.engine.getTasks().find((t) => t.title === 'Buy milk').id;
  assert.equal(q.act([{ do: 'done', id }, { do: 'add', title: 'Water the plants' }]).text, 'Done. Changes made: 2');
});
