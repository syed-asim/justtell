/** Managing tasks by telling the assistant what happened, in every language. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplica, LANGUAGES, MAX_CONTEXT, runMessage, translate, undoableReply } from '../src/index.js';
import { REPORTS } from './report-cases.js';

const EN = REPORTS.en;

/** A person with the five tasks of a language. `state()` gives "1d 4p +New task". */
function person(code, { titles, stages } = {}) {
  const set = REPORTS[code];
  const replica = createReplica({ language: code === 'roman' ? 'ur' : code });
  const [review, waiting] = (stages || set.stages).map((name) => replica.engine.addStage(name));
  const ids = (titles || set.tasks).map((title) => replica.engine.createTask({ title }).id);
  replica.capture();
  let context = null; let n = 0;
  const p = {
    set, replica, ids, review, waiting, engine: replica.engine,
    say(text) { const r = runMessage({ replica, id: `m${n++}`, text, context }); context = JSON.parse(JSON.stringify(r.context)); p.context = context; return r.reply; },
    state() {
      const out = [];
      ids.forEach((id, i) => {
        const task = replica.engine.getTask(id);
        const mark = !task ? 'x' : task.status === 'completed' ? 'd' : task.stage === 'in_progress' ? 'p' : task.stage === review?.id ? 'r' : task.stage === waiting?.id ? 'w' : '';
        if (mark) out.push(`${i + 1}${mark}`);
      });
      for (const task of replica.engine.getTasks()) if (!ids.includes(task.id)) out.push(`+${task.title}`);
      return out.sort().join(' ') || '-';
    },
  };
  return p;
}
const sorted = (want) => [...want.matchAll(/\d[a-z]|\+.+?(?= \d[a-z]|$)|-/g)].map((m) => m[0]).sort().join(' ');

for (const [code, set] of Object.entries(REPORTS)) {
  test(`${code}: what happened to a task, and undo`, () => {
    for (const [text, want] of set.say) {
      const p = person(code);
      const { text: answer } = p.say(text);
      assert.equal(p.state(), sorted(want), `${text} → ${answer}`);
      p.say(set.undo);
      assert.equal(p.state(), '-', `${text} → ${set.undo}`);
    }
  });

  test(`${code}: a list, "the second one", everything in a stage, everything except`, () => {
    let p = person(code);
    p.say(set.list);
    p.say(set.second[0]);
    assert.equal(p.state(), set.second[1]);

    p = person(code);
    for (const i of [0, 3]) p.engine.setTaskStage(p.ids[i], p.review.id);
    p.replica.capture();
    p.say(set.bulk[0]);
    assert.equal(p.state(), '1d 4d', set.bulk[0]);

    p = person(code);
    p.say(set.but);
    assert.equal(p.state(), '-', 'asks first');
    p.say(set.yes);
    assert.equal(p.state(), '1d 3d 4d 5d', set.but);

    p = person(code);
    p.say(set.but);
    p.say(set.no);
    assert.equal(p.state(), '-', set.no);
  });

  test(`${code}: a question changes nothing; "done" is about the task before`, () => {
    let p = person(code);
    const { queries } = p.say(set.ask);
    assert.equal(p.state(), '-', set.ask);
    assert.deepEqual(queries.flatMap((q) => q.ids), [p.ids[0]], `${set.ask} shows the task`);

    p = person(code);
    p.say(set.then[0]);
    assert.equal(p.state(), '1p', set.then[0]);
    p.say(set.then[1]);
    assert.equal(p.state(), '1d', set.then[1]);
  });
}

for (const code of LANGUAGES.map((l) => l.code || l.id || l)) {
  test(`${code}: the app's undo button and its examples work`, () => {
    const p = person(code);
    p.say(translate(code, 'ex.done', { title: p.set.tasks[0] }));
    assert.equal(p.state(), '1d', translate(code, 'ex.done', { title: p.set.tasks[0] }));
    p.say(translate(code, 'undo'));
    assert.equal(p.state(), '-', translate(code, 'undo'));
    p.say(translate(code, 'ex.doing', { title: p.set.tasks[1] }));
    assert.equal(p.state(), '2p', translate(code, 'ex.doing', { title: p.set.tasks[1] }));
  });
}

/* ---------- More of it in English ---------- */

