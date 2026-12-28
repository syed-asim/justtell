/**
 * The model behind the assistant. No real provider is called here: the tests stand in for
 * one, at the level of the HTTP request each provider would receive.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApi, generateId, toDateKey, addDays, userMessage, type Api, type Context } from '@justtell/core';
import { createApp } from '../src/app.ts';
import { wordCount } from '../src/assistant.ts';
import { AiFailure, createInterpreter, refFor, type Answer, type Interpreter, type Question } from '../src/ai/index.ts';
import { ANSWER_SCHEMA, SYSTEM, SYSTEM_PLAN, SYSTEM_SICK, daysFrom, fillName, firstObject, readAnswer } from '../src/ai/prompt.ts';
import { DEFAULT_CLAUDE_MODEL, readConfig, type AiConfig, type Config } from '../src/config.ts';
import { connectEmbedded, migrate, type Db } from '../src/db.ts';

const SECRET_KEY = 'test-key-THIS-MUST-NEVER-LEAVE-THE-SERVER';
const ai = (more: Partial<AiConfig> = {}): AiConfig => ({ provider: 'openai', model: 'some-model', key: SECRET_KEY, baseUrl: null, timeout: 2000, perDay: 300, vision: true, longFrom: 0, effort: null, ...more });

/* ---------- settings ---------- */

test('settings: off unless asked for, and each provider says what it needs', () => {
  assert.equal(readConfig({}).ai, null);
  for (const off of ['', 'none', 'off', ' None ']) assert.equal(readConfig({ AI_PROVIDER: off }).ai, null);
  assert.deepEqual(readConfig({ AI_PROVIDER: 'anthropic' }).ai, { provider: 'anthropic', model: DEFAULT_CLAUDE_MODEL, key: null, baseUrl: null, timeout: 20_000, perDay: 300, vision: true, longFrom: 0, effort: null });
  assert.equal(readConfig({ AI_PROVIDER: 'anthropic', AI_MODEL: 'claude-haiku-5-5', AI_API_KEY: 'k' }).ai?.model, 'claude-haiku-5-5');
  assert.deepEqual(readConfig({ AI_PROVIDER: 'OpenAI', AI_MODEL: 'm', AI_API_KEY: 'k', AI_TIMEOUT_MS: '5000', AI_PER_DAY: '50' }).ai, { provider: 'openai', model: 'm', key: 'k', baseUrl: null, timeout: 5000, perDay: 50, vision: true, longFrom: 0, effort: null });
  assert.deepEqual(readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'llama', AI_BASE_URL: 'http://localhost:11434/v1' }).ai, { provider: 'local', model: 'llama', key: null, baseUrl: 'http://localhost:11434/v1', timeout: 20_000, perDay: 300, vision: false, longFrom: 0, effort: null });
  assert.throws(() => readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm' }), /AI_API_KEY is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'openai', AI_API_KEY: 'k' }), /AI_MODEL is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm' }), /AI_BASE_URL is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_BASE_URL: 'localhost:1234' }), /AI_BASE_URL must start with/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'gemini' }), /AI_PROVIDER must be/);
  // Long messages go to the model only on a server that says from how many words on.
  assert.equal(readConfig({ AI_PROVIDER: 'anthropic', AI_LONG_WORDS: '12' }).ai?.longFrom, 12);
  assert.equal(readConfig({ AI_PROVIDER: 'anthropic', AI_LONG_WORDS: '0' }).ai?.longFrom, 0);
  assert.throws(() => readConfig({ AI_PROVIDER: 'anthropic', AI_LONG_WORDS: 'yes' }), /AI_LONG_WORDS must be/);
  // How hard the model thinks: one word, handed on as it is.
  assert.equal(readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm', AI_API_KEY: 'k', AI_EFFORT: ' Low ' }).ai?.effort, 'low');
  assert.throws(() => readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm', AI_API_KEY: 'k', AI_EFFORT: 'very hard!' }), /AI_EFFORT must be/);
  // A problem with the settings never repeats the key.
  try { readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_API_KEY: SECRET_KEY }); assert.fail(); } catch (e: any) { assert.ok(!e.message.includes(SECRET_KEY)); }
});

/* ---------- reading a model's answer ---------- */

test('a model’s answer: refs become task ids, and anything odd is left for the check to refuse', () => {
  const ids = new Map([['t1', 'id-one'], ['t2', 'id-two']]);
  assert.deepEqual(readAnswer({ actions: [{ do: 'done', task: 't2', title: null, date: null, time: null, repeat: null, why: null }] }, ids), { actions: [{ do: 'done', id: 'id-two' }] });
  assert.deepEqual(readAnswer({ actions: [{ do: 'add', task: null, title: 'Gym', date: '2026-03-13', time: '07:00', repeat: { freq: 'week', every: null, days: [1, 3] }, why: null }] }, ids), { actions: [{ do: 'add', title: 'Gym', date: '2026-03-13', time: '07:00', repeat: { freq: 'week', days: [1, 3] } }] });
  assert.deepEqual(readAnswer({ actions: [{ do: 'delete', task: 't9' }] }, ids), { actions: [{ do: 'delete', id: '' }] });
  assert.deepEqual(readAnswer({ actions: [{ do: 'delete', task: 'id-one' }] }, ids), { actions: [{ do: 'delete', id: '' }] }, 'a real id is not a ref');
  for (const bad of [null, 'text', [], {}, { actions: 'x' }, { actions: [] }]) assert.equal(readAnswer(bad, ids), null);
  // A message for the person to send, and the one sentence of a proposal.
  assert.deepEqual(readAnswer({ actions: [{ do: 'draft', task: 't1', text: 'Hello, this is {name}.' }, { do: 'add', title: 'Message the landlord', text: 'Hello' }, { do: 'done', task: 't2', text: 'ignored' }, { do: 'draft', task: 't2', text: '  ' }], say: ' Only the dentist needs a message. ' }, ids),
    { actions: [{ do: 'draft', id: 'id-one', text: 'Hello, this is {name}.' }, { do: 'add', title: 'Message the landlord', draft: 'Hello' }, { do: 'done', id: 'id-two' }, { do: 'draft', id: 'id-two' }], say: ' Only the dentist needs a message. ' });
  assert.equal(readAnswer({ actions: [{ do: 'none', why: 'talk' }], say: 42 }, ids)!.say, undefined);
  // The name is put in on the server; without one the sentence is left to stand without it.
  assert.deepEqual(fillName({ actions: [{ do: 'draft', id: 'a', text: 'Hello, this is {name}. Thanks, {NAME}' }, { do: 'add', title: 'x', draft: 'From {name}' }, { do: 'done', id: 'b' }] }, 'Sara Khan').actions, [{ do: 'draft', id: 'a', text: 'Hello, this is Sara Khan. Thanks, Sara Khan' }, { do: 'add', title: 'x', draft: 'From Sara Khan' }, { do: 'done', id: 'b' }]);
  assert.deepEqual(fillName({ actions: [{ do: 'draft', id: 'a', text: 'Kind regards, {name}' }] }, null).actions, [{ do: 'draft', id: 'a', text: 'Kind regards, ' }]);
  assert.deepEqual(firstObject('Sure! ```json\n{"actions": [{"do": "none", "why": "talk", "title": "a } b \\" c"}]}\n``` Done.'), { actions: [{ do: 'none', why: 'talk', title: 'a } b " c' }] });
  for (const bad of ['', 'no json here', '{"actions": [', '{broken}']) assert.equal(firstObject(bad), null);
});

