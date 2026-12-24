/** Runs on an in-memory database, or on a real one with TEST_DATABASE_URL (which it empties). */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApi, createClient, deriveId, generateId, toDateKey, type Api, type Op, MAX_CONTEXT } from '@justtell/core';
import { createApp } from '../src/app.ts';
import { safeTimeZone } from '../src/assistant.ts';
import { readDestination } from '../src/auth.ts';
import { readConfig, type Config } from '../src/config.ts';
import { connectEmbedded, connectPostgres, migrate, type Db } from '../src/db.ts';
import { createSenders } from '../src/senders.ts';
import { cleanUp } from '../src/sync.ts';

const config: Config = { ...readConfig({}), googleClientIds: ['web-client', 'ios-client'], devCodes: false };
const sent: { to: string; code: string; language: string }[] = [];
let sendFails = false;
const send = async (to: string, code: string, language: string) => { if (sendFails) throw new Error('mailbox on fire'); sent.push({ to, code, language }); };

let db: Db; let app: Awaited<ReturnType<typeof createApp>>; let url: string;
const { publicKey, privateKey } = await generateKeyPair('RS256');
const googleKeys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });

before(async () => {
  db = process.env.TEST_DATABASE_URL ? connectPostgres(process.env.TEST_DATABASE_URL) : await connectEmbedded(null);
  await migrate(db);
  assert.deepEqual(await migrate(db), [], 'migrations run once');
  app = await createApp({ db, config, senders: { email: send, phone: send }, googleKeys });
  await app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
after(async () => { await app.close(); await db.close(); });
beforeEach(async () => { sent.length = 0; sendFails = false; for (const t of ['users', 'login_codes', 'rate_limits']) await db.query(`DELETE FROM ${t}`); });

const api = (token: string | null = null): Api => createApi({ baseUrl: url, getToken: () => token });
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return `${e.status} ${e.code}`; } };
async function signIn(email: string) {
  const { challengeId } = await api().startCode(email, 'en');
  const r = await api().verifyCode(challengeId, sent.at(-1)!.code, 'Test phone');
  return { ...r, api: api(r.token) };
}
const google = (claims: object, { audience = 'web-client', issuer = 'https://accounts.google.com', expires = '1h', key = privateKey } = {}) =>
  new SignJWT({ ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(expires).sign(key);
const op = (set: object, more: Partial<Op> = {}): Op => ({ id: generateId(), kind: 'task', rid: generateId(), at: Date.now(), set, ...more });

test('email sign-in: new account, then the same account again', async () => {
  const a = await signIn('  Sana@Example.com ');
  assert.equal(sent[0]!.to, 'sana@example.com');
  assert.equal(a.isNew, true); assert.equal(a.user.name, null); assert.equal(a.user.email, 'sana@example.com');
  assert.equal((await a.api.updateMe({ name: '  Sana   <b>Khan ' })).user.name, 'Sana bKhan');
  assert.equal(await code(a.api.updateMe({ name: '  ' })), '400 name');
  await db.query('DELETE FROM rate_limits');
  const b = await signIn('SANA@example.com');
  assert.equal(b.isNew, false); assert.equal(b.user.id, a.user.id); assert.equal(b.user.name, 'Sana bKhan');
  assert.notEqual(a.token, b.token);
});

test('a code works once, five wrong tries end it, and it expires', async () => {
  const first = await api().startCode('a@example.com', 'en');
  const right = sent[0]!.code; const wrong = right === '000000' ? '111111' : '000000';
  assert.match(right, /^\d{6}$/);
  for (let i = 0; i < 4; i++) assert.equal(await code(api().verifyCode(first.challengeId, wrong)), '400 wrong_code');
  assert.equal(await code(api().verifyCode(first.challengeId, wrong)), '400 code_expired');
  assert.equal(await code(api().verifyCode(first.challengeId, right)), '400 code_expired', 'even the right code is too late');
  await db.query('DELETE FROM rate_limits');
  const second = await api().startCode('a@example.com', 'en');
  assert.equal(await code(api().verifyCode(second.challengeId, ` ${sent[1]!.code.slice(0, 3)} ${sent[1]!.code.slice(3)} `)), 'ok');
  assert.equal(await code(api().verifyCode(second.challengeId, sent[1]!.code)), '400 code_expired');
  await db.query('DELETE FROM rate_limits');
  const third = await api().startCode('a@example.com', 'en');
  await db.query("UPDATE login_codes SET expires_at = now() - interval '1 second'");
  assert.equal(await code(api().verifyCode(third.challengeId, sent[2]!.code)), '400 code_expired');
  for (const id of ['', 'x', "' OR 1=1", generateId()]) assert.equal(await code(api().verifyCode(id, '123456')), '400 code_expired');
});

test('asking for codes too often is refused, per address and per network', async () => {
  await api().startCode('b@example.com', 'en');
  assert.equal(await code(api().startCode('b@example.com', 'en')), '429 too_many');
  for (let i = 0; i < 18; i++) await api().startCode(`x${i}@example.com`, 'en');
  assert.equal(await code(api().startCode('new@example.com', 'en')), '429 too_many');
});

test('the answer does not reveal whether an address has an account', async () => {
  await signIn('known@example.com'); await db.query('DELETE FROM rate_limits');
  const shape = async (to: string) => { const r = await api().startCode(to, 'en'); return Object.keys(r).sort().join(); };
  assert.equal(await shape('known@example.com'), await shape('unknown@example.com'));
});

test('when a code cannot be sent the person is told, and can try again', async () => {
  sendFails = true;
  assert.equal(await code(api().startCode('c@example.com', 'en')), '422 send_failed');
  assert.equal((await db.query('SELECT 1 FROM login_codes')).length, 0);
});

test('addresses and phone numbers', () => {
  const read = (s: unknown, c: string[] = []) => { try { const d = readDestination(s, c); return `${d.type}:${d.value}`; } catch (e: any) { return e.code; } };
  assert.equal(read('+92 300 1234567'), 'phone:+923001234567');
  assert.equal(read('0092 (300) 123-4567'), 'phone:+923001234567');
  assert.equal(read('＋92３００1234567'), 'phone:+923001234567');
  assert.equal(read('0300 1234567'), 'phone_country');
  assert.equal(read('+92 12'), 'bad_destination');
  assert.equal(read('+92 300 1234567', ['US']), 'phone_off');
  assert.equal(read('+1 202 555 0143', ['US']), 'phone:+12025550143');
  for (const bad of ['', 'hello', 'a@b', 'a b@c.com', 'a@@b.com', 'a@b..com', '.a@b.com', 'a@b.com,c@d.com', 'a@b.com\nBcc: x@y.com', null, 5, {}, 'x'.repeat(300) + '@a.com']) assert.equal(read(bad), 'bad_destination', String(bad));
});

test('phone sign-in', async () => {
  const { challengeId } = await api().startCode('+92 300 1234567', 'ur');
  assert.deepEqual([sent[0]!.to, sent[0]!.language], ['+923001234567', 'ur']);
  const r = await api().verifyCode(challengeId, sent[0]!.code);
  assert.equal(r.user.phone, '+923001234567'); assert.equal(r.user.email, null);
});

test('Google sign-in checks who the token is from and for', async () => {
  const me = { sub: 'g1', email: 'Ali@gmail.com', email_verified: true, name: 'Ali' };
  const r = await api().google(await google(me));
  assert.equal(r.isNew, true); assert.deepEqual([r.user.name, r.user.email, r.user.google], ['Ali', 'ali@gmail.com', true]);
  assert.equal((await api().google(await google(me, { audience: 'ios-client' }))).user.id, r.user.id);
  const stranger = await generateKeyPair('RS256');
  for (const bad of [await google(me, { audience: 'other-app' }), await google(me, { issuer: 'https://evil.example' }), await google(me, { expires: '-1m' }), await google(me, { key: stranger.privateKey }), 'x.y.z', '', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJnMSJ9.']) assert.equal(await code(api().google(bad)), '400 google_failed');
});

test('Google only joins an existing email account when Google runs that address', async () => {
  const gmail = await signIn('sara@gmail.com'); const other = await signIn('sara@company.com');
  assert.equal((await api().google(await google({ sub: 'g2', email: 'sara@gmail.com', email_verified: true }))).user.id, gmail.user.id);
  const outside = await api().google(await google({ sub: 'g3', email: 'sara@company.com', email_verified: true }));
  assert.notEqual(outside.user.id, other.user.id); assert.equal(outside.user.email, null);
  assert.notEqual((await api().google(await google({ sub: 'g4', email: 'sara@gmail.com', email_verified: false }))).user.id, gmail.user.id);
  assert.equal((await api().google(await google({ sub: 'g5', email: 'sara@company.com', email_verified: true, hd: 'company.com' }))).user.id, other.user.id);
});

test('two phones signing up with the same address at once get one account', async () => {
  const tokens = await Promise.all([1, 2, 3].map(async () => api().google(await google({ sub: 'same', email: 'same@gmail.com', email_verified: true }))));
  assert.equal(new Set(tokens.map((t) => t.user.id)).size, 1);
  assert.equal((await db.query('SELECT 1 FROM users')).length, 1);
});

test('sessions: needed everywhere, end on sign-out and after 90 unused days', async () => {
  const a = await signIn('d@example.com');
  for (const bad of [null, 'nope', 'A'.repeat(43)]) for (const call of [() => api(bad).me(), () => api(bad).sync({ since: 0, ops: [] }), () => api(bad).exportData(), () => api(bad).deleteAccount(), () => api(bad).message({})]) assert.equal(await code(call()), '401 signed_out');
  assert.equal((await db.query("SELECT 1 FROM sessions WHERE encode(token_hash, 'escape') LIKE '%' || $1 || '%'", [a.token])).length, 0);
  await db.query("UPDATE sessions SET last_used = now() - interval '80 days', expires_at = now() + interval '10 days'");
  assert.equal(await code(a.api.me()), 'ok');
  assert.equal((await db.query("SELECT 1 FROM sessions WHERE expires_at > now() + interval '89 days'")).length, 1, 'using it extends it');
  await a.api.signOut(); assert.equal(await code(a.api.me()), '401 signed_out');
  await db.query('DELETE FROM rate_limits');
  const b = await signIn('d@example.com'); await db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
  assert.equal(await code(b.api.me()), '401 signed_out');
});

test('people only ever see their own data', async () => {
  const a = await signIn('one@example.com'); const b = await signIn('two@example.com'); const rid = generateId();
  await a.api.sync({ since: 0, ops: [op({ title: 'Secret of one' }, { rid })] });
  assert.deepEqual((await b.api.sync({ since: 0, ops: [] })).records, []);
  await b.api.sync({ since: 0, ops: [op({ title: 'Same id, other person' }, { rid })] });
  assert.equal((await a.api.sync({ since: 0, ops: [] })).records[0]!.data.title, 'Secret of one');
  assert.ok(!JSON.stringify(await b.api.exportData()).includes('Secret of one'));
});

test('deleting the account removes everything', async () => {
  const a = await signIn('gone@example.com');
  await a.api.sync({ since: 0, ops: [op({ title: 'x' })] }); await a.api.deleteAccount();
  for (const t of ['users', 'identities', 'sessions', 'records']) assert.equal((await db.query(`SELECT 1 FROM ${t}`)).length, 0, t);
  assert.equal(await code(a.api.me()), '401 signed_out');
});

function phone(token: string, storage = memory(), online = { yes: true }) {
  const real = api(token);
  const { ApiError } = core;
  const guard = <T extends (...a: any[]) => Promise<any>>(fn: T) => ((...a: any[]) => (online.yes ? fn(...a) : Promise.reject(new ApiError('offline')))) as T;
  return createClient({ storage, api: { sync: guard(real.sync), message: guard(real.message) }, autoSync: false, timeZone: () => 'Asia/Karachi' });
}
const core = await import('@justtell/core');
function memory() {
  let records = new Map<string, any>(); let ops: any[] = []; let meta = {};
  return { load: async () => ({ records: [...records.values()], ops, meta }), wipe: async () => { records = new Map(); ops = []; meta = {}; },
    save: async (c: any) => { for (const r of c.records || []) records.set(`${r.kind}:${r.id}`, r); for (const [k, i] of c.forget || []) records.delete(`${k}:${i}`); if (c.removeOps) ops = ops.filter((o) => !c.removeOps.includes(o.id)); ops.push(...(c.addOps || [])); meta = { ...meta, ...c.meta }; } };
}

test('two real clients stay in step through the server', async () => {
  const { token, user } = await signIn('sync@example.com');
  const wifi = { yes: true }; const a = phone(token); const b = phone(token, memory(), wifi);
  await a.init(user.id); await b.init(user.id);
  const t = a.tasks.createTask({ title: 'Plan trip', dueDate: '2031-05-01', repeat: { freq: 'week', days: [1, 4] } });
  await a.sync(); await b.sync();
  assert.deepEqual(b.tasks.getTask(t.id)!.repeat!.days, [1, 4]);
  wifi.yes = false;
  b.tasks.updateTask(t.id, { priority: 'high' }); const offline = await b.sendMessage('Buy milk tomorrow');
  assert.equal(offline!.log[0]!.type, 'ADDED'); assert.equal(b.status().online, false);
  a.tasks.updateTask(t.id, { title: 'Plan the trip' }); await a.sync();
  wifi.yes = true; await b.sync(); await a.sync();
  for (const c of [a, b]) assert.deepEqual(c.tasks.getTasks().map((x) => [x.title, x.priority]).sort(), [['Buy milk', 'medium'], ['Plan the trip', 'high']]);
  const reply = await a.sendMessage('mark buy milk as done'); await b.sync();
  assert.equal(reply!.log[0]!.type, 'COMPLETED');
  assert.equal(b.tasks.getTasks().find((x) => x.title === 'Buy milk')!.status, 'completed');
  assert.equal(b.messages().length, 4);
});

test('many phones writing at the same moment lose nothing', async () => {
  const { api: me } = await signIn('busy@example.com');
  const seen = await Promise.all(Array.from({ length: 24 }, (_, i) => me.sync({ since: 0, ops: [op({ title: `T${i}` }), op({ title: `U${i}` })] })));
  const all = await me.sync({ since: 0, ops: [] });
  assert.equal(all.records.length, 48); assert.equal(all.rev, 48);
  assert.equal(new Set(seen.map((s) => s.rev)).size, 24, 'each write has its own place in the order');
});

test('pages, refused changes, wrong clocks and a restored backup', async () => {
  const { api: me } = await signIn('edge@example.com');
  for (let i = 0; i < 3; i++) await me.sync({ since: 0, ops: Array.from({ length: 200 }, (_, n) => op({ title: `T${i}-${n}` })) });
  const first = await me.sync({ since: 0, ops: [] }); assert.equal(first.more, true); assert.equal(first.records.length, 500);
  const second = await me.sync({ since: first.rev, ops: [] }); assert.equal(second.more, false); assert.equal(second.records.length, 100);
  assert.equal((await me.sync({ since: 1e9, ops: [] })).records.length, 500, 'ahead of the server: start over');
  const bad = op({ title: '' }); const good = op({ title: 'Good' });
  const mixed = await me.sync({ since: second.rev, ops: [bad, good, { ...good, id: 'k', kind: 'user' as any }] });
  assert.deepEqual(mixed.rejected, [bad.id, 'k']); assert.equal(mixed.records.length, 1);
  const future = op({ title: 'From the future' }, { at: Date.now() + 9e9 });
  assert.ok((await me.sync({ since: mixed.rev, ops: [future] })).records[0]!.times.title! <= Date.now() + 61_000);
  assert.equal(await code(me.sync({ since: 0, ops: Array.from({ length: 251 }, () => op({ title: 'x' })) })), '413 too_large');
  assert.equal(await code(me.sync({ since: 0, ops: 'x' as any })), '400 bad_request');
});

test('messages use the time zone and language of the person', async () => {
  const { api: me } = await signIn('tz@example.com');
  const ask = (text: string, timeZone: string, more = {}) => me.message({ id: generateId(), text, timeZone, locale: 'en-US', language: 'en', context: null, since: 0, ops: [], ...more });
  const zones = ['Pacific/Kiritimati', 'Asia/Karachi', 'America/Los_Angeles', 'Pacific/Pago_Pago', 'UTC'];
  const replies = await Promise.all(zones.map((z, i) => ask(`Task ${'ABCDE'[i]} tomorrow at 5pm`, z)));
  replies.forEach((r, i) => {
    const local = new Date(new Date().toLocaleString('en-US', { timeZone: zones[i] })); local.setDate(local.getDate() + 1);
    const task = r.records.find((x) => x.kind === 'task' && x.data.title === `Task ${'ABCDE'[i]}`)!;
    assert.deepEqual([task.data.due.dueDate, task.data.due.dueTime], [toDateKey(local), '17:00'], zones[i]);
    assert.match(r.reply.text, /tomorrow at 5:00/);
  });
  assert.equal((await ask('کل شام 5 بجے امی کو فون کرنا', 'Asia/Karachi', { language: 'ur' })).reply.lang, 'ur');
  assert.equal((await ask('Comprar pan mañana', 'nonsense/zone')).reply.lang, 'es');
  assert.equal(safeTimeZone('Asia/Karachi'), 'Asia/Karachi'); assert.equal(safeTimeZone('../etc'), 'UTC'); assert.equal(safeTimeZone(5), 'UTC');
});

test('sending the same message twice does it once', async () => {
  const { api: me } = await signIn('twice@example.com'); const id = generateId();
  const body = { id, text: 'Call Sam tomorrow, buy bread', timeZone: 'UTC', locale: null, language: 'en', context: null, since: 0, ops: [] };
  const [a, b] = await Promise.all([me.message(body), me.message(body)]);
  assert.equal(a.reply.text, b.reply.text); assert.equal(a.reply.id, deriveId(`${id}|reply`));
  assert.equal((await me.sync({ since: 0, ops: [] })).records.filter((r) => r.kind === 'task').length, 2);
  for (const bad of [{ ...body, text: '' }, { ...body, text: 'x'.repeat(1001) }, { ...body, id: '../' }, { ...body, context: 'x'.repeat(MAX_CONTEXT) }, []]) assert.equal(await code(me.message(bad)), '400 bad_request');
});

test('reports on tasks, and undo, across messages', async () => {
  const { api: me } = await signIn('reports@example.com'); let context: unknown = null;
  const say = async (text: string) => { const r = await me.message({ id: generateId(), text, timeZone: 'UTC', locale: null, language: 'en', context, since: 0, ops: [] }); context = r.context; return r; };
  const stages = async () => Object.fromEntries((await me.sync({ since: 0, ops: [] })).records.filter((r) => r.kind === 'task' && !r.data.deletedAt).map((r) => [r.data.title, [r.data.stage].flat().map((x: any) => x?.stage ?? x?.id ?? x)[0]]));
  await say('Write the report tomorrow, fix the tap on Friday');
  const before = await stages(); assert.equal(Object.keys(before).length, 2);
  const { reply } = await say('I finished the report, the tap is in progress, and I need to buy bread');
  assert.deepEqual(reply.log.map((l) => l.type), ['COMPLETED', 'UPDATED', 'ADDED']);
  const after = await stages(); assert.equal(Object.keys(after).length, 3); assert.notDeepEqual(after, before);
  await say('undo'); assert.deepEqual(await stages(), before);
});

test('export has everything, and clean-up removes what was deleted long ago', async () => {
  const { api: me } = await signIn('export@example.com');
  const old = op({ title: 'Deleted long ago', deletedAt: '2020-01-01T00:00:00.000Z' }); const recent = op({ title: 'Deleted now', deletedAt: new Date().toISOString() });
  await me.sync({ since: 0, ops: [op({ title: 'Here' }), old, recent] });
  await me.message({ id: generateId(), text: 'hello', timeZone: 'UTC', locale: null, language: 'en', context: null, since: 0, ops: [] });
  const file = await me.exportData();
  assert.deepEqual(file.tasks.map((t: any) => t.title), ['Here']); assert.equal(file.messages.length, 1); assert.equal(file.account.email, 'export@example.com');
  await me.sync({ since: 0, ops: [op({ chatClearedAt: new Date(Date.now() + 1000).toISOString() }, { kind: 'settings', rid: 'main' })] });
  await cleanUp(db); await cleanUp(db);
  const { records } = await me.sync({ since: 0, ops: [] });
  assert.equal(records.filter((r) => r.kind === 'message').length, 0);
  assert.deepEqual(records.find((r) => r.id === old.rid)!.data, { deletedAt: '2020-01-01T00:00:00.000Z' });
  assert.equal(records.find((r) => r.id === recent.rid)!.data.title, 'Deleted now');
});

test('bad requests get a short answer, never details', async () => {
  const raw = (path: string, init: RequestInit) => fetch(url + path, init).then(async (r) => [r.status, await r.text()]);
  assert.deepEqual(await raw('/v1/auth/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' }), [400, '{"error":"bad_request"}']);
  assert.deepEqual(await raw('/v1/auth/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'null' }), [400, '{"error":"bad_request"}']);
  assert.deepEqual(await raw('/nothing', {}), [404, '{"error":"not_found"}']);
  assert.deepEqual(await raw('/health', {}), [200, '{"ok":true}']);
  const cors = async (origin: string) => (await fetch(`${url}/v1/config`, { headers: { origin } })).headers.get('access-control-allow-origin');
  assert.equal(await cors('http://localhost:8081'), 'http://localhost:8081'); assert.equal(await cors('https://evil.example'), null);
});

test('settings: production refuses to start half set up', () => {
  assert.throws(() => readConfig({ NODE_ENV: 'production' }), /APP_SECRET[\s\S]*DATABASE_URL[\s\S]*Nobody could sign in/);
  const ok = { NODE_ENV: 'production', APP_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgres://x', SMTP_URL: 'smtp://x', MAIL_FROM: 'a@b.c' };
  assert.equal(readConfig(ok).devCodes, false);
  assert.throws(() => readConfig({ ...ok, TWILIO_FROM: '+1' }), /together/);
  assert.equal(createSenders(readConfig(ok)).phone, null, 'phone sign-in is only offered when it can work');
});

test('text messages go to Twilio in the language of the person', async () => {
  let request: any; const answers = [201, 500];
  const fake = (async (u: string, init: any) => { request = { u, ...init }; return new Response('{}', { status: answers.shift()! }); }) as typeof fetch;
  const { phone: sms } = createSenders({ ...config, twilio: { accountSid: 'AC1', authToken: 'secret', from: '+15550000' } }, fake);
  await sms!('+923001234567', '123456', 'ur');
  assert.equal(request.u, 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
  assert.equal(request.body.get('To'), '+923001234567'); assert.match(request.body.get('Body'), /123456 آپ/);
  await assert.rejects(sms!('+923001234567', '123456', 'en'), /500/);
});