/** "a >> b" are messages after each other; the state is the one at the end. */
const CASES = [
  // Spoken: no punctuation, fillers, everything at once
  ['ok so I finished the report and I started on the kitchen tap and Ana is still waiting and tomorrow I need to buy bread', '1d 4p 3w +Buy bread'],
  ["today I finished the report I called Ana and I'm working on the kitchen tap right now", '1d 3d 4p'],
  ["um yeah the report is done and uh the milk I bought that too and I'm gonna call Bob tomorrow morning", '1d 2d +Call Bob'],
  ["So I finished the report and the tap is almost done but I haven't called Ana yet and also I need to email Bob on Friday at 3pm", '1d 4p +Email Bob'],
  ['The report is done, delete the milk, and remind me to call Bob on Monday at 9', '1d 2x +Call Bob'],
  ['I finished with the report and moved on to the tap', '1d 4p'],
  ['the report I finished it', '1d'],
  ['I did the report and the tap but not the milk', '1d 4d'],
  // One verb for several
  ['Mark the report and the tap as done', '1d 4d'], ['The report, the milk and the tap are all done', '1d 2d 4d'], ['The report is done, the tap too', '1d 4d'], ['Delete the report and the milk', '1x 2x'],
  // Short forms and typing mistakes
  ['Milk: done', '2d'], ['✅ report', '1d'], ['report ✅', '1d'], ['im done with the report', '1d'], ['THE REPORT IS DONE!!!', '1d'], ['Got the milk', '2d'], ['the reprot is done', '-'], ['the reprot is done >> yes', '1d'],
  // Stages
  ['The report needs review', '1r'], ['update the report to in progress', '1p'], ['change the report status to in review', '1r'], ['the report is 50% done', '1p'], ['the report is 100% done', '1d'], ['pause the report', '-'], ['start the report', '1p'],
  ['Add a task: write the tests, in progress', '+Write the tests'],
  // The conversation goes on
  ["I'm working on the report >> it's in review now", '1r'], ["I'm working on the report >> it is done >> actually it is not done", '-'], ['the report is done >> move it to review', '1r'],
  ['show my tasks >> the first two are done', '1d 2d'], ['show my tasks >> the first and the third are done', '1d 3d'], ['show my tasks >> 1 and 3 are done', '1d 3d'], ['show my tasks >> delete the last one', '5x'],
  ['I finished everything', '-'], ['I finished everything >> yes', '1d 2d 3d 4d 5d'], ['move everything to review >> yes', '1r 2r 3r 4r 5r'], ['move everything to review >> no', '-'],
  // Never the wrong task
  ['I finished the annual budget', '-'], ['I bought eggs', '-'], ['I called Bob', '-'], ['I paid the rent', '-'], ['We ran out of milk', '-'], ['done', '-'], ['I am done', '-'], ['move everything in review and waiting to done', '-'],
  // Something new, though it looks like a report
  ['Check if the report is done', '+Check if the report is done'], ['Get the car done', '+Get the car done'], ['Wash the car and clean the house', '+Wash the car and clean the house'], ['Buy milk, eggs and bread', '+Buy milk, eggs and bread'],
  ['buy milk and call the number I wrote down', '+Buy milk and call the number I wrote down'], ['Send Ana the finished report on Friday', '+Send Ana the finished report'], ['Call Ana about the report tomorrow', '+Call Ana about the report'],
  // Asking
  ['how is the report going?', '-'], ['did I finish the report', '-'], ['the report is done?', '-'], ['what have I got in progress', '-'], ['show the board', '-'],
];
for (const [text, want] of CASES) {
  test(`en: ${text}`, () => {
    const p = person('en');
    const replies = text.split(' >> ').map((part) => p.say(part).text);
    assert.equal(p.state(), sorted(want), replies.join('\n>> '));
  });
}

test('dates by report: "the report moved to Friday", one verb for two tasks', () => {
  const p = person('en');
  const due = (i) => new Date(`${p.engine.getTask(p.ids[i]).dueDate}T12:00`).getDay();
  p.say('The report moved to Friday');
  assert.equal(due(0), 5);
  p.say('Move the report to Tuesday and the tap to Monday');
  assert.deepEqual([due(0), due(3)], [2, 1]);
  p.say('undo');
  assert.equal(due(0), 5);
  assert.equal(p.engine.getTask(p.ids[3]).dueDate, null);
});

test('two tasks that fit: it asks, and changes nothing before the answer', () => {
  const p = person('en', { titles: ['Work report', 'Home report', 'Call Ana', 'Call Ana about the trip', 'x'] });
  assert.match(p.say('I finished the report').text, /Which one/);
  assert.equal(p.state(), '-');
  p.say('the second one');
  assert.equal(p.state(), '2d');
  p.say('I called Ana');
  assert.equal(p.state(), '2d 3d');
});

test('several questions are asked one after the other', () => {
  const p = person('en', { titles: ['Work report', 'Home report', 'Call Ana', 'Fix the tap', 'x'] });
  p.say("The report is done and I'm working on the presentation");
  assert.equal(p.state(), '-');
  const next = p.say('the first one');
  assert.match(next.text, /presentation/i);
  p.say('yes');
  assert.equal(p.state(), sorted('1d +Presentation'));
});

test('a stage that does not exist is offered, not guessed', () => {
  const p = person('en');
  assert.match(p.say('The report is blocked').text, /“Blocked”.*add/i);
  assert.equal(p.engine.getStages().length, 5);
  p.say('yes');
  const blocked = p.engine.getStages().find((s) => s.name === 'Blocked');
  assert.equal(p.engine.getTask(p.ids[0]).stage, blocked.id);
  p.say('undo');
  assert.equal(p.engine.getTask(p.ids[0]).stage, 'todo');
  assert.equal(p.engine.getStages().some((s) => s.name === 'Blocked'), false);
});