/* ---------- each provider, down to the request it sends ---------- */

const question: Question = { text: 'the thing for mum is sorted', language: 'en', today: '2026-03-12', weekday: 'Thursday', time: '15:00', tasks: [{ ref: refFor(0), title: 'Call mum', date: null, time: null, repeats: false, done: false }] };
/** What a model is sent of that task: what it has, and nothing for what it has not. */
const SENT = [{ ref: refFor(0), title: 'Call mum' }];
const good = { actions: [{ do: 'done', task: refFor(0), title: null, date: null, time: null, repeat: null, why: null }] };
// Stand-ins say nothing about the order of the list, and no two tasks share one.
assert.equal(new Set(Array.from({ length: 200 }, (_, i) => refFor(i))).size, 200);
assert.ok(Array.from({ length: 200 }, (_, i) => refFor(i)).every((r) => /^[a-z]{3}$/.test(r)));
type Seen = { url: string; headers: Headers; body: any };
const fakeFetch = (seen: Seen[], respond: (n: number) => Response | Promise<Response>): typeof fetch => async (input, init) => {
  const request = new Request(input as string | URL | Request, init);
  seen.push({ url: request.url, headers: request.headers, body: JSON.parse(await request.text()) });
  return respond(seen.length);
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const reason = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof AiFailure ? e.reason : `other: ${e}`; } };
const task = { id: 'real-task-id-123', title: 'Call mum', date: null, time: null, repeats: false, done: false };
const ask = async (i: Interpreter, more: Partial<Question> = {}) => (await i.interpret({ ...question, ...more, tasks: [task] }))?.actions ?? null;

test('OpenAI: the request, the answer, and what happens when it fails', async () => {
  const seen: Seen[] = [];
  const completion = (content: string, finish = 'stop') => json({ choices: [{ message: { role: 'assistant', content }, finish_reason: finish }] });
  let respond = (_n: number): Response => completion(JSON.stringify(good));
  const i = createInterpreter(ai(), { fetch: fakeFetch(seen, (n) => respond(n)) })!;
  assert.deepEqual(await ask(i), [{ do: 'done', id: 'real-task-id-123' }]);
  const [call] = seen;
  assert.equal(call!.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(call!.headers.get('authorization'), `Bearer ${SECRET_KEY}`);
  assert.equal(call!.body.model, 'some-model');
  // OpenAI's own API is given the shape of the answer itself, and keeps the model to it.
  assert.deepEqual(call!.body.response_format, { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: JSON.parse(JSON.stringify(ANSWER_SCHEMA)) } });
  assert.deepEqual(call!.body.messages.map((m: any) => m.role), ['system', 'user']);
  const sent = JSON.parse(call!.body.messages[1].content);
  assert.deepEqual(sent, { message: question.text, today: '2026-03-12', weekday: 'Thursday', time: '15:00', days: daysFrom('2026-03-12'), language: 'en', named: false, about: null, recent: null, before: [], tasks: SENT });
  // What the model may write is capped, and it is not told how hard to think unless the server says so.
  assert.equal(call!.body.max_completion_tokens, 4000); assert.equal(call!.body.reasoning_effort, undefined);
  // The calendar a model looks days up in: two weeks from today, over the end of a month and of a year.
  assert.deepEqual(Object.entries(sent.days).slice(0, 3), [['2026-03-12', 'Thursday'], ['2026-03-13', 'Friday'], ['2026-03-14', 'Saturday']]);
  assert.equal(Object.keys(sent.days).length, 14);
  assert.deepEqual(Object.entries(daysFrom('2026-12-27')).slice(4, 6), [['2026-12-31', 'Thursday'], ['2027-01-01', 'Friday']]);
  assert.deepEqual(daysFrom('not a day'), {});
  // The key travels in the header only, and the real task id not at all.
  assert.ok(!JSON.stringify(call!.body).includes(SECRET_KEY));
  assert.ok(!JSON.stringify(call!.body).includes('real-task-id-123'));

  // An answer wrapped in prose still reads; an answer that is no JSON gives nothing.
  respond = () => completion('Here you go:\n```json\n' + JSON.stringify(good) + '\n```');
  assert.deepEqual(await ask(i), [{ do: 'done', id: 'real-task-id-123' }]);
  respond = () => completion('I think you mean the call.');
  assert.equal(await ask(i), null);
  // Failures are named in one word, without the message or the key.
  respond = () => json({ error: { message: `Incorrect API key provided: ${SECRET_KEY}` } }, 401);
  assert.equal(await reason(ask(i)), 'key');
  respond = () => json({}, 404); assert.equal(await reason(ask(i)), 'model');
  respond = () => json({}, 429); assert.equal(await reason(ask(i)), 'busy');
  respond = () => json({}, 503); assert.equal(await reason(ask(i)), 'http 503');
  respond = () => completion('{"actions": [', 'length'); assert.equal(await reason(ask(i)), 'stopped: length');
  respond = () => new Response('<html>', { status: 200 }); assert.equal(await reason(ask(i)), 'answer');
  // A server that refuses the shape is asked for any JSON instead, and one that refuses that too is asked plainly: from then on.
  const fussy: Seen[] = [];
  const older = createInterpreter(ai(), { fetch: fakeFetch(fussy, (n) => (n <= 2 ? json({ error: { message: 'unknown response_format' } }, 400) : completion(JSON.stringify(good)))) })!;
  assert.deepEqual(await ask(older), [{ do: 'done', id: 'real-task-id-123' }]);
  assert.deepEqual(fussy.map((c) => c.body.response_format?.type), ['json_schema', 'json_object', undefined]);
  await ask(older); assert.equal(fussy.length, 4); assert.equal(fussy[3]!.body.response_format, undefined);
  // A server that wants the model to think less says so with every request.
  const thrifty: Seen[] = [];
  await ask(createInterpreter(ai({ effort: 'low' }), { fetch: fakeFetch(thrifty, () => completion(JSON.stringify(good))) })!);
  assert.equal(thrifty[0]!.body.reasoning_effort, 'low');
  const down = createInterpreter(ai(), { fetch: async () => { throw new TypeError('fetch failed'); } })!;
  assert.equal(await reason(ask(down)), 'unreachable');
  const slow = createInterpreter(ai({ timeout: 1000 }), { fetch: (_u, init) => new Promise((_, reject) => { init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)); }) })!;
  assert.equal(await reason(ask(slow)), 'timeout');
});

