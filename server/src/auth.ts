/** Signing in: one-time codes, Google, sessions. */
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import type { Config } from './config.ts';
import type { Db, Queries } from './db.ts';
import { Refused } from './errors.ts';
import type { createLimits } from './limits.ts';
import type { Senders } from './senders.ts';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const SESSION_DAYS = 90;
const RESEND_SECONDS = 30;

export interface Account { id: string; name: string | null; email: string | null; phone: string | null; google: boolean }
export interface Session { userId: string; tokenHash: Buffer }
type Identity = { type: 'email' | 'phone' | 'google'; value: string };

/** An email address, or a phone number in international form. */
export function readDestination(input: unknown, countries: string[] = []): Identity & { type: 'email' | 'phone' } {
  const raw = typeof input === 'string' ? input.normalize('NFKC').trim() : '';
  if (!raw || raw.length > 254) throw new Refused('bad_destination');
  if (raw.includes('@')) {
    const email = raw.toLowerCase();
    if (!/^[^\s@<>"(),:;\\[\]]{1,64}@[a-z0-9\u0080-\uffff-]+(\.[a-z0-9\u0080-\uffff-]+)+$/.test(email) || /\.\.|\.@|^\./.test(email)) throw new Refused('bad_destination');
    return { type: 'email', value: email };
  }
  if (!/^[+\d\s().-]+$/.test(raw)) throw new Refused('bad_destination');
  const number = raw.startsWith('00') ? `+${raw.slice(2)}` : raw;
  if (!number.startsWith('+')) throw new Refused('phone_country');
  const phone = parsePhoneNumberFromString(number);
  if (!phone?.isValid()) throw new Refused('bad_destination');
  if (countries.length && !countries.includes(phone.country || '')) throw new Refused('phone_off');
  return { type: 'phone', value: phone.number };
}

const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs';

export function createAuth({ db, config, senders, limit, googleKeys }: { db: Db; config: Config; senders: Senders; limit: ReturnType<typeof createLimits>; googleKeys?: JWTVerifyGetKey }) {
  const keys = googleKeys || createRemoteJWKSet(new URL(GOOGLE_KEYS));
  const hashToken = (token: string) => createHash('sha256').update(token).digest();
  const hashCode = (id: string, code: string) => createHmac('sha256', config.secret).update(`code|${id}|${code}`).digest();

  async function account(q: Queries, userId: string): Promise<Account | null> {
    const [user] = await q.query<{ id: string; name: string | null }>('SELECT id, name FROM users WHERE id = $1', [userId]);
    if (!user) return null;
    const ids = await q.query<Identity>('SELECT type, value FROM identities WHERE user_id = $1', [userId]);
    const of = (type: string) => ids.find((i) => i.type === type)?.value ?? null;
    return { id: user.id, name: user.name, email: of('email'), phone: of('phone'), google: Boolean(of('google')) };
  }

  /** Finds the account these identities belong to, or makes one. The first is the one signed in with. */
  async function findOrCreate(identities: Identity[], { name = null as string | null, language = 'en' } = {}) {
    return db.tx(async (q) => {
      // Two phones signing up with the same address at the same moment take turns.
      for (const i of [...identities].sort((a, b) => (a.type < b.type ? -1 : 1))) await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${i.type}|${i.value}`]);
      let userId: string | null = null;
      for (const i of identities) {
        const [row] = await q.query<{ user_id: string }>('SELECT user_id FROM identities WHERE type = $1 AND value = $2', [i.type, i.value]);
        if (row) { userId = row.user_id; break; }
      }
      const isNew = !userId;
      if (!userId) [{ id: userId } = { id: '' }] = await q.query<{ id: string }>('INSERT INTO users (name, language) VALUES ($1, $2) RETURNING id', [name, language]);
      for (const i of identities) await q.query('INSERT INTO identities (type, value, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [i.type, i.value, userId]);
      if (name) await q.query('UPDATE users SET name = $2 WHERE id = $1 AND name IS NULL', [userId, name]);
      return { userId: userId!, isNew };
    });
  }

  async function openSession(userId: string, device: unknown) {
    const token = randomBytes(32).toString('base64url');
    await db.query(`INSERT INTO sessions (token_hash, user_id, device, expires_at) VALUES ($1, $2, $3, now() + interval '${SESSION_DAYS} days')`,
      [hashToken(token), userId, typeof device === 'string' ? device.replace(/[^\p{L}\p{N} .,()'_-]/gu, '').slice(0, 60) : null]);
    return token;
  }

  const available = () => ({ google: config.googleClientIds.length > 0, email: Boolean(senders.email), phone: Boolean(senders.phone), ...(config.devCodes ? { dev: true } : {}) });

  /** Sends a code. The answer is the same whether or not the address already has an account. */
  async function start(to: unknown, language: string, ip: string) {
    const dest = readDestination(to, config.phoneCountries);
    const send = senders[dest.type];
    if (!send) throw new Refused(dest.type === 'email' ? 'email_off' : 'phone_off');
    await limit('start-ip', ip, 20, 3600);
    await limit('start-quick', dest.value, 1, RESEND_SECONDS / 2);
    await limit('start', dest.value, 5, 3600);
    await limit('start', dest.value, 10, 86_400);
    if (dest.type === 'phone') await limit('sms', 'all', config.smsPerDay, 86_400); // someone else can't run up the bill
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.tx(async (q) => {
      await q.query('DELETE FROM login_codes WHERE type = $1 AND destination = $2', [dest.type, dest.value]);
      await q.query(`INSERT INTO login_codes (id, type, destination, code_hash, expires_at) VALUES ($1, $2, $3, $4, now() + interval '${CODE_MINUTES} minutes')`, [id, dest.type, dest.value, hashCode(id, code)]);
    });
    try {
      await send(dest.value, code, language);
    } catch (e) {
      console.error(`Sending a sign-in code failed (${dest.type}):`, (e as Error).message);
      await db.query('DELETE FROM login_codes WHERE id = $1', [id]);
      throw new Refused('send_failed', 422);
    }
    return { challengeId: id, to: dest.value, resendIn: RESEND_SECONDS, ...(config.devCodes ? { devCode: code } : {}) };
  }

  async function verify(challengeId: unknown, code: unknown, device: unknown, language: string, ip: string) {
    await limit('verify-ip', ip, 60, 3600);
    if (typeof challengeId !== 'string' || !/^[0-9a-f-]{36}$/.test(challengeId)) throw new Refused('code_expired');
    const digits = typeof code === 'string' ? code.normalize('NFKC').replace(/\D/g, '') : '';
    // The attempt is counted even when the code is wrong, so this can't throw inside the transaction.
    const result = await db.tx(async (q): Promise<{ error: string } | { dest: Identity }> => {
      const [row] = await q.query<{ type: 'email' | 'phone'; destination: string; code_hash: Uint8Array; attempts: number; expired: boolean }>(
        'SELECT type, destination, code_hash, attempts, expires_at < now() AS expired FROM login_codes WHERE id = $1 FOR UPDATE', [challengeId]);
      if (!row || row.expired || row.attempts >= MAX_ATTEMPTS) return { error: 'code_expired' };
      if (digits.length !== 6 || !timingSafeEqual(Buffer.from(row.code_hash), hashCode(challengeId, digits))) {
        await q.query('UPDATE login_codes SET attempts = attempts + 1 WHERE id = $1', [challengeId]);
        return { error: row.attempts + 1 >= MAX_ATTEMPTS ? 'code_expired' : 'wrong_code' };
      }
      await q.query('DELETE FROM login_codes WHERE id = $1', [challengeId]);
      return { dest: { type: row.type, value: row.destination } };
    });
    if ('error' in result) throw new Refused(result.error);
    const { userId, isNew } = await findOrCreate([result.dest], { language });
    return { token: await openSession(userId, device), user: (await account(db, userId))!, isNew };
  }

  async function google(idToken: unknown, device: unknown, language: string, ip: string) {
    if (!config.googleClientIds.length) throw new Refused('google_failed');
    await limit('google-ip', ip, 60, 3600);
    let claims;
    try {
      ({ payload: claims } = await jwtVerify(String(idToken), keys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.googleClientIds, algorithms: ['RS256'] }));
    } catch { throw new Refused('google_failed'); }
    if (!claims.sub) throw new Refused('google_failed');
    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    // Google only vouches for addresses it runs itself. Any other address could belong to
    // someone else by now, so it must not open (or claim) an account made with that email.
    const owned = claims.email_verified === true && (email.endsWith('@gmail.com') || typeof claims.hd === 'string');
    const name = typeof claims.name === 'string' ? cleanName(claims.name) : null;
    const { userId, isNew } = await findOrCreate([{ type: 'google', value: claims.sub }, ...(owned ? [{ type: 'email' as const, value: email }] : [])], { name, language });
    return { token: await openSession(userId, device), user: (await account(db, userId))!, isNew };
  }

  async function session(header: string | undefined): Promise<Session> {
    const token = /^Bearer ([\w-]{43})$/.exec(header || '')?.[1];
    if (!token) throw new Refused('signed_out', 401);
    const tokenHash = hashToken(token);
    const [row] = await db.query<{ user_id: string; stale: boolean }>("SELECT user_id, last_used < now() - interval '1 hour' AS stale FROM sessions WHERE token_hash = $1 AND expires_at > now()", [tokenHash]);
    if (!row) throw new Refused('signed_out', 401);
    if (row.stale) await db.query(`UPDATE sessions SET last_used = now(), expires_at = now() + interval '${SESSION_DAYS} days' WHERE token_hash = $1`, [tokenHash]);
    return { userId: row.user_id, tokenHash };
  }

  return {
    available, start, verify, google, session,
    account: (userId: string) => account(db, userId),
    signOut: (s: Session) => db.query('DELETE FROM sessions WHERE token_hash = $1', [s.tokenHash]),
    rename: (userId: string, name: string) => db.query('UPDATE users SET name = $2 WHERE id = $1', [userId, name]),
    deleteAccount: (userId: string) => db.query('DELETE FROM users WHERE id = $1', [userId]),
  };
}

export function cleanName(v: unknown): string | null {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return s || null;
}
