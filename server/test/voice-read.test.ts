/**
 * Stage three on the server: speech to text, reading a shared text or photo, and answers to
 * a reminder. No real service is called: the tests stand in for the speech service and the
 * model, at the level of the HTTP request each would receive.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApi, generateId, toDateKey, addDays, type Api, type Context, userMessage } from '@justtell/core';
import { createApp } from '../src/app.ts';
import { AiFailure, createInterpreter, refFor, type Answer, type Interpreter } from '../src/ai/index.ts';
import { READ_JSON_ONLY, SYSTEM, SYSTEM_READ, daysFrom, readFound } from '../src/ai/prompt.ts';
import { foundOffer } from '../src/assistant.ts';
import { DEFAULT_CLAUDE_MODEL, readConfig, type AiConfig, type Config, type SpeechConfig } from '../src/config.ts';
import { connectEmbedded, migrate, type Db } from '../src/db.ts';
import { MAX_AUDIO, audioKind, createTranscriber, type Transcriber } from '../src/speech.ts';

const SECRET_KEY = 'test-key-THIS-MUST-NEVER-LEAVE-THE-SERVER';
const ai = (more: Partial<AiConfig> = {}): AiConfig => ({ provider: 'openai', model: 'some-model', key: SECRET_KEY, baseUrl: null, timeout: 2000, perDay: 300, vision: true, longFrom: 0, effort: null, ...more });
const speech = (more: Partial<SpeechConfig> = {}): SpeechConfig => ({ provider: 'openai', model: 'speech-model', key: SECRET_KEY, baseUrl: null, timeout: 2000, perDay: 100, hints: true, ...more });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const reason = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof AiFailure ? e.reason : `other: ${e}`; } };
const TODAY = toDateKey(new Date()); const TOMORROW = toDateKey(addDays(new Date(), 1)); const YESTERDAY = toDateKey(addDays(new Date(), -1));

/* ---------- settings ---------- */

test('settings: no speech unless asked for, and each kind says what it needs', () => {
  assert.equal(readConfig({}).speech, null);
  assert.equal(readConfig({ SPEECH_PROVIDER: 'none' }).speech, null);
  assert.deepEqual(readConfig({ SPEECH_PROVIDER: 'OpenAI', SPEECH_MODEL: 'm', SPEECH_API_KEY: 'k' }).speech, { provider: 'openai', model: 'm', key: 'k', baseUrl: null, timeout: 30_000, perDay: 100, hints: true });
  // The names on a person's list go along as a hint unless the server says not to.
  assert.equal(readConfig({ SPEECH_PROVIDER: 'openai', SPEECH_MODEL: 'm', SPEECH_API_KEY: 'k', SPEECH_HINTS: 'false' }).speech!.hints, false);
  assert.throws(() => readConfig({ SPEECH_PROVIDER: 'openai', SPEECH_MODEL: 'm', SPEECH_API_KEY: 'k', SPEECH_HINTS: 'some' }), /SPEECH_HINTS must be/);
  // With OpenAI for both, the one key is enough. Another provider's key is never borrowed.
  assert.equal(readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'x', AI_API_KEY: 'shared', SPEECH_PROVIDER: 'openai', SPEECH_MODEL: 'm' }).speech!.key, 'shared');
  assert.throws(() => readConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'claude-key', SPEECH_PROVIDER: 'openai', SPEECH_MODEL: 'm' }), /SPEECH_API_KEY is required/);
  assert.deepEqual(readConfig({ SPEECH_PROVIDER: 'local', SPEECH_MODEL: 'whisper', SPEECH_BASE_URL: 'http://localhost:8000/v1', SPEECH_TIMEOUT_MS: '5000', SPEECH_PER_DAY: '20' }).speech, { provider: 'local', model: 'whisper', key: null, baseUrl: 'http://localhost:8000/v1', timeout: 5000, perDay: 20, hints: true });
  assert.throws(() => readConfig({ SPEECH_PROVIDER: 'openai', SPEECH_API_KEY: 'k' }), /SPEECH_MODEL is required/);
  assert.throws(() => readConfig({ SPEECH_PROVIDER: 'local', SPEECH_MODEL: 'm' }), /SPEECH_BASE_URL is required/);
  assert.throws(() => readConfig({ SPEECH_PROVIDER: 'siri' }), /SPEECH_PROVIDER must be/);
  // A local model is not expected to read photos unless it is said to.
  assert.equal(readConfig({ AI_PROVIDER: 'anthropic' }).ai!.vision, true);
  assert.equal(readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_BASE_URL: 'http://localhost:1/v1' }).ai!.vision, false);
  assert.equal(readConfig({ AI_PROVIDER: 'local', AI_MODEL: 'm', AI_BASE_URL: 'http://localhost:1/v1', AI_VISION: 'true' }).ai!.vision, true);
  assert.equal(readConfig({ AI_PROVIDER: 'openai', AI_MODEL: 'm', AI_API_KEY: 'k', AI_VISION: 'false' }).ai!.vision, false);
  assert.throws(() => readConfig({ AI_PROVIDER: 'anthropic', AI_VISION: 'maybe' }), /AI_VISION/);
});