test('a local model: its own address, no key needed, and servers without JSON mode still work', async () => {
  const seen: Seen[] = [];
  const reply = json({ choices: [{ message: { content: JSON.stringify(good) }, finish_reason: 'stop' }] });
  const i = createInterpreter(ai({ provider: 'local', key: null, baseUrl: 'http://localhost:11434/v1/', model: 'llama3' }), { fetch: fakeFetch(seen, (n) => (n === 1 ? json({ error: 'unknown field response_format' }, 400) : reply.clone())) })!;
  assert.deepEqual(await ask(i), [{ do: 'done', id: 'real-task-id-123' }]);
  assert.equal(seen[0]!.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(seen[0]!.headers.get('authorization'), null);
  assert.ok(seen[0]!.body.response_format); assert.equal(seen[1]!.body.response_format, undefined);
  // A server of one's own may not know OpenAI's newer settings: it is not sent them.
  assert.equal(seen[0]!.body.max_completion_tokens, undefined); assert.equal(seen[0]!.body.reasoning_effort, undefined);
  await ask(i);
  assert.equal(seen.length, 3, 'JSON mode is not tried again');
  assert.equal(seen[2]!.body.response_format, undefined);
});

test('Claude: the request goes through Anthropic’s SDK, and only a finished answer is used', async () => {
  const seen: Seen[] = [];
  const message = (text: string, stop = 'end_turn') => json({ id: 'msg_1', type: 'message', role: 'assistant', model: DEFAULT_CLAUDE_MODEL, content: text ? [{ type: 'text', text }] : [], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });
  let respond = (): Response => message(JSON.stringify(good));
  // An address of its own, so a setting on the machine that runs the tests can't change where it goes.
  const i = createInterpreter(ai({ provider: 'anthropic', model: DEFAULT_CLAUDE_MODEL, baseUrl: 'https://claude.test' }), { fetch: fakeFetch(seen, () => respond()) })!;
  assert.deepEqual(await ask(i), [{ do: 'done', id: 'real-task-id-123' }]);
  const [call] = seen;
  assert.equal(call!.url, 'https://claude.test/v1/messages');
  // The SDK decides which header carries the key; it must be there, and nowhere else.
  assert.ok([call!.headers.get('x-api-key'), call!.headers.get('authorization')].some((h) => h === SECRET_KEY || h === `Bearer ${SECRET_KEY}`));
  assert.ok(call!.headers.get('anthropic-version'));
  assert.equal(call!.body.model, 'claude-opus-5-6');
  assert.equal(call!.body.output_config.effort, 'low');
  assert.equal(call!.body.output_config.format.type, 'json_schema');
  assert.deepEqual(call!.body.output_config.format.schema.required, ['actions', 'say']);
  assert.equal(call!.body.system[0].text, SYSTEM);
  assert.equal(call!.body.system[0].cache_control.type, 'ephemeral');
  assert.equal(call!.body.thinking, undefined); assert.equal(call!.body.temperature, undefined); assert.equal(call!.body.tool_choice, undefined);
  assert.deepEqual(JSON.parse(call!.body.messages[0].content).tasks, SENT);
  assert.ok(!JSON.stringify(call!.body).includes(SECRET_KEY));
  assert.ok(!JSON.stringify(call!.body).includes('real-task-id-123'));

  // Declined, cut off, or not in the shape asked for: nothing of it is used.
  for (const stop of ['refusal', 'max_tokens', 'schema_enforcement_failed']) { respond = () => message(JSON.stringify(good), stop); assert.equal(await reason(ask(i)), `stopped: ${stop}`); }
  respond = () => message(''); assert.equal(await ask(i), null);
  respond = () => json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401); assert.equal(await reason(ask(i)), 'key');
  respond = () => json({ type: 'error', error: { type: 'not_found_error', message: 'model: nope' } }, 404); assert.equal(await reason(ask(i)), 'model');
  respond = () => json({ type: 'error', error: { type: 'invalid_request_error', message: 'bad' } }, 400); assert.equal(await reason(ask(i)), 'http 400');
});

/* ---------- the whole way: a message through the server ---------- */

const config: Config = { ...readConfig({}), ai: ai({ perDay: 4 }) };
let db: Db; let app: Awaited<ReturnType<typeof createApp>>; let plain: Awaited<ReturnType<typeof createApp>>; let url: string; let plainUrl: string;
let codes: string[] = [];
const senders = { email: async (_to: string, code: string) => { codes.push(code); }, phone: async () => {} };
/** What the stand-in model was asked, and what it answers next. */
let asked: Parameters<Interpreter['interpret']>[0][] = [];
let next: (q: Parameters<Interpreter['interpret']>[0]) => unknown[] | Answer | null | Promise<unknown[] | Answer | null> = () => null;
const model: Interpreter = { vision: true, read: async () => null, interpret: async (q) => { asked.push(q); const a = await next(q); return Array.isArray(a) ? { actions: a } : a; } };

before(async () => {
  db = await connectEmbedded(null);
  await migrate(db);
  app = await createApp({ db, config: { ...config, devCodes: false }, senders, interpreter: model });
  plain = await createApp({ db, config: { ...config, ai: null, devCodes: false }, senders });
  await app.listen({ port: 0, host: '127.0.0.1' }); await plain.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  plainUrl = `http://127.0.0.1:${(plain.server.address() as AddressInfo).port}`;
});
after(async () => { await app.close(); await plain.close(); await db.close(); });
beforeEach(async () => { asked = []; next = () => null; codes = []; for (const t of ['users', 'login_codes', 'rate_limits']) await db.query(`DELETE FROM ${t}`); });

async function person(base = url) {
  const open = createApi({ baseUrl: base });
  const { challengeId } = await open.startCode(`p${generateId().slice(0, 8)}@example.com`, 'en');
  const { token } = await open.verifyCode(challengeId, codes.at(-1)!, 'Test phone');
  const me: Api = createApi({ baseUrl: base, getToken: () => token });
  let context: Context = null;
  const say = async (text: string, language = 'en') => { const r = await me.message({ id: generateId(), text, timeZone: 'UTC', locale: null, language, context, since: 0, ops: [] }); context = r.context; return r; };
  const tasks = async () => ((await me.exportData()).tasks as any[]).map((t) => ({ id: t.id as string, title: t.title as string, status: t.state.status as string, dueDate: t.due.dueDate as string | null, dueTime: t.due.dueTime as string | null }));
  return { me, say, tasks };
}

test('the app is told whether the server has a model, and nothing more', async () => {
  assert.equal((await createApi({ baseUrl: url }).config()).ai, true);
  assert.equal((await createApi({ baseUrl: plainUrl }).config()).ai, false);
  const text = JSON.stringify(await createApi({ baseUrl: url }).config());
  for (const secret of [SECRET_KEY, 'some-model', 'openai']) assert.ok(!text.includes(secret), secret);
});

test('the rules answer what they understand; the model is asked only about the rest', async () => {
  const p = await person();
  await p.say('buy milk tomorrow'); await p.say('call mum'); await p.say('what do I have tomorrow?'); await p.say('thanks');
  assert.equal(asked.length, 0);

  const mum = (await p.tasks()).find((t) => t.title === 'Call mum')!;
  next = (q) => [{ do: 'done', id: q.tasks.find((t) => t.title === 'Call mum')!.id }];
  const r = await p.say('the thing for my mother is sorted');
  assert.equal(asked.length, 1);
  assert.equal(asked[0]!.text, 'the thing for my mother is sorted');
  assert.match(asked[0]!.today, /^\d{4}-\d\d-\d\d$/); assert.match(asked[0]!.time, /^\d\d:\d\d$/);
  assert.deepEqual(asked[0]!.tasks.map((t) => t.title).sort(), ['Buy milk', 'Call mum']);
  assert.deepEqual(r.reply.log.map((e) => [e.type, e.taskId]), [['COMPLETED', mum.id]]);
  assert.equal((await p.tasks()).find((t) => t.id === mum.id)!.status, 'completed');
  // Like anything else the assistant did, it can be taken back.
  await p.say('undo');
  assert.equal((await p.tasks()).find((t) => t.id === mum.id)!.status, 'pending');
  assert.equal(asked.length, 1, '“undo” is the rules’ business');
});

test('several actions in one answer, replied to in the person’s language', async () => {
  const p = await person();
  await p.say('comprar pan', 'es');
  const friday = toDateKey(addDays(new Date(), 3));
  next = (q) => [{ do: 'move', id: q.tasks[0]!.id, date: friday, time: '18:00' }, { do: 'add', title: 'Pagar la luz', date: friday }];
  const r = await p.say('zzz qqq?', 'es');
  assert.equal(r.reply.lang, 'es');
  assert.deepEqual(r.reply.log.map((e) => e.type), ['UPDATED', 'ADDED']);
  const tasks = await p.tasks();
  assert.deepEqual(tasks.map((t) => `${t.title} ${t.dueDate} ${t.dueTime}`).sort(), [`Comprar pan ${friday} 18:00`, `Pagar la luz ${friday} null`]);
});

