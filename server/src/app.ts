import cors from '@fastify/cors';
import Fastify, { type FastifyRequest } from 'fastify';
import type { JWTVerifyGetKey } from 'jose';
import { LANGUAGES, MAX_CONTEXT, MAX_MESSAGE, replyId, type Message } from '@justtell/core';
import { AiFailure, createInterpreter, fillName, type Answer, type Interpreter } from './ai/index.ts';
import { answer, planMoment, planOffer, safeTimeZone, type MessageRequest, type Moment } from './assistant.ts';
import { cleanName, createAuth, type Session } from './auth.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { Refused } from './errors.ts';
import { createBurstLimit, createLimits } from './limits.ts';
import { createSenders, type Senders } from './senders.ts';
import { allRecords, applyOps, changesSince, lockUser } from './sync.ts';

export interface AppOptions { db: Db; config: Config; senders?: Senders; googleKeys?: JWTVerifyGetKey; logger?: boolean; /** For tests: a model that is not a real one. */ interpreter?: Interpreter | null }
type Body = Record<string, unknown>;

export async function createApp({ db, config, senders = createSenders(config), googleKeys, logger = false, interpreter = createInterpreter(config.ai) }: AppOptions) {
  const hops = config.trustProxy;
  const app = Fastify({
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: typeof hops === 'number' ? (_address: string, hop: number) => hop < hops : hops,
    // Only what is needed to find a fault: no addresses, no contents, no tokens.
    ...(logger ? { logger: { level: 'info', serializers: { req: (r: { method?: string; routeOptions?: { url?: string } }) => ({ method: r.method, url: r.routeOptions?.url || 'unknown' }) } } } : {}),
  });
  const limit = createLimits(db, config.secret);
  const auth = createAuth({ db, config, senders, limit, ...(googleKeys ? { googleKeys } : {}) });
  const burst = createBurstLimit(240, 60_000);

  const local = /^https?:\/\/(localhost|127\.0\.0\.1|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)(:\d+)?$/;
  await app.register(cors, { origin: (origin, done) => done(null, !origin || config.corsOrigins.includes(origin) || (!config.production && local.test(origin))), methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxAge: 86_400 });

  app.addHook('onSend', async (_req, reply) => { reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff'); });
  app.setErrorHandler((error: any, req, reply) => {
    if (error instanceof Refused) return reply.code(error.status).send({ error: error.code, ...error.details });
    const status = Number(error.statusCode) || 500;
    if (status < 500) return reply.code(status).send({ error: status === 413 ? 'too_large' : 'bad_request' });
    req.log.error({ err: { message: error.message, stack: error.stack, code: error.code } });
    return reply.code(500).send({ error: 'server' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found' }));

  const body = (req: FastifyRequest): Body => { if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw new Refused('bad_request'); return req.body as Body; };
  const languageOf = (v: unknown) => (LANGUAGES.includes(v as any) ? (v as string) : 'en');
  const signedIn = async (req: FastifyRequest): Promise<Session> => { const s = await auth.session(req.headers.authorization); burst(s.userId); return s; };

  app.get('/health', async () => { await db.query('SELECT 1'); return { ok: true }; });
  // `ai` only says whether the server has a model. Which one, and its key, never leave the server.
  app.get('/v1/config', async () => ({ ...auth.available(), ai: Boolean(interpreter) }));

  app.post('/v1/auth/start', async (req) => { const b = body(req); return auth.start(b.to, languageOf(b.language), req.ip); });
  app.post('/v1/auth/verify', async (req) => { const b = body(req); return auth.verify(b.challengeId, b.code, b.device, languageOf(b.language), req.ip); });
  app.post('/v1/auth/google', async (req) => { const b = body(req); return auth.google(b.idToken, b.device, languageOf(b.language), req.ip); });
  app.post('/v1/auth/sign-out', async (req) => { await auth.signOut(await signedIn(req)); return { ok: true }; });

  app.get('/v1/me', async (req) => ({ user: await auth.account((await signedIn(req)).userId) }));
  app.patch('/v1/me', async (req) => {
    const { userId } = await signedIn(req);
    const name = cleanName(body(req).name);
    if (!name) throw new Refused('name');
    await auth.rename(userId, name);
    return { user: await auth.account(userId) };
  });
  app.delete('/v1/me', async (req) => { await auth.deleteAccount((await signedIn(req)).userId); return { ok: true }; });

  app.get('/v1/export', async (req) => {
    const { userId } = await signedIn(req);
    const records = await allRecords(db, userId);
    const of = (kind: string) => records.filter((r) => r.kind === kind && !r.data.deletedAt).map(({ id, data }) => { const { deletedAt: _, ...rest } = data; return { id, ...rest }; });
    return { app: 'JustTell', exportedAt: new Date().toISOString(), account: await auth.account(userId), tasks: of('task'), stages: of('stage'), settings: of('settings')[0] || null, messages: of('message') };
  });

  app.post('/v1/sync', async (req) => {
    const { userId } = await signedIn(req);
    const b = body(req);
    return db.tx(async (q) => {
      const { rev, rejected } = await applyOps(q, userId, await lockUser(q, userId), b.ops);
      return changesSince(q, userId, rev, b.since, rejected);
    });
  });

  app.post('/v1/messages', async (req) => {
    const { userId } = await signedIn(req);
    const b = body(req);
    const { id, text } = b;
    if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) throw new Refused('bad_request');
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_MESSAGE) throw new Refused('bad_request');
    if (JSON.stringify(b.context ?? null).length > MAX_CONTEXT) throw new Refused('bad_request');
    const input = { id, text: text.trim(), timeZone: safeTimeZone(b.timeZone), locale: typeof b.locale === 'string' ? b.locale.slice(0, 40) : null, language: languageOf(b.language) };
    /** One go at answering. With a model at hand and a message it could help with, nothing is saved yet and the question for the model comes back instead. */
    const attempt = (mayAsk: boolean, actions: unknown[] | null = null, propose: MessageRequest['propose'] = null) => db.tx(async (q) => {
      let { rev, rejected } = await applyOps(q, userId, await lockUser(q, userId), b.ops);
      // A phone that didn't get our answer sends the message again: give the same answer.
      const [done] = await q.query<{ data: { body: Omit<Message, 'id'> } }>("SELECT data FROM records WHERE user_id = $1 AND kind = 'message' AND id = $2", [userId, replyId(id)]);
      let reply: Message; let { context } = b;
      if (done) reply = { id: replyId(id), ...done.data.body };
      else {
        const result = answer({ ...input, context, actions, propose, records: await allRecords(q, userId, { messages: false }) });
        if (mayAsk && result.moment) return { ask: result.moment };
        ({ rev } = await applyOps(q, userId, rev, result.ops));
        ({ reply, context } = result);
      }
      return { ...(await changesSince(q, userId, rev, b.since, rejected)), reply, context };
    });
    const first = await attempt(Boolean(interpreter));
    if (!first.ask) return first;
    // The model is asked outside the transaction, so a slow answer holds nothing up. Whatever
    // goes wrong, the rules answer: the person is never left waiting on a model.
    const got = await askModel(req, userId, input.text, first.ask);
    if (!got) return attempt(false);
    // About the whole day ("I'm sick", "plan my day"): offered, not done.
    if (first.ask.mode !== 'message') return attempt(false, null, { kind: first.ask.mode, say: got.say, actions: got.actions });
    // Deleting several tasks on a model's reading of one message is shown first as well.
    const deletes = got.actions.filter((a) => (a as { do?: unknown } | null)?.do === 'delete').length;
    return deletes > 1 ? attempt(false, null, { kind: 'changes', actions: got.actions }) : attempt(false, got.actions);
  });

  // A plan for today that nobody typed a message for (the app asks once, in the morning).
  // Nothing is stored or changed here: the answer is a proposal for the phone to show.
  app.post('/v1/plan', async (req) => {
    const { userId } = await signedIn(req);
    const b = body(req);
    if (!interpreter) return { offer: null };
    const day = { timeZone: safeTimeZone(b.timeZone), language: languageOf(b.language), records: await allRecords(db, userId, { messages: false }) };
    const moment = planMoment(day);
    const got = moment ? await askModel(req, userId, '', moment) : null;
    return { offer: got ? planOffer(day, got) : null };
  });

  async function askModel(req: FastifyRequest, userId: string, text: string, moment: Moment): Promise<Answer | null> {
    try {
      await limit('ai', userId, config.ai?.perDay ?? 300, 86_400);
      // The model learns whether there is a name to sign a message with, not the name.
      const name = (await auth.account(userId))?.name?.trim() || null;
      const got = await interpreter!.interpret({ text, named: Boolean(name), ...moment });
      return got && fillName(got, name);
    } catch (error) {
      // The reason only: never the message, the tasks or the key.
      const reason = error instanceof AiFailure ? error.reason : error instanceof Refused ? 'daily limit' : 'error';
      req.log.warn({ ai: reason }, 'the model gave no answer; the rules answered');
      return null;
    }
  }

  return app;
}
