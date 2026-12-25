/**
 * The model behind the assistant. No real provider is called here: the tests stand in for
 * one, at the level of the HTTP request each provider would receive.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApi, generateId, toDateKey, addDays, type Api, type Context } from '@justtell/core';
import { createApp } from '../src/app.ts';
import { AiFailure, createInterpreter, type Interpreter, type Question } from '../src/ai/index.ts';
import { firstObject, readAnswer } from '../src/ai/prompt.ts';
import { DEFAULT_CLAUDE_MODEL, readConfig, type AiConfig, type Config } from '../src/config.ts';
import { connectEmbedded, migrate, type Db } from '../src/db.ts';

const SECRET_KEY = 'test-key-THIS-MUST-NEVER-LEAVE-THE-SERVER';
const ai = (more: Partial<AiConfig> = {}): AiConfig => ({ provider: 'openai', model: 'some-model', key: SECRET_KEY, baseUrl: null, timeout: 2000, perDay: 300, ...more });

/* ---------- settings ---------- */

test('settings: off unless asked for, and each provider says what it needs', () => {
  assert.equal(readConfig({}).ai, null);
  for (const off of ['', 'none', 'off', ' None ']) assert.equal(readConfig({ AI_PROVIDER: off }).ai, null);
  assert.deepEqual(readConfig({ AI_PROVIDER: 'anthropic' }).ai, { provider: 'anthropic', model: DEFAULT_CLAUDE_MODEL, key: null, baseUrl: null, timeout: 20_000, perDay: 300 });
  assert.equal(readConfig({ AI_PROVIDER: 'anthropic', AI_MODEL: 'claude-haiku-5-5', AI_API_KEY: 'k' }).ai?.model, 'claude-haiku-5-5');
  assert.deepEqual(readConfig({ AI_PROVIDER: 'OpenAI', AI_MODEL: 'm', AI_API_KEY: 'k', AI_TIMEOUT_MS: '5000', AI_PER_DAY: '50' }).ai, { provider: 'openai', model: 'm', key: 'k', baseUrl: null, timeout: 5000, perDay: 50 });
  assert.deepEqual(readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'llama', AI_BASE_URL: 'http://localhost:11434/v1' }).ai, { provider: 'local', model: 'llama', key: null, baseUrl: 'http://localhost:11434/v1', timeout: 20_000, perDay: 300 });
  assert.throws(() => readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm' }), /AI_API_KEY is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'openai', AI_API_KEY: 'k' }), /AI_MODEL is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm' }), /AI_BASE_URL is required/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_BASE_URL: 'localhost:1234' }), /AI_BASE_URL must start with/);
  assert.throws(() => readConfig({ AI_PROVIDER: 'gemini' }), /AI_PROVIDER must be/);
  // A problem with the settings never repeats the key.
  try { readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_API_KEY: SECRET_KEY }); assert.fail(); } catch (e: any) { assert.ok(!e.message.includes(SECRET_KEY)); }
});

/* ---------- reading a model's answer ---------- */

test('a model’s answer: refs become task ids, and anything odd is left for the check to refuse', () => {
  const ids = new Map([['t1', 'id-one'], ['t2', 'id-two']]);
  assert.deepEqual(readAnswer({ actions: [{ do: 'done', task: 't2', title: null, date: null, time: null, repeat: null, why: null }] }, ids), [{ do: 'done', id: 'id-two' }]);
  assert.deepEqual(readAnswer({ actions: [{ do: 'add', task: null, title: 'Gym', date: '2026-03-13', time: '07:00', repeat: { freq: 'week', every: null, days: [1, 3] }, why: null }] }, ids), [{ do: 'add', title: 'Gym', date: '2026-03-13', time: '07:00', repeat: { freq: 'week', days: [1, 3] } }]);
  assert.deepEqual(readAnswer({ actions: [{ do: 'delete', task: 't9' }] }, ids), [{ do: 'delete', id: '' }]);
  assert.deepEqual(readAnswer({ actions: [{ do: 'delete', task: 'id-one' }] }, ids), [{ do: 'delete', id: '' }], 'a real id is not a ref');
  for (const bad of [null, 'text', [], {}, { actions: 'x' }, { actions: [] }]) assert.equal(readAnswer(bad, ids), null);
  assert.deepEqual(firstObject('Sure! ```json\n{"actions": [{"do": "none", "why": "talk", "title": "a } b \\" c"}]}\n``` Done.'), { actions: [{ do: 'none', why: 'talk', title: 'a } b " c' }] });
  for (const bad of ['', 'no json here', '{"actions": [', '{broken}']) assert.equal(firstObject(bad), null);
});

/* ---------- each provider, down to the request it sends ---------- */

const question: Question = { text: 'the thing for mum is sorted', language: 'en', today: '2026-03-12', weekday: 'Thursday', time: '15:00', tasks: [{ ref: 't1', title: 'Call mum', date: null, time: null, repeats: false, done: false }] };
const good = { actions: [{ do: 'done', task: 't1', title: null, date: null, time: null, repeat: null, why: null }] };
type Seen = { url: string; headers: Headers; body: any };
const fakeFetch = (seen: Seen[], respond: (n: number) => Response | Promise<Response>): typeof fetch => async (input, init) => {
  const request = new Request(input as string | URL | Request, init);
  seen.push({ url: request.url, headers: request.headers, body: JSON.parse(await request.text()) });
  return respond(seen.length);
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const reason = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof AiFailure ? e.reason : `other: ${e}`; } };
const task = { id: 'real-task-id-123', title: 'Call mum', date: null, time: null, repeats: false, done: false };
const ask = (i: Interpreter) => i.interpret({ ...question, tasks: [task] });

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
  assert.deepEqual(call!.body.response_format, { type: 'json_object' });
  assert.deepEqual(call!.body.messages.map((m: any) => m.role), ['system', 'user']);
  const sent = JSON.parse(call!.body.messages[1].content);
  assert.deepEqual(sent, { message: question.text, today: '2026-03-12', weekday: 'Thursday', time: '15:00', language: 'en', tasks: question.tasks });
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
  assert.deepEqual(call!.body.output_config.format.schema.required, ['actions']);
  assert.equal(call!.body.system[0].cache_control.type, 'ephemeral');
  assert.equal(call!.body.thinking, undefined); assert.equal(call!.body.temperature, undefined); assert.equal(call!.body.tool_choice, undefined);
  assert.deepEqual(JSON.parse(call!.body.messages[0].content).tasks, question.tasks);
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
/** What the stand-in model was asked, and what it answers next. */
let asked: Parameters<Interpreter['interpret']>[0][] = [];
let next: (q: Parameters<Interpreter['interpret']>[0]) => unknown[] | null | Promise<unknown[] | null> = () => null;
const model: Interpreter = { interpret: async (q) => { asked.push(q); return next(q); } };

before(async () => {
  db = await connectEmbedded(null);
  await migrate(db);
  const senders = { email: async (_to: string, code: string) => { codes.push(code); }, phone: async () => {} };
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