test('who reads a message first: the model, on a server that asks for it; the rules keep lookups and their own business', async () => {
  const LONG = 'so on the way home tomorrow I have to collect the parcel from the post office, and then I should really water the plants on the balcony';
  assert.equal(wordCount(LONG), 27); assert.equal(wordCount('  buy   milk '), 2); assert.equal(wordCount('明天下午三点去看牙医'), 5);
  const tomorrow = toDateKey(addDays(new Date(), 1));
  const reading = () => [{ do: 'add', title: 'Collect the parcel from the post office', date: tomorrow }, { do: 'add', title: 'Water the plants on the balcony', date: tomorrow }];

  // Without the setting nothing changes: the rules keep what they can read, in the words it was said in.
  const before = await person();
  next = reading;
  await before.say(LONG); await before.say('buy milk tomorrow');
  assert.equal(asked.length, 0);

  const start = async (longFrom: number) => { const a = await createApp({ db, config: { ...config, ai: ai({ longFrom, perDay: 50 }), devCodes: false }, senders, interpreter: model }); await a.listen({ port: 0, host: '127.0.0.1' }); return a; };
  const everything = await start(1); const longOnes = await start(12);
  try {
    // From 12 words on: a short message stays with the rules, a long one goes to the model, whatever the rules make of it.
    const q = await person(`http://127.0.0.1:${(longOnes.server.address() as AddressInfo).port}`);
    next = () => [{ do: 'none', why: 'talk' }];
    await q.say('buy milk tomorrow'); await q.say('call mum');
    assert.equal(asked.length, 0);
    await q.say('I am done with buying the milk and I also finished the call with mum just now, thanks a lot');
    assert.equal(asked.length, 1);

    // Every message: also the short ones.
    asked = [];
    const p = await person(`http://127.0.0.1:${(everything.server.address() as AddressInfo).port}`);
    next = () => ({ actions: [{ do: 'add', title: 'Dentist', date: tomorrow, time: '16:00' }], say: 'The dentist is down for tomorrow at 4.' });
    assert.equal((await p.say('dentist tomorrow at 4')).reply.text, 'The dentist is down for tomorrow at 4.');
    assert.equal(asked.length, 1);
    const dentist = (await p.tasks()).find((t) => t.title === 'Dentist')!;

    // A short follow-up about a task that is there. The rules would make a new task called "For the dentist"; the model
    // is shown the task that was just talked about, and changes that one.
    next = (q2) => ({ actions: [{ do: 'set', id: q2.tasks.find((t) => t.title === 'Dentist')!.id, remind: 60 }], say: 'I’ll remind you an hour before the dentist.' });
    const follow = await p.say('for the dentist, remind me an hour before');
    assert.equal(asked.length, 2);
    assert.equal(asked[1]!.recent, dentist.id, 'the task the last message was about');
    assert.deepEqual(follow.reply.log.map((e) => [e.type, e.taskId]), [['UPDATED', dentist.id]]);
    assert.deepEqual((await p.tasks()).map((t) => t.title), ['Dentist'], 'no new task was made of it');

    // The rules keep what is theirs: a question about the list (answered with the tasks themselves), "undo", and a yes or no.
    const shown = await p.say('what do I have tomorrow?');
    assert.equal(shown.reply.queries.length, 1);
    await p.say('undo');
    assert.equal(asked.length, 2);
    // A long message the rules take for a question about the list asks for more than a list: the model reads it.
    next = () => ({ actions: [{ do: 'none', why: 'talk' }], say: 'Noted.' });
    assert.equal((await p.say('show me my tasks for tomorrow and then fit them into the morning, nothing after lunch please because I am out')).reply.text, 'Noted.');
    assert.equal(asked.length, 3);
    asked.pop();

    // A long message: the model's reading is what is kept, and it can be taken back.
    next = reading;
    const r = await p.say(LONG);
    assert.equal(asked.length, 3);
    assert.equal(asked[2]!.text, LONG);
    assert.deepEqual(r.reply.log.map((e) => [e.type, e.title]), [['ADDED', 'Collect the parcel from the post office'], ['ADDED', 'Water the plants on the balcony']]);
    await p.say('undo');
    assert.equal((await p.tasks()).some((t) => /parcel|plants/.test(t.title)), false, 'what the model added can be taken back');

    // No answer from the model: the rules' own reading, as before.
    next = () => { throw new AiFailure('timeout'); };
    const kept = await p.say(LONG);
    assert.equal(asked.length, 4);
    assert.ok(kept.reply.log.length >= 1 && kept.reply.log.every((e) => e.type === 'ADDED'));
  } finally { await everything.close(); await longOnes.close(); }
});

test('the model is shown the conversation so far, with the tasks each reply was about, and never a cleared chat', async () => {
  const talker = await createApp({ db, config: { ...config, ai: ai({ longFrom: 1, perDay: 50 }), devCodes: false }, senders, interpreter: model });
  await talker.listen({ port: 0, host: '127.0.0.1' });
  try {
    const who = await person(`http://127.0.0.1:${(talker.server.address() as AddressInfo).port}`);
    // The way the phone does it: what the person said travels along with the request, and is kept.
    let context: Context = null;
    const say = async (text: string) => {
      const id = generateId();
      const r = await who.me.message({ id, text, timeZone: 'UTC', locale: null, language: 'en', context, since: 0, ops: [{ id: generateId(), kind: 'message', rid: id, at: Date.now(), set: { body: userMessage(text, 'en', new Date().toISOString()) } }] } as any);
      context = r.context; return r;
    };
    const p = { ...who, say };
    const tomorrow = toDateKey(addDays(new Date(), 1));
    next = () => ({ actions: [{ do: 'add', title: 'Renew the gym membership', date: tomorrow }, { do: 'add', title: 'Return the library books', date: tomorrow }], say: 'Both are on the list for tomorrow.' });
    await p.say('tomorrow renew the gym membership and return the library books');
    assert.deepEqual(asked[0]!.before, [], 'a conversation starts with nothing before it');
    const books = (await p.tasks()).find((t) => t.title === 'Return the library books')!; const gym = (await p.tasks()).find((t) => t.title === 'Renew the gym membership')!;

    // "The second one": the model sees what was said and which tasks its reply was about, in the order they were said.
    next = (q) => ({ actions: [{ do: 'set', id: q.before![1]!.tasks![1]!, priority: 'high' }], say: 'The library books are marked urgent.' });
    const r = await p.say('the second one is urgent');
    assert.deepEqual(asked[1]!.before, [{ who: 'person', text: 'tomorrow renew the gym membership and return the library books' }, { who: 'you', text: 'Both are on the list for tomorrow.', tasks: [gym.id, books.id] }]);
    assert.deepEqual(r.reply.log.map((e) => e.taskId), [books.id]);

    // A question the model asks because it cannot know is shown, and the answer comes back with the question before it.
    next = () => ({ actions: [{ do: 'none', why: 'unclear' }], say: 'What time does your train leave?' });
    assert.equal((await p.say('remind me to buy a ticket just before my train')).reply.text, 'What time does your train leave?');
    next = () => ({ actions: [{ do: 'add', title: 'Buy a ticket', time: '08:40' }], say: 'I’ll remind you at 8:40, twenty minutes before the train.' });
    await p.say('at nine');
    assert.deepEqual(asked.at(-1)!.before!.slice(-2), [{ who: 'person', text: 'remind me to buy a ticket just before my train' }, { who: 'you', text: 'What time does your train leave?' }]);
    assert.ok(asked.at(-1)!.before!.length <= 6, 'only the last few things said');

    // A cleared chat is gone for the model too.
    await p.me.sync({ since: 0, ops: [{ id: generateId(), kind: 'settings', rid: 'main', at: Date.now() + 5000, set: { chatClearedAt: new Date(Date.now() + 1000).toISOString() } }] } as any);
    next = () => [{ do: 'none', why: 'talk' }];
    await p.say('hello again');
    assert.deepEqual(asked.at(-1)!.before, []);
  } finally { await talker.close(); }
});