test('undo goes back step by step, and leaves later changes by hand alone', () => {
  const p = person('en');
  p.say("I'm working on the report"); p.say('it is in review'); p.say('done');
  assert.equal(p.state(), '1d');
  p.say('undo'); assert.equal(p.state(), '1r');
  p.say('undo'); assert.equal(p.state(), '1p');
  p.say('undo'); assert.equal(p.state(), '-');
  assert.match(p.say('undo').text, /nothing to undo/i);

  p.say('The report and the milk are done');
  p.engine.setTaskStage(p.ids[1], 'in_progress'); p.replica.capture();
  p.say('undo');
  assert.equal(p.state(), '2p', 'the milk was changed by hand afterwards');
});

test('undo takes back new tasks, deleted tasks, and a new title', () => {
  const p = person('en');
  const reply = p.say('Remind me to buy bread tomorrow at 5pm');
  assert.equal(undoableReply(p.context), reply.id);
  assert.equal(p.say('undo').log[0].type, 'DELETED');
  assert.equal(undoableReply(p.context), null);
  p.say('delete the report'); assert.equal(p.say('undo').log[0].type, 'RESTORED');
  p.say('rename the report to Yearly report');
  assert.equal(p.engine.getTask(p.ids[0]).title, 'Yearly report');
  p.say('undo');
  assert.equal(p.engine.getTask(p.ids[0]).title, 'Write the report');
  assert.equal(p.state(), '-');
});

test('a context from somewhere else cannot do harm', () => {
  const p = person('en');
  for (const undo of [[{ reply: 'x', changes: [{ kind: 'task', rid: p.ids[0], at: 0, set: { text: { title: 5 } } }, null, 7, { kind: 'message', rid: 'x', made: true }] }], 'x', [null], [{ changes: { a: 1 } }]]) {
    const r = runMessage({ replica: p.replica, id: 'evil', text: 'undo', context: { undo, shown: [1, null, 'x'], queue: [1], pending: null, lastTaskId: 'nope' } });
    assert.ok(r.reply.text);
  }
  assert.equal(p.state(), '-');
});

test('only the verb: asks which task is meant, and adds nothing', () => {
  const say = (titles, lines) => { const p = person('en', { titles }); const text = lines.map((l) => p.say(l).text).at(-1); const mine = p.engine.getTasks(); return { text, titles: mine.map((t) => t.title).sort(), done: mine.filter((t) => t.status === 'completed').map((t) => t.title) }; };
  const two = ['Phone Sam', 'Phone the bank'];
  assert.deepEqual(say(two, ['I phoned']).done, []);
  assert.deepEqual(say(two, ['I phoned']).titles, two);
  assert.deepEqual(say(two, ['I phoned', 'Sam']).done, ['Phone Sam']);
  assert.deepEqual(say(['Phone Sam'], ['I phoned them']).done, []);
  assert.deepEqual(say(['Phone Sam'], ['I phoned them', 'yes']).done, ['Phone Sam']);
  assert.deepEqual(say(['Water the plants'], ['I phoned']).titles, ['Water the plants']);
});

test('the same on the phone and on the server', () => {
  const base = person('en');
  const run = () => { const replica = createReplica({ language: 'en' }); replica.load(base.replica.records()); return runMessage({ replica, id: 'same', text: 'I finished the report, create a stage called Later, and I need to buy bread tomorrow' }); };
  const essence = (r) => r.ops.map((o) => [o.kind, o.rid, Object.keys(o.set).sort()]);
  const [a, b] = [run(), run()];
  assert.equal(a.ops.length > 3, true);
  assert.deepEqual(essence(a), essence(b));
});

test('a change to very many tasks: honest number, a reply that can be stored, undo in one go', () => {
  const p = person('en');
  for (let i = 0; i < 260; i++) p.engine.createTask({ title: `Task number ${i} with quite a long name, as people write them when they are in a hurry` });
  p.replica.capture();
  assert.match(p.say('everything is done').text, /200/);
  const reply = p.say('yes');
  assert.match(reply.text, /200/);
  assert.equal(p.engine.getTasks().filter((t) => t.status === 'completed').length, 200);
  assert.ok(JSON.stringify(p.context).length < MAX_CONTEXT);
  assert.ok(Buffer.byteLength(JSON.stringify(reply.log)) < 20_000);
  p.say('undo');
  assert.equal(p.engine.getTasks().filter((t) => t.status === 'completed').length, 0);
});

test('fast enough with many tasks and a long message', () => {
  const p = person('en');
  for (let i = 0; i < 1000; i++) p.engine.createTask({ title: `Order part ${i} for the ${['engine', 'garden', 'office', 'kitchen'][i % 4]} from supplier ${i % 37}` });
  p.replica.capture();
  const long = Array.from({ length: 30 }, (_, i) => `I ordered part ${i} from supplier ${i}`).join(', and then ').slice(0, 1000);
  const start = performance.now();
  p.say(long);
  p.say('I finished the report and the tap is in progress');
  const took = performance.now() - start;
  assert.equal(p.state().includes('1d') && p.state().includes('4p'), true);
  assert.ok(took < 3000, `took ${Math.round(took)} ms`);
});