/* ---------- speech to text, down to the request ---------- */

test('a recording goes to the speech service as a file, with the key in the header only', async () => {
  const seen: { url: string; auth: string | null; form: FormData }[] = [];
  let respond = (): Response => json({ text: '  Buy milk\n tomorrow ' });
  const fetcher: typeof fetch = async (input, init) => { const r = new Request(input as string, init); seen.push({ url: r.url, auth: r.headers.get('authorization'), form: await r.formData() }); return respond(); };
  const t = createTranscriber(speech(), fetcher)!;
  const audio = new Uint8Array([1, 2, 3, 4]);
  assert.equal(await t.transcribe({ audio, type: 'audio/webm', language: 'ur' }), 'Buy milk tomorrow');
  const [call] = seen;
  assert.equal(call!.url, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(call!.auth, `Bearer ${SECRET_KEY}`);
  assert.equal(call!.form.get('model'), 'speech-model');
  assert.equal(call!.form.get('language'), 'ur');
  assert.equal(call!.form.get('response_format'), 'json');
  assert.equal(call!.form.get('prompt'), null, 'no hint, no prompt');
  const file = call!.form.get('file') as File;
  assert.equal(file.name, 'speech.webm'); assert.equal(file.type, 'audio/webm');
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), audio);

  // Without a hint the service tells the language itself. A phone's recording is an .m4a file.
  await t.transcribe({ audio, type: 'audio/mp4', language: null });
  assert.equal(seen[1]!.form.get('language'), null);
  assert.equal((seen[1]!.form.get('file') as File).name, 'speech.m4a');

  respond = () => json({ text: '' }); assert.equal(await t.transcribe({ audio, type: 'audio/webm', language: null }), '', 'nothing was said');
  respond = () => json({ nothing: true }); assert.equal(await t.transcribe({ audio, type: 'audio/webm', language: null }), '');
  respond = () => json({ error: { message: `Incorrect API key provided: ${SECRET_KEY}` } }, 401); assert.equal(await reason(t.transcribe({ audio, type: 'audio/webm', language: null })), 'key');
  respond = () => json({}, 404); assert.equal(await reason(t.transcribe({ audio, type: 'audio/webm', language: null })), 'model');
  respond = () => json({}, 429); assert.equal(await reason(t.transcribe({ audio, type: 'audio/webm', language: null })), 'busy');
  respond = () => json({}, 500); assert.equal(await reason(t.transcribe({ audio, type: 'audio/webm', language: null })), 'http 500');
  respond = () => new Response('<html>'); assert.equal(await reason(t.transcribe({ audio, type: 'audio/webm', language: null })), 'answer');

  // A hint goes along as "prompt", cut from the front when it is long: the end is what weighs most.
  respond = () => json({ text: 'ok' });
  await t.transcribe({ audio, type: 'audio/webm', language: null, hint: 'Call Siobhan, Order metformin.' });
  assert.equal(seen.at(-1)!.form.get('prompt'), 'Call Siobhan, Order metformin.');
  await t.transcribe({ audio, type: 'audio/webm', language: null, hint: `${'x'.repeat(700)}, Most likely.` });
  const long = seen.at(-1)!.form.get('prompt') as string;
  assert.equal(long.length, 600); assert.ok(long.endsWith('Most likely.'));
  // A server that switched hints off sends none.
  await createTranscriber(speech({ hints: false }), fetcher)!.transcribe({ audio, type: 'audio/webm', language: null, hint: 'Call Siobhan.' });
  assert.equal(seen.at(-1)!.form.get('prompt'), null);
  // OpenAI's API takes one language as a hint, and nothing about the person's other languages.
  await t.transcribe({ audio, type: 'audio/webm', language: 'ur', languages: ['ur', 'en'] });
  assert.deepEqual([seen.at(-1)!.form.get('language'), seen.at(-1)!.form.get('languages')], ['ur', null]);
  // A speech server of one's own chooses among the person's languages, with none forced on it.
  await createTranscriber(speech({ provider: 'local', key: null, baseUrl: 'http://localhost:8000/v1' }), fetcher)!.transcribe({ audio, type: 'audio/webm', language: 'ur', languages: ['ur', 'en'] });
  assert.deepEqual([seen.at(-1)!.form.get('language'), seen.at(-1)!.form.get('languages')], [null, 'ur,en']);
  const down = createTranscriber(speech(), async () => { throw new TypeError('fetch failed'); })!;
  assert.equal(await reason(down.transcribe({ audio, type: 'audio/webm', language: null })), 'unreachable');
  const slow = createTranscriber(speech({ timeout: 1000 }), (_u, init) => new Promise((_, reject) => { init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)); }))!;
  assert.equal(await reason(slow.transcribe({ audio, type: 'audio/webm', language: null })), 'timeout');
});