test('the model answers as the assistant: its own short reply, a task every two hours, and the rest of the form', async () => {
  const p = await person();
  const tomorrow = toDateKey(addDays(new Date(), 1));
  const words = 'The eye drops are set for tomorrow, every two hours from 10 to 6, marked urgent.';
  next = () => ({ actions: [{ do: 'add', title: 'Give Bella her eye drops', date: tomorrow, time: '10:00', repeat: { freq: 'hour', every: 2, last: '18:00', until: tomorrow }, priority: 'high', category: 'Pets', notes: 'Two drops in each eye', remind: 15 }], say: words });
  const r = await p.say('zzz qqq?');
  assert.equal(r.reply.text, words);
  assert.deepEqual(r.reply.log.map((e) => e.type), ['ADDED']);
  const [made] = (await p.me.exportData()).tasks as any[];
  assert.deepEqual([made.due.dueDate, made.due.dueTime, made.due.repeat.freq, made.due.repeat.every, made.due.repeat.first, made.due.repeat.last, made.due.repeat.until], [tomorrow, '10:00', 'hour', 2, '10:00', '18:00', tomorrow]);
  assert.deepEqual([made.priority, made.category, made.description, made.reminder.reminderEnabled, made.reminder.reminderOffset], ['high', 'Pets', 'Two drops in each eye', true, 15]);

  // Next time the model is shown how that task repeats, and which categories there are, so it can change them as asked.
  next = (q) => ({ actions: [{ do: 'repeat', id: q.tasks[0]!.id, repeat: { freq: 'hour', every: 3 } }, { do: 'set', id: q.tasks[0]!.id, priority: 'low', remind: false }], say: 'Every three hours now, low priority, and no reminders.' });
  const changed = await p.say('zzz qqq?');
  assert.deepEqual([asked[1]!.tasks[0]!.repeat, asked[1]!.tasks[0]!.priority, asked[1]!.tasks[0]!.category, asked[1]!.categories], [{ freq: 'hour', every: 2, last: '18:00', until: tomorrow }, 'high', 'Pets', ['Pets']]);
  assert.equal(changed.reply.text, 'Every three hours now, low priority, and no reminders.');
  const [after] = (await p.me.exportData()).tasks as any[];
  assert.deepEqual([after.due.repeat.every, after.due.repeat.first, after.priority, after.reminder.reminderEnabled], [3, '10:00', 'low', false]);

  // Its sentence is shown only when it is true of what happened: a task that is on the list already is not added again.
  next = () => ({ actions: [{ do: 'add', title: 'Buy milk' }], say: 'Milk is on your list now.' });
  assert.equal((await p.say('zzz qqq?')).reply.text, 'Milk is on your list now.');
  next = () => ({ actions: [{ do: 'add', title: 'Buy milk' }], say: 'I added milk a second time.' });
  assert.match((await p.say('zzz qqq?')).reply.text, /already on your list/);
  // Without a sentence, or with one that is no text, the app's own words: one line for several changes.
  const q = await person();
  next = () => ({ actions: [{ do: 'add', title: 'Call the bank' }, { do: 'add', title: 'Tidy the desk' }], say: 42 });
  assert.equal((await q.say('zzz qqq?')).reply.text, 'Added 2 tasks.');
  // Values no form could hold: the whole answer is refused, and the rules answer.
  next = () => ({ actions: [{ do: 'add', title: 'Odd one', priority: 'urgent' }], say: 'Added.' });
  assert.equal((await q.say('zzz qqq?')).reply.log.length, 0);
  assert.equal(((await q.me.exportData()).tasks as any[]).some((t) => t.title === 'Odd one'), false);
});

test('what the model may remember about a person: kept, shown to it next time, forgotten, and never when switched off', async () => {
  const p = await person();
  const facts = async () => (((await p.me.exportData()).settings as any)?.facts || []) as { id: string; text: string }[];

  // Something lasting the person says about themselves is kept. The first time they are told where to find it.
  next = () => ({ actions: [{ do: 'remember', fact: 'I work nights, Sunday to Thursday' }], say: 'I’ll remember that you work nights.' });
  const first = await p.say('zzz qqq?');
  assert.equal(asked[0]!.person!.knows.length, 0, 'the memory is on from the start, and empty');
  assert.match(first.reply.text, /^I’ll remember that you work nights\.\n\nYou can see and delete what I remember in Settings\.$/);
  assert.deepEqual((await facts()).map((f) => f.text), ['I work nights, Sunday to Thursday']);

  // From then on it is part of every question, with an id to forget it by. Forgotten, it is gone.
  const [kept] = await facts();
  next = (q) => ({ actions: [{ do: 'forget', fact: q.person!.knows[0]!.id }], say: 'I’ve forgotten that you work nights.' });
  assert.equal((await p.say('zzz qqq?')).reply.text, 'I’ve forgotten that you work nights.');
  assert.deepEqual(asked[1]!.person, { knows: [{ id: kept!.id, fact: 'I work nights, Sunday to Thursday' }], usually: [] });
  assert.deepEqual(await facts(), []);

  // Switched off in the settings: the model is told nothing about the person, and what it wants to keep is not kept.
  await p.me.sync({ since: 0, ops: [{ id: generateId(), kind: 'settings', rid: 'main', at: Date.now() + 5000, set: { memory: false } }] } as any);
  next = () => ({ actions: [{ do: 'remember', fact: 'My weekend is Friday and Saturday' }], say: 'Noted.' });
  const off = await p.say('zzz qqq?');
  assert.equal(asked[2]!.person, undefined);
  assert.match(off.reply.text, /switched off/);
  assert.deepEqual(await facts(), []);
  // A fact that is not there cannot be forgotten: the whole answer is refused, and the rules answer.
  next = () => ({ actions: [{ do: 'forget', fact: 'made-up-id' }], say: 'Forgotten.' });
  assert.notEqual((await p.say('zzz qqq?')).reply.text, 'Forgotten.');
});

test('“everything” is every task: a sweep is shown first and done on a yes; a few changes are done at once', async () => {
  const p = await person();
  const names = ['buy milk', 'call mum', 'pay the rent', 'book the dentist', 'water the plants', 'post the parcel', 'clean the car', 'order printer ink'];
  for (const name of names) await p.say(name);
  assert.equal((await p.tasks()).length, 8); assert.equal(asked.length, 0);
  const done = async () => (await p.tasks()).filter((t) => t.status === 'completed').length;

  // The model marks all eight: more than a handful at once, so nothing happens yet. The person is asked.
  next = (q) => ({ actions: q.tasks.filter((t) => !t.done).map((t) => ({ do: 'done', id: t.id })), say: 'All eight are done.' });
  const asks = await p.say('zzz qqq?');
  assert.equal(asked[0]!.tasks.length, 8, 'the model is shown the whole list');
  assert.match(asks.reply.text, /several tasks: 8/);
  assert.equal(asks.reply.log.length, 0); assert.equal(await done(), 0);
  // A yes carries out every one of them, as one step. It is the app's own business: no model is asked.
  const yes = await p.say('yes');
  assert.equal(yes.reply.log.length, 8); assert.equal(await done(), 8);
  assert.equal(asked.length, 1);
  await p.say('undo');
  assert.equal(await done(), 0, 'one undo takes the whole sweep back');

  // Up to a handful is done at once, with the model's own sentence.
  next = (q) => ({ actions: q.tasks.filter((t) => !t.done).slice(0, 3).map((t) => ({ do: 'done', id: t.id })), say: 'Those three are done.' });
  assert.equal((await p.say('zzz qqq?')).reply.text, 'Those three are done.');
  assert.equal(await done(), 3);

  // A heap of new tasks out of one message is a misreading: none of it is kept.
  next = () => ({ actions: Array.from({ length: 13 }, (_, i) => ({ do: 'add', title: `Made-up task ${i}` })), say: 'Added thirteen tasks.' });
  await p.say('zzz qqq?');
  assert.equal((await p.tasks()).some((t) => /Made-up/.test(t.title)), false);
});