test('a speech server of your own: its address, and no key needed', async () => {
  const seen: { url: string; auth: string | null }[] = [];
  const t = createTranscriber(speech({ provider: 'local', key: null, baseUrl: 'http://localhost:8000/v1/' }), async (input, init) => { const r = new Request(input as string, init); seen.push({ url: r.url, auth: r.headers.get('authorization') }); return json({ text: 'ok' }); })!;
  assert.equal(await t.transcribe({ audio: new Uint8Array([1]), type: 'audio/wav', language: null }), 'ok');
  assert.deepEqual(seen, [{ url: 'http://localhost:8000/v1/audio/transcriptions', auth: null }]);
  assert.equal(createTranscriber(null), null);
  assert.equal(audioKind('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(audioKind('AUDIO/MP4'), 'audio/mp4');
  for (const bad of ['video/mp4', 'text/plain', '', null, 5]) assert.equal(audioKind(bad), null);
});

/* ---------- reading: the answer, and the request each provider gets ---------- */

const LETTER = 'Dear parents,\n\nPlease return the signed slip by Friday. The trip costs “12 euros” per child.\nWe leave early on the 20th.\n\nKind regards';
const found = { tasks: [
  { title: 'Return the signed slip', date: TOMORROW, time: null, from: 'Please return the signed slip by Friday.', guessed: [], unsure: false },
  { title: 'Pay 12 euros', date: null, time: '9:00', from: 'the trip costs "12 euros"  per child', guessed: ['time'], unsure: false },
  { title: 'Be at the gate', date: TOMORROW, time: '7:00', from: 'Gate opens at seven sharp.', guessed: ['time'], unsure: true },
] };

test('what a model read: quotes are kept only when they are really there, and a time needs a day', () => {
  assert.deepEqual(readFound(found, LETTER), [
    { do: 'add', title: 'Return the signed slip', date: TOMORROW, time: null, said: 'Please return the signed slip by Friday.', guessed: [] },
    { do: 'add', title: 'Pay 12 euros', date: null, time: null, said: 'the trip costs "12 euros"  per child', guessed: ['time'] },
    { do: 'add', title: 'Be at the gate', date: TOMORROW, time: '07:00', guessed: ['time'], unsure: true },
  ]);
  // In a photo there is nothing to compare with: the words are taken as read.
  assert.equal((readFound(found, null)![2] as { said: string }).said, 'Gate opens at seven sharp.');
  assert.deepEqual(readFound({ tasks: [] }, LETTER), [], 'nothing to do in it');
  for (const bad of [null, 'text', {}, { tasks: 'none' }, { actions: [] }]) assert.equal(readFound(bad, LETTER), null);
  assert.deepEqual(readFound({ tasks: [null, { title: 'x', date: '20 March', time: 'noon' }] }, ''), [{ do: 'add', title: undefined, date: null, time: null }, { do: 'add', title: 'x', date: null, time: null }]);
});

test('what is offered: each line checked by itself, new tasks only', () => {
  const offer = foundOffer('UTC', [
    ...readFound(found, LETTER)!,
    { do: 'add', title: '', date: null, time: null },
    { do: 'add', title: 'Old news', date: YESTERDAY, time: '10:00', guessed: ['date', 'time'] },
    { do: 'delete', id: 'some-task-id' },
    { do: 'add', title: 'return the signed slip', date: null, time: null },
  ])!;
  assert.equal(offer.kind, 'found');
  assert.deepEqual(offer.actions.map((a) => a.do === 'add' && a.title), ['Return the signed slip', 'Pay 12 euros', 'Be at the gate', 'Old news']);
  assert.deepEqual(offer.actions[1], { do: 'add', title: 'Pay 12 euros', date: null, time: null, said: 'the trip costs "12 euros" per child' }, 'no time, so nothing was guessed');
  assert.deepEqual(offer.actions[2], { do: 'add', title: 'Be at the gate', date: TOMORROW, time: '07:00', guessed: ['time'], unsure: true });
  assert.deepEqual(offer.actions[3], { do: 'add', title: 'Old news', date: null, time: null }, 'a day that has passed is dropped');
  assert.equal(foundOffer('UTC', []), null);
  assert.equal(foundOffer('UTC', [{ do: 'delete', id: 'x' }, { nonsense: true }]), null);
});

type Seen = { url: string; headers: Headers; body: any };
const fakeFetch = (seen: Seen[], respond: (n: number) => Response | Promise<Response>): typeof fetch => async (input, init) => {
  const request = new Request(input as string | URL | Request, init);
  seen.push({ url: request.url, headers: request.headers, body: JSON.parse(await request.text()) });
  return respond(seen.length);
};
const moment = { language: 'en', today: '2026-03-12', weekday: 'Thursday', time: '08:00' };
const PHOTO = Buffer.from('not really a jpeg').toString('base64');

test('OpenAI and local models: a text is read as text, a photo goes along as a picture', async () => {
  const seen: Seen[] = [];
  const completion = (content: string) => json({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] });
  const i = createInterpreter(ai({ timeout: 2000 }), { fetch: fakeFetch(seen, () => completion(JSON.stringify(found))) })!;
  assert.equal(i.vision, true);
  assert.equal((await i.read({ ...moment, text: LETTER }))!.length, 3);
  const [first] = seen;
  assert.equal(first!.body.messages[0].content, `${SYSTEM_READ}\n\n${READ_JSON_ONLY}`);
  assert.deepEqual(JSON.parse(first!.body.messages[1].content), { ...{ today: moment.today, weekday: moment.weekday, time: moment.time, days: daysFrom(moment.today), language: 'en' }, text: LETTER });
  assert.ok(!JSON.stringify(first!.body).includes('"tasks":['), 'the person’s own tasks are not part of the question');

  await i.read({ ...moment, image: { data: PHOTO, type: 'image/jpeg' } });
  const parts = seen[1]!.body.messages[1].content;
  assert.deepEqual(parts.map((p: any) => p.type), ['text', 'image_url']);
  assert.equal(JSON.parse(parts[0].text).text, null);
  assert.equal(parts[1].image_url.url, `data:image/jpeg;base64,${PHOTO}`);
  assert.ok(!JSON.stringify(seen[1]!.body).includes(SECRET_KEY));

  const blank = createInterpreter(ai({ provider: 'local', key: null, baseUrl: 'http://localhost:11434/v1', vision: false }), { fetch: fakeFetch([], () => completion('I see a nice letter.')) })!;
  assert.equal(blank.vision, false);
  assert.equal(await blank.read({ ...moment, text: LETTER }), null, 'no JSON: no answer');
});

test('Claude: reading has its own instructions and its own answer shape; a photo is an image block', async () => {
  const seen: Seen[] = [];
  const message = (text: string, stop = 'end_turn') => json({ id: 'msg_1', type: 'message', role: 'assistant', model: DEFAULT_CLAUDE_MODEL, content: [{ type: 'text', text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });
  let respond = (): Response => message(JSON.stringify(found));
  const i = createInterpreter(ai({ provider: 'anthropic', model: DEFAULT_CLAUDE_MODEL, baseUrl: 'https://claude.test' }), { fetch: fakeFetch(seen, () => respond()) })!;
  assert.equal((await i.read({ ...moment, text: LETTER }))!.length, 3);
  const [first] = seen;
  assert.equal(first!.body.system[0].text, SYSTEM_READ);
  assert.equal(first!.body.system[0].cache_control.type, 'ephemeral');
  assert.deepEqual(first!.body.output_config.format.schema.required, ['tasks']);
  assert.equal(JSON.parse(first!.body.messages[0].content).text, LETTER);

  await i.read({ ...moment, image: { data: PHOTO, type: 'image/png' } });
  const parts = seen[1]!.body.messages[0].content;
  assert.deepEqual(parts[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PHOTO } });
  assert.equal(JSON.parse(parts[1].text).text, null);

  // A message is still asked the old way, now with the task a reminder was about.
  respond = () => message(JSON.stringify({ actions: [{ do: 'done', task: refFor(0), title: null, date: null, time: null, repeat: null, why: null, text: null }], say: null }));
  const task = { id: 'real-task-id-123', title: 'Call mum', date: null, time: null, repeats: false, done: false };
  assert.deepEqual((await i.interpret({ ...moment, text: 'sorted', tasks: [task], about: 'real-task-id-123' }))!.actions, [{ do: 'done', id: 'real-task-id-123' }]);
  assert.equal(seen[2]!.body.system[0].text, SYSTEM);
  assert.deepEqual(seen[2]!.body.output_config.format.schema.required, ['actions', 'say']);
  assert.equal(JSON.parse(seen[2]!.body.messages[0].content).about, refFor(0));
  assert.ok(!JSON.stringify(seen[2]!.body).includes('real-task-id-123'));
  await i.interpret({ ...moment, text: 'sorted', tasks: [task], about: 'a-task-that-is-not-there' });
  assert.equal(JSON.parse(seen[3]!.body.messages[0].content).about, null);

  respond = () => message(JSON.stringify(found), 'refusal');
  assert.equal(await reason(i.read({ ...moment, text: LETTER })), 'stopped: refusal');
});

/* ---------- the whole way, through the server ---------- */

const config: Config = { ...readConfig({}), ai: ai({ perDay: 4 }), speech: speech({ perDay: 3 }) };
let db: Db; let app: Awaited<ReturnType<typeof createApp>>; let plain: Awaited<ReturnType<typeof createApp>>; let blind: Awaited<ReturnType<typeof createApp>>;
let url: string; let plainUrl: string; let blindUrl: string;
let codes: string[] = [];
let heard: Parameters<Transcriber['transcribe']>[0][] = []; let hear: () => string | Promise<string> = () => '';
let shown: Parameters<Interpreter['read']>[0][] = []; let reads: () => unknown[] | null | Promise<unknown[] | null> = () => null;
let asked: Parameters<Interpreter['interpret']>[0][] = []; let next: () => Answer | null = () => null;
const ears: Transcriber = { transcribe: async (input) => { heard.push(input); return hear(); } };
const model: Interpreter = { vision: true, read: async (input) => { shown.push(input); return reads(); }, interpret: async (q) => { asked.push(q); return next(); } };
const logs: string[] = [];

before(async () => {
  db = await connectEmbedded(null);
  await migrate(db);
  const senders = { email: async (_to: string, code: string) => { codes.push(code); }, phone: async () => {} };
  app = await createApp({ db, config: { ...config, devCodes: false }, senders, interpreter: model, transcriber: ears });
  plain = await createApp({ db, config: { ...config, ai: null, speech: null, devCodes: false }, senders });
  blind = await createApp({ db, config: { ...config, devCodes: false }, senders, interpreter: { ...model, vision: false }, transcriber: null });
  for (const a of [app, plain, blind]) await a.listen({ port: 0, host: '127.0.0.1' });
  [url, plainUrl, blindUrl] = [app, plain, blind].map((a) => `http://127.0.0.1:${(a.server.address() as AddressInfo).port}`) as [string, string, string];
});
after(async () => { for (const a of [app, plain, blind]) await a.close(); await db.close(); });
beforeEach(async () => { heard = []; hear = () => ''; shown = []; reads = () => null; asked = []; next = () => null; codes = []; logs.length = 0; for (const t of ['users', 'login_codes', 'rate_limits']) await db.query(`DELETE FROM ${t}`); });

async function person(base = url) {
  const open = createApi({ baseUrl: base });
  const { challengeId } = await open.startCode(`p${generateId().slice(0, 8)}@example.com`, 'en');
  const { token } = await open.verifyCode(challengeId, codes.at(-1)!, 'Test phone');
  const me: Api = createApi({ baseUrl: base, getToken: () => token });
  let context: Context = null;
  const say = async (text: string, more: { about?: string } = {}) => { const r = await me.message({ id: generateId(), text, timeZone: 'UTC', locale: null, language: 'en', context, since: 0, ops: [], ...more }); context = r.context; return r; };
  const tasks = async () => ((await me.exportData()).tasks as any[]).map((t) => ({ id: t.id as string, title: t.title as string, status: t.state.status as string, dueDate: t.due.dueDate as string | null, dueTime: t.due.dueTime as string | null }));
  const post = (path: string, body: unknown) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { me, say, tasks, post };
}
const status = async (p: Promise<unknown>) => { try { await p; return 200; } catch (e) { return (e as { status?: number }).status; } };
const SOUND = Buffer.from('pretend this is a recording').toString('base64');
const here = { timeZone: 'UTC', locale: null, language: 'en' };

test('the app is told what the server can do: talk, read photos; and nothing more', async () => {
  const full = await createApi({ baseUrl: url }).config();
  assert.deepEqual([full.ai, full.voice, full.photo], [true, true, true]);
  const none = await createApi({ baseUrl: plainUrl }).config();
  assert.deepEqual([none.ai, none.voice, none.photo], [false, false, false]);
  const some = await createApi({ baseUrl: blindUrl }).config();
  assert.deepEqual([some.ai, some.voice, some.photo], [true, false, false]);
  for (const secret of [SECRET_KEY, 'some-model', 'speech-model', 'openai']) assert.ok(!JSON.stringify(full).includes(secret), secret);
});

test('a recording becomes text, and the text is all that is kept anywhere', async () => {
  const p = await person();
  hear = () => 'call the bank tomorrow at ten';
  assert.deepEqual(await p.me.voice({ audio: SOUND, type: 'audio/webm;codecs=opus', language: 'en' }), { text: 'call the bank tomorrow at ten' });
  assert.equal(heard[0]!.type, 'audio/webm');
  assert.equal(heard[0]!.language, null, 'English is the default, not a hint');
  assert.equal(Buffer.from(heard[0]!.audio).toString(), 'pretend this is a recording');
  await p.me.voice({ audio: SOUND, type: 'audio/mp4', language: 'ur' });
  assert.equal(heard[1]!.language, 'ur');
  assert.equal(heard[0]!.hint, null, 'nothing on the list yet: no hint');
  // The phone then sends the words like any typed message.
  await p.say('call the bank tomorrow at ten');
  assert.deepEqual((await p.tasks()).map((t) => [t.title, t.dueDate, t.dueTime]), [['Call the bank', TOMORROW, '10:00']]);
  // Nothing of the recording is in the database.
  const rows = await db.query<{ data: unknown }>('SELECT data FROM records');
  assert.ok(!JSON.stringify(rows).includes(SOUND));

  // From now on the names on the list go along, soonest last, each once, without a separator inside one.
  const q = await person();
  await q.say('call the bank tomorrow at ten'); await q.say('order the metformin refill next week'); await q.say('swap shifts with Tjaša, Aoife and Ken tomorrow');
  await q.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' });
  const names = (heard.at(-1)!.hint as string).replace(/\.$/, '').split(', ');
  assert.deepEqual(new Set(names), new Set(['Order the metformin refill', 'Swap shifts with Tjaša Aoife and Ken', 'Call the bank']));
  assert.equal(names[0], 'Order the metformin refill', 'what is furthest off comes first, what is soonest last');

  // The person's languages go along, most likely first: their choice for tasks, the app's, the ones they
  // wrote in, their phone's; English last. Anything that is not a language code from the phone is dropped.
  const r = await person();
  // What the person said reaches the server the way the phone sends it: as a message of theirs, with the request.
  const urdu = 'کل صبح دس بجے ڈاکٹر کو فون کرنا ہے'; const said = generateId();
  await r.me.message({ id: said, text: urdu, timeZone: 'UTC', locale: null, language: 'en', context: null, since: 0, ops: [{ id: generateId(), kind: 'message', rid: said, at: Date.now(), set: { body: userMessage(urdu, 'en', new Date().toISOString()) } }] } as any);
  await r.me.sync({ since: 0, ops: [{ id: generateId(), kind: 'settings', rid: 'main', at: Date.now() + 5000, set: { taskLanguage: 'ar' } }] } as any);
  await r.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en', languages: ['fr', 'de', '<script>', 'english'] } as any);
  assert.deepEqual(heard.at(-1)!.languages, ['ar', 'en', 'ur', 'fr', 'de']);

  hear = () => 'x'.repeat(5000);
  assert.equal((await p.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' })).text.length, 1000, 'never longer than a message may be');
});

test('a recording is refused when it is no recording, too long, not signed in, or one too many', async () => {
  const p = await person();
  assert.equal(await status(createApi({ baseUrl: url }).voice({ audio: SOUND, type: 'audio/webm', language: 'en' })), 401);
  for (const bad of [{ audio: SOUND, type: 'video/mp4' }, { audio: '', type: 'audio/webm' }, { audio: 'not base64!', type: 'audio/webm' }, { type: 'audio/webm' }, { audio: Buffer.alloc(MAX_AUDIO + 1).toString('base64'), type: 'audio/webm' }]) {
    assert.equal((await p.post('/v1/voice', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await p.post('/v1/voice', { audio: Buffer.alloc(6 * 1024 * 1024).toString('base64'), type: 'audio/webm' })).status, 413);
  assert.equal(heard.length, 0, 'none of those reached the speech service');
  // A server without a speech service says so.
  const q = await person(plainUrl);
  assert.equal(await status(q.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' })), 404);

  hear = () => { throw new AiFailure('busy'); };
  assert.equal(await status(p.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' })), 502);
  hear = () => 'ok';
  await p.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' }); await p.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' });
  assert.equal(await status(p.me.voice({ audio: SOUND, type: 'audio/webm', language: 'en' })), 429, 'three a day in this test');
});

test('a shared text: the model reads it, the server checks it, and nothing is stored', async () => {
  const p = await person();
  reads = () => readFound(found, LETTER);
  const got = await p.me.read({ text: LETTER, ...here });
  assert.equal(got.read, true);
  assert.equal(got.offer!.kind, 'found');
  assert.deepEqual((got.offer!.actions as any[]).map((a) => [a.title, a.date, a.time, Boolean(a.unsure)]), [['Return the signed slip', TOMORROW, null, false], ['Pay 12 euros', null, null, false], ['Be at the gate', TOMORROW, '07:00', true]]);
  assert.equal(shown[0]!.text, LETTER);
  assert.equal(shown[0]!.today, TODAY);
  assert.equal('tasks' in shown[0]!, false);
  assert.deepEqual(await p.tasks(), [], 'nothing was added');
  assert.ok(!JSON.stringify(await db.query('SELECT data FROM records')).includes('signed slip'));

  reads = () => [];
  assert.deepEqual(await p.me.read({ text: 'Happy birthday!', ...here }), { read: true, offer: null });
  // No usable answer, or a failure: the phone is told that nobody read it.
  reads = () => null;
  assert.deepEqual(await p.me.read({ text: LETTER, ...here }), { read: false, offer: null });
  reads = () => { throw new AiFailure('timeout'); };
  assert.deepEqual(await p.me.read({ text: LETTER, ...here }), { read: false, offer: null });
  // That was four: the daily limit is shared with messages, and after it nobody is asked.
  reads = () => readFound(found, LETTER);
  assert.deepEqual(await p.me.read({ text: LETTER, ...here }), { read: false, offer: null });
  assert.equal(shown.length, 4);
});

test('a photo: read when the model can see, refused when it is no picture', async () => {
  const p = await person();
  reads = () => [{ do: 'add', title: 'Milk', date: null, time: null }, { do: 'add', title: 'Bulbs', date: null, time: null, unsure: true, said: 'bu1bs' }];
  const got = await p.me.read({ image: PHOTO, type: 'image/jpeg', ...here });
  assert.deepEqual((got.offer!.actions as any[]).map((a) => [a.title, Boolean(a.unsure)]), [['Milk', false], ['Bulbs', true]]);
  assert.deepEqual(shown[0]!.image, { data: PHOTO, type: 'image/jpeg' });
  for (const bad of [{ image: PHOTO, type: 'image/svg+xml' }, { image: PHOTO }, { image: 'not base64!', type: 'image/png' }, { image: '', type: 'image/png' }, { text: '   ' }, {}, { text: 5 }]) {
    assert.equal((await p.post('/v1/read', { ...here, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal(await status(createApi({ baseUrl: url }).read({ text: LETTER, ...here })), 401);
  assert.equal(shown.length, 1);
  // A model that can't see, or no model at all: the phone is told, and nothing is sent anywhere.
  const q = await person(blindUrl);
  assert.deepEqual(await q.me.read({ image: PHOTO, type: 'image/jpeg', ...here }), { read: false, offer: null });
  assert.equal((await q.me.read({ text: LETTER, ...here })).read, true, 'it still reads text');
  const r = await person(plainUrl);
  assert.deepEqual(await r.me.read({ text: LETTER, ...here }), { read: false, offer: null });
  assert.equal(shown.length, 2);
});

test('an answer to a reminder is about that task, for the rules and for the model', async () => {
  const p = await person();
  await p.say('call the bank today at 11'); await p.say('buy bread today');
  const bank = (await p.tasks()).find((t) => t.title === 'Call the bank')!;
  await p.say('tomorrow at 5', { about: bank.id });
  const moved = (await p.tasks()).find((t) => t.id === bank.id)!;
  assert.deepEqual([moved.dueDate, moved.dueTime], [TOMORROW, '17:00']);
  assert.equal((await p.tasks()).length, 2);
  assert.equal(asked.length, 0, 'the rules understood it');

  // What the rules could only keep as a new task goes to the model, which is told which task it is about.
  next = () => ({ actions: [{ do: 'done', id: bank.id }] });
  await p.say('sorted that out with them on the phone just now', { about: bank.id });
  assert.equal(asked.at(-1)!.about, bank.id);
  assert.equal((await p.tasks()).find((t) => t.id === bank.id)!.status, 'completed');
  assert.equal((await p.tasks()).length, 2, 'no task called “sorted that out…”');
  // The same words typed in the app, about nothing in particular, are a task as always.
  await p.say('sorted that out with them on the phone just now');
  assert.equal((await p.tasks()).length, 3);
  assert.equal(asked.length, 1);
  // And without a usable answer from the model, the rules' reading stands.
  next = () => null;
  await p.say('they never picked up', { about: bank.id });
  assert.ok((await p.tasks()).some((t) => t.title === 'They never picked up'));

  // A task that isn't there, or isn't this person's, is simply not used.
  const other = await person();
  await other.say('water the plants', { about: bank.id });
  assert.deepEqual((await other.tasks()).map((t) => t.title), ['Water the plants']);
  assert.equal((await p.post('/v1/messages', { id: generateId(), text: 'buy eggs', ...here, context: null, since: 0, ops: [], about: { $ne: null } })).status, 200);
});