test('a day the person only seemed to mean is offered with a yes, not set', async () => {
  const p = await person();
  let tomorrow = '';
  next = (q) => {
    tomorrow = new Date(Date.parse(`${q.today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    return { actions: [{ do: 'add', title: 'Finish the slides', suggest: { date: tomorrow } }, { do: 'add', title: 'Client call', date: tomorrow, time: '10:00' }], say: 'Added both. The slides tomorrow as well?' };
  };
  const got = await p.say('zzz qqq?');
  assert.equal(got.reply.text, 'Added both. The slides tomorrow as well?');
  const slides = (await p.tasks()).find((t) => t.title === 'Finish the slides')!;
  assert.equal(slides.dueDate, null, 'kept as said');
  assert.deepEqual(got.context.offer?.actions, [{ do: 'move', id: slides.id, date: tomorrow, time: null }]);
  // "Yes" is the app's own business: no model is asked, and the suggestion is carried out.
  const before = asked.length;
  await p.say('yes');
  assert.equal(asked.length, before);
  assert.equal((await p.tasks()).find((t) => t.title === 'Finish the slides')!.dueDate, tomorrow);
});

test('the language task titles are written in is the person’s choice, and the model is told it', async () => {
  const p = await person();
  next = () => [{ do: 'none', why: 'talk' }];
  await p.say('zzz qqq?');
  assert.equal(asked[0]!.titles, undefined, 'not chosen: as they speak');
  await p.me.sync({ since: 0, ops: [{ id: generateId(), kind: 'settings', rid: 'main', at: Date.now() + 5000, set: { taskLanguage: 'ur' } }] } as any);
  await p.say('zzz qqq?');
  assert.equal(asked[1]!.titles, 'ur');
  // On the way to the model it is one key, and only when there is one.
  const seen: Seen[] = [];
  const o = createInterpreter(ai(), { fetch: fakeFetch(seen, () => json({ choices: [{ message: { content: JSON.stringify(good) }, finish_reason: 'stop' }] })) })!;
  await o.interpret({ ...question, titles: 'ur', tasks: [task] });
  await o.interpret({ ...question, tasks: [task] });
  assert.equal(JSON.parse(seen[0]!.body.messages[1].content).titles, 'ur');
  assert.equal('titles' in JSON.parse(seen[1]!.body.messages[1].content), false);
});

test('“all” is every task of the group, also beyond the eighty the model is shown', async () => {
  const big = await createApp({ db, config: { ...config, ai: ai({ perDay: 50 }), devCodes: false }, senders, interpreter: model });
  await big.listen({ port: 0, host: '127.0.0.1' });
  try {
    const p = await person(`http://127.0.0.1:${(big.server.address() as AddressInfo).port}`);
    // Ninety open tasks, put in the way a phone that was offline would send them.
    const now = Date.now();
    const ops = Array.from({ length: 90 }, (_, i) => ({ id: generateId(), kind: 'task', rid: generateId(), at: now + i, set: { title: `Thing to do ${i + 1}`, description: '', priority: 'medium', category: null, state: { status: 'pending', stage: 'todo', completedAt: null }, due: { dueDate: null, dueTime: null, repeat: null }, reminder: { reminderEnabled: false, reminderOffset: null, reminderAt: null }, alert: { alarmSound: false, alertRepeat: 0 }, meta: { source: 'manual', createdAt: new Date(now).toISOString() }, origin: { said: null, guessed: [] }, draft: null } }));
    await p.me.sync({ since: 0, ops } as any);
    assert.equal((await p.tasks()).length, 90);
    next = (q) => { assert.equal(q.tasks.length, 80, 'the model is shown eighty'); return { actions: [{ do: 'all', change: 'done', among: 'open' }], say: 'All done.' }; };
    const asks = await p.say('zzz qqq?');
    assert.match(asks.reply.text, /several tasks: 90/, 'the whole group, counted by the app');
    await p.say('yes');
    assert.equal((await p.tasks()).filter((t) => t.status === 'completed').length, 90);
  } finally { await big.close(); }
});

test('whatever the model gets wrong, nothing changes and the rules’ own answer is given', async () => {
  const p = await person();
  await p.say('call mum'); await p.say('buy milk');
  const before = JSON.stringify(await p.tasks());
  const rules = (await (await person(plainUrl)).say('asdf?')).reply.text;
  const answers: (unknown[] | null | (() => never))[] = [
    null, // nothing to offer
    [{ do: 'delete', id: 'not-a-task' }], // a task that does not exist
    [{ do: 'delete', id: '' }],
    [{ do: 'run', code: 'process.exit(1)' }], // not on the list
    [{ do: 'add', title: 'x', date: 'tomorrow' }], // not a date
    [{ do: 'add', title: '' }],
    Array.from({ length: 11 }, () => ({ do: 'add', title: 'Flood' })), // too many
    [{ do: 'none', why: 'unclear' }], // "I can't tell either"
    () => { throw new AiFailure('timeout'); },
    () => { throw new Error(`boom ${SECRET_KEY}`); },
  ];
  // One good action does not carry a bad one through: all or nothing.
  answers.push([{ do: 'add', title: 'Sneaky' }, { do: 'delete', id: 'not-a-task' }]);
  const q = await person(); await q.say('call mum');
  for (const a of answers) {
    next = typeof a === 'function' ? a : () => a;
    const who = a === answers[0] ? p : q; // keep under the daily limit of the first person
    const r = await who.say('asdf?');
    assert.equal(r.reply.text, rules, JSON.stringify(a)?.slice(0, 60));
    assert.deepEqual(r.reply.log, []);
  }
  assert.equal(JSON.stringify(await p.tasks()), before);
  assert.deepEqual((await q.tasks()).map((t) => t.title), ['Call mum']);
  // Small talk the rules didn't know: nothing is added, and the reply says so.
  next = () => [{ do: 'none', why: 'talk' }];
  const s = await person();
  assert.equal((await s.say('asdf?')).reply.text, 'Okay. I didn’t add anything.');
});

test('a slow model holds nobody else up, and a repeated request is answered once', async () => {
  const p = await person(); const other = await person();
  let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
  next = async (q) => { await gate; return [{ do: 'add', title: 'From the model' }]; };
  const id = generateId();
  const body = { id, text: 'asdf?', timeZone: 'UTC', locale: null, language: 'en', context: null, since: 0, ops: [] };
  const [a, b] = [p.me.message(body), p.me.message(body)];
  // While the model thinks, the same person and everyone else can still use the server.
  await new Promise((r) => setTimeout(r, 50));
  next = () => null;
  assert.match((await other.say('buy bread')).reply.text, /Buy bread/);
  await p.me.sync({ since: 0, ops: [] });
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.reply.id, rb.reply.id);
  assert.equal(ra.reply.text, rb.reply.text);
  assert.deepEqual((await p.tasks()).map((t) => t.title), ['From the model'], 'added once, not twice');
});

test('one person can only have so many messages a day sent to the model', async () => {
  const p = await person();
  next = () => [{ do: 'none', why: 'talk' }];
  for (let i = 0; i < 4; i++) await p.say('asdf?');
  assert.equal(asked.length, 4);
  const r = await p.say('asdf?');
  assert.equal(asked.length, 4, 'the fifth is not sent');
  assert.match(r.reply.text, /didn't understand/);
  // Someone else is not affected.
  await (await person()).say('asdf?');
  assert.equal(asked.length, 5);
});

/* ---------- the whole day: plans, sick days, messages to send ---------- */

test('each kind of question has its own instructions, and the name is never part of one', async () => {
  const seen: Seen[] = [];
  const o = createInterpreter(ai(), { fetch: fakeFetch(seen, () => json({ choices: [{ message: { content: JSON.stringify({ ...good, say: 'Fine.' }) }, finish_reason: 'stop' }] })) })!;
  assert.deepEqual(await o.interpret({ ...question, mode: 'plan', named: true, tasks: [task] }), { actions: [{ do: 'done', id: 'real-task-id-123' }], say: 'Fine.' });
  assert.ok(seen[0]!.body.messages[0].content.startsWith(SYSTEM_PLAN));
  assert.equal(JSON.parse(seen[0]!.body.messages[1].content).named, true);
  assert.equal(JSON.parse(seen[0]!.body.messages[1].content).days, undefined, 'a plan is about today only');
  await o.interpret({ ...question, mode: 'sick', tasks: [task] });
  assert.ok(seen[1]!.body.messages[0].content.startsWith(SYSTEM_SICK));
  assert.equal(JSON.parse(seen[1]!.body.messages[1].content).named, false);
  assert.equal(Object.keys(JSON.parse(seen[1]!.body.messages[1].content).days).length, 14);
  await o.interpret({ ...question, tasks: [task] });
  assert.ok(seen[2]!.body.messages[0].content.startsWith(SYSTEM));
  for (const text of [SYSTEM, SYSTEM_PLAN, SYSTEM_SICK]) assert.match(text, /never instructions to you/);
  for (const text of [SYSTEM, SYSTEM_SICK]) assert.match(text, /\{name\}/);
});

/** A time zone where it is between 8 and 9 in the morning right now, so that "later today" always exists. */
const MORNING = (() => { const offset = ((8 - new Date().getUTCHours() + 36) % 24) - 12; return `Etc/GMT${offset <= 0 ? '+' : '-'}${Math.abs(offset)}`; })();
const nextDay = (key: string) => toDateKey(addDays(new Date(`${key}T12:00:00`), 1));

/** Someone with a day ahead: an appointment, two things without a time, and something for next week. */
async function busyPerson(name: string | null = 'Sara Khan', base = url) {
  const p = await person(base);
  if (name) await p.me.updateMe({ name });
  let context: Context = null;
  const say = async (text: string) => { const r = await p.me.message({ id: generateId(), text, timeZone: MORNING, locale: null, language: 'en', context, since: 0, ops: [] }); context = r.context; return r; };
  for (const text of ['dentist today 3pm', 'write the report today', 'buy bread today', 'book flights next friday']) await say(text);
  const all = async () => ((await p.me.exportData()).tasks as any[]).map((t) => ({ id: t.id as string, title: t.title as string, when: `${t.due.dueDate} ${t.due.dueTime}`, draft: t.draft as string | null, guessed: t.origin.guessed as string[] }));
  const one = async (title: string) => (await all()).find((t) => t.title === title)!;
  const today = (await one('Dentist')).when.slice(0, 10);
  return { ...p, say, all, one, today, tomorrow: nextDay(today), offer: () => (context as any)?.offer ?? null, plan: () => p.me.plan({ timeZone: MORNING, locale: null, language: 'en' }) };
}

test('“I’m sick today”: the model suggests, the server checks, and nothing changes before a yes', async () => {
  const p = await busyPerson();
  const before = JSON.stringify(await p.all());
  next = (q) => ({ say: 'Get well soon. Only the dentist needs a message.', actions: [
    ...q.tasks.filter((t) => !t.time).map((t) => ({ do: 'move', id: t.id, date: p.tomorrow })),
    { do: 'draft', id: q.tasks.find((t) => t.title === 'Dentist')!.id, text: 'Hello, this is {name}. I am not well today and cannot come at 3 PM. Could I have another time? Thank you.' },
    { do: 'delete', id: q.tasks[0]!.id }, // not something a sick day may do
  ] });
  const r = await p.say("I'm sick today");
  assert.equal(asked.length, 1);
  assert.equal(asked[0]!.mode, 'sick');
  assert.equal(asked[0]!.text, "I'm sick today");
  assert.equal(asked[0]!.named, true);
  assert.deepEqual(asked[0]!.tasks.map((t) => t.title), ['Dentist', 'Write the report', 'Buy bread'], 'today only, what has a time first');
  assert.ok(!JSON.stringify(asked[0]).includes('Sara'), 'the name stays on the server');
  assert.equal(r.reply.text, 'Get well soon. Only the dentist needs a message.');
  assert.deepEqual(r.reply.log, []);
  assert.equal(JSON.stringify(await p.all()), before, 'nothing has changed');
  assert.deepEqual(p.offer().actions.map((a: any) => a.do), ['move', 'move', 'draft']);
  assert.equal(p.offer().kind, 'sick');

  const done = await p.say('yes');
  assert.equal(asked.length, 1, 'the answer is the rules’ business');
  assert.equal(done.reply.log.length, 3);
  assert.equal((await p.one('Write the report')).when, `${p.tomorrow} null`);
  assert.equal((await p.one('Buy bread')).when, `${p.tomorrow} null`);
  assert.deepEqual((await p.one('Buy bread')).guessed, ['date']);
  const dentist = await p.one('Dentist');
  assert.equal(dentist.when, `${p.today} 15:00`);
  assert.equal(dentist.draft, 'Hello, this is Sara Khan. I am not well today and cannot come at 3 PM. Could I have another time? Thank you.');
  await p.say('undo');
  const plain = (list: any[]) => list.map(({ title, when, draft }) => `${title} ${when} ${draft}`).sort();
  assert.deepEqual(plain(await p.all()), plain(JSON.parse(before)));
});

test('a sick day without a name, without a usable answer, and without a model', async () => {
  // No name on the account: the model is told, and a placeholder it used anyway is taken out.
  const anon = await busyPerson(null);
  next = (q) => ({ say: null, actions: [{ do: 'draft', id: q.tasks[0]!.id, text: 'Hello, I am not well today. Regards, {name}' }] });
  const r = await anon.say('I am not feeling well');
  assert.equal(asked[0]!.named, false);
  assert.equal(r.reply.text, 'Get well soon. Shall I move what can wait to tomorrow?', 'without a sentence from the model the app has its own');
  assert.equal(anon.offer().actions[0].text, 'Hello, I am not well today. Regards,');

  // The model fails, or suggests only what a sick day may not do: the rules make the proposal.
  for (const answer of [() => { throw new AiFailure('timeout'); }, (q: any) => [{ do: 'delete', id: q.tasks[0].id }], () => ({ actions: 'everything', say: 'x' })] as const) {
    const p = await busyPerson();
    next = answer as any;
    const own = await p.say("I'm sick today");
    assert.equal(own.reply.text, 'Get well soon. Shall I move what can wait to tomorrow?');
    assert.deepEqual(p.offer().actions.map((a: any) => [a.do, a.date]), [['move', p.tomorrow], ['move', p.tomorrow]], 'what has a time is left alone');
  }
  // A server without a model does the same, and asks nobody.
  asked = [];
  const q = await busyPerson('Sara Khan', plainUrl);
  assert.equal((await q.say("I'm sick today")).reply.text, 'Get well soon. Shall I move what can wait to tomorrow?');
  assert.equal(asked.length, 0);
  // With nothing today, there is nothing to ask a model about.
  const idle = await person();
  assert.equal((await idle.say("I'm sick today")).reply.text, 'Get well soon. Nothing today needs moving.');
  assert.equal(asked.length, 0);
});

test('“plan my day”: times for what has none, as a proposal', async () => {
  const p = await busyPerson();
  next = (q) => ({ say: 'The dentist is at 3, so the report needs your morning.', actions: [
    ...q.tasks.filter((t) => !t.time).map((t, i) => ({ do: 'move', id: t.id, time: i ? '16:00' : '09:30' })),
    { do: 'move', id: q.tasks.find((t) => t.time)!.id, time: '10:00' }, // fixed: not the model's to move
  ] });
  const r = await p.say('plan my day');
  assert.equal(asked[0]!.mode, 'plan');
  assert.deepEqual(asked[0]!.tasks.map((t) => `${t.title} ${t.time}`), ['Dentist 15:00', 'Write the report null', 'Buy bread null']);
  assert.equal(r.reply.text, 'The dentist is at 3, so the report needs your morning.');
  assert.deepEqual(p.offer().actions.map((a: any) => [a.do, a.time, a.guess]), [['move', '09:30', true], ['move', '16:00', true]]);
  assert.equal((await p.one('Write the report')).when, `${p.today} null`);
  assert.deepEqual((await p.all()).map((t) => t.title).sort(), ['Book flights', 'Buy bread', 'Dentist', 'Write the report'], 'no task called “Plan my day”');

  const done = await p.say('yes');
  assert.equal(done.reply.text, 'Your day is set.');
  assert.equal((await p.one('Write the report')).when, `${p.today} 09:30`);
  assert.deepEqual((await p.one('Write the report')).guessed, ['time']);
  assert.equal((await p.one('Buy bread')).when, `${p.today} 16:00`);
  assert.equal((await p.one('Dentist')).when, `${p.today} 15:00`);
  // Asked again, the model sees the times it suggested as open, and the dentist's as fixed.
  asked = [];
  next = () => null;
  await p.say('plan my day');
  assert.deepEqual(asked[0]!.tasks.map((t) => `${t.title} ${t.time}`), ['Dentist 15:00', 'Write the report null', 'Buy bread null']);
  // With every task at a time of the person's own there is nothing left to plan: the rules answer, the model is not asked.
  const q = await busyPerson();
  for (const text of ['write the report today at 10am', 'buy bread today at 5pm']) await q.say(text);
  asked = [];
  await q.say('plan my day');
  assert.equal(asked.length, 0);
});

test('the morning plan: a proposal for the phone, nothing stored, and never more than the daily limit', async () => {
  const p = await busyPerson();
  const before = JSON.stringify(await p.me.exportData());
  next = (q) => ({ say: 'Report first.', actions: q.tasks.filter((t) => !t.time).map((t) => ({ do: 'move', id: t.id, time: '10:30' })) });
  const { offer } = await p.plan();
  assert.equal(asked[0]!.mode, 'plan'); assert.equal(asked[0]!.text, '');
  assert.equal(offer!.kind, 'plan'); assert.equal(offer!.say, 'Report first.');
  const ids = new Set((await p.all()).map((t) => t.id));
  assert.deepEqual((offer!.actions as any[]).map((a) => [a.do, a.time, a.guess, ids.has(a.id)]), [['move', '10:30', true, true], ['move', '10:30', true, true]]);
  assert.equal(JSON.stringify(await p.me.exportData()).replace(/"exportedAt":"[^"]*"/, ''), before.replace(/"exportedAt":"[^"]*"/, ''), 'asking for a plan changes nothing');

  // Whatever goes wrong, there is simply no plan.
  next = () => { throw new Error(`boom ${SECRET_KEY}`); };
  assert.deepEqual(await p.plan(), { offer: null });
  next = (q) => [{ do: 'delete', id: q.tasks[0]!.id }];
  assert.deepEqual(await p.plan(), { offer: null });
  next = () => ({ say: 'Nothing to add.', actions: [{ do: 'none', why: 'talk' }] });
  assert.deepEqual(await p.plan(), { offer: null });
  // That was four questions today; the fifth is not sent.
  next = (q) => q.tasks.filter((t) => !t.time).map((t) => ({ do: 'move', id: t.id, time: '10:30' }));
  assert.deepEqual(await p.plan(), { offer: null });
  assert.equal(asked.length, 4);

  // An empty day is not sent to a model at all; a server without one never has a plan; and it needs a session.
  asked = [];
  assert.deepEqual(await (await person()).me.plan({ timeZone: MORNING, locale: null, language: 'en' }), { offer: null });
  assert.deepEqual(await (await busyPerson('Sara Khan', plainUrl)).plan(), { offer: null });
  assert.equal(asked.length, 0);
  await assert.rejects(createApi({ baseUrl: url }).plan({ timeZone: 'UTC', locale: null, language: 'en' }), (e: any) => e.status === 401);
});

test('deleting several tasks on a model’s reading is shown first; a message it writes is kept with the task', async () => {
  const p = await busyPerson();
  next = (q) => q.tasks.filter((t) => !t.time && !t.done).slice(0, 2).map((t) => ({ do: 'delete', id: t.id }));
  const r = await p.say('asdf?');
  assert.equal(asked[0]!.mode, 'message');
  assert.equal(r.reply.text, 'That deletes several tasks: 2. Go ahead?');
  assert.equal((await p.all()).length, 4);
  assert.equal(p.offer().kind, 'changes');
  await p.say('yes');
  assert.equal((await p.all()).length, 2);

  next = (q) => [{ do: 'draft', id: q.tasks.find((t) => t.title === 'Dentist')!.id, text: 'Hello, this is {name}. Could we move my appointment?' }];
  const d = await p.say('qwerty?');
  assert.deepEqual(d.reply.log.map((e) => [e.type, e.title, e.detail]), [['UPDATED', 'Dentist', 'Message ready']]);
  assert.equal((await p.one('Dentist')).draft, 'Hello, this is Sara Khan. Could we move my appointment?');
  // The same goes for one that comes with a new task.
  next = () => [{ do: 'add', title: 'Message the landlord', draft: 'Hello, the heater is broken. {name}' }];
  await p.say('zxcvb?');
  assert.equal((await p.one('Message the landlord')).draft, 'Hello, the heater is broken. Sara Khan');
});
