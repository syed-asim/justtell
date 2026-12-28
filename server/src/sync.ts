/** Storing changes and handing out what is new. All of it runs inside one transaction per request. */
import { checkOp, keyOf, mergeOp, type DataRecord, type Op, type SyncAnswer } from '@justtell/core';
import type { Queries } from './db.ts';
import { Refused } from './errors.ts';

export const MAX_OPS = 250;
const PAGE = 500;
const MAX_RECORDS = 50_000;
const FUTURE = 60_000;

type Stored = DataRecord & { rev?: string | number };

/** Locks the person's data for this transaction, so changes from two phones take turns. */
export async function lockUser(q: Queries, userId: string): Promise<number> {
  const [row] = await q.query<{ rev: string }>('SELECT rev FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (!row) throw new Refused('signed_out', 401);
  return Number(row.rev);
}

/** Merges changes into the stored records. Returns the new rev and the ids of refused changes. */
export async function applyOps(q: Queries, userId: string, rev: number, raw: unknown): Promise<{ rev: number; rejected: string[] }> {
  if (raw !== undefined && !Array.isArray(raw)) throw new Refused('bad_request');
  const list = (raw || []) as unknown[];
  if (list.length > MAX_OPS) throw new Refused('too_large', 413);
  const rejected: string[] = [];
  const ops: Op[] = [];
  const latest = Date.now() + FUTURE;
  for (const item of list) {
    try {
      const op = checkOp(item);
      op.at = Math.min(op.at, latest); // a phone with a wrong clock must not win forever
      ops.push(op);
    } catch {
      const id = (item as Op | null)?.id;
      if (typeof id === 'string') rejected.push(id.slice(0, 64));
    }
  }
  if (!ops.length) return { rev, rejected };

  const touched = new Map<string, { kind: string; id: string }>();
  for (const op of ops) touched.set(keyOf(op.kind, op.rid), { kind: op.kind, id: op.rid });
  const rows = await q.query<Stored>('SELECT r.kind, r.id, r.data, r.times FROM records r JOIN unnest($2::text[], $3::text[]) AS w(kind, id) ON r.kind = w.kind AND r.id = w.id WHERE r.user_id = $1',
    [userId, [...touched.values()].map((t) => t.kind), [...touched.values()].map((t) => t.id)]);
  const records = new Map<string, DataRecord>(rows.map((r) => [keyOf(r.kind, r.id), r]));
  const created = touched.size - rows.length;
  if (created > 0) {
    const [{ n } = { n: 0 }] = await q.query<{ n: number }>('SELECT count(*)::int AS n FROM records WHERE user_id = $1', [userId]);
    if (n + created > MAX_RECORDS) throw new Refused('full', 409);
  }
  for (const op of ops) { const k = keyOf(op.kind, op.rid); records.set(k, mergeOp(records.get(k), op)); }

  // Every record that was sent gets a new rev, even if nothing changed in it: the sender then
  // always receives the merged version.
  const write = [...touched.keys()].map((k) => ({ ...records.get(k)!, rev: ++rev }));
  await q.query(`INSERT INTO records (user_id, kind, id, data, times, rev)
    SELECT $1, w.kind, w.id, w.data, w.times, w.rev FROM jsonb_to_recordset($2::jsonb) AS w(kind text, id text, data jsonb, times jsonb, rev bigint)
    ON CONFLICT (user_id, kind, id) DO UPDATE SET data = excluded.data, times = excluded.times, rev = excluded.rev`, [userId, JSON.stringify(write)]);
  await q.query('UPDATE users SET rev = $2 WHERE id = $1', [userId, rev]);
  return { rev, rejected };
}

/** Everything that changed after `since`, oldest first, a page at a time. */
export async function changesSince(q: Queries, userId: string, rev: number, since: unknown, rejected: string[]): Promise<SyncAnswer> {
  let from = Number(since);
  // Ahead of us: the database was restored from a backup. Start over so nothing is missed.
  if (!Number.isSafeInteger(from) || from < 0 || from > rev) from = 0;
  const rows = await q.query<Stored>('SELECT kind, id, data, times, rev FROM records WHERE user_id = $1 AND rev > $2 ORDER BY rev LIMIT $3', [userId, from, PAGE + 1]);
  const more = rows.length > PAGE;
  const page = rows.slice(0, PAGE);
  return { rev: more ? Number(page.at(-1)!.rev) : rev, records: page.map(({ rev: _, ...r }) => r), more, rejected, serverTime: Date.now() };
}

export async function allRecords(q: Queries, userId: string, { messages = true } = {}): Promise<DataRecord[]> {
  return q.query<DataRecord & { [k: string]: any }>(`SELECT kind, id, data, times FROM records WHERE user_id = $1 ${messages ? '' : "AND kind <> 'message'"}`, [userId]);
}

/** How much of a conversation a model is shown: the last few things said, each cut to a few sentences, and nothing from an earlier sitting. */
export const TALK_TURNS = 10;
export const TALK_LENGTH = 400;
export const TALK_MINUTES = 120;
export interface Said { who: 'person' | 'you'; text: string; /** For a reply: the tasks (their ids) it was about, in the order they were said. */ tasks?: string[] }

/**
 * The last things said before a message, oldest first, so that a model can follow a
 * conversation: an answer to its own question, "no, the other one", "the second one".
 * Never what was said before the person cleared the chat. `except`: the message itself.
 * In the order things reached the server, not by the phones' clocks: a phone a few seconds
 * fast would otherwise put a question after its answer.
 */
export async function recentTalk(q: Queries, userId: string, except: string, now = Date.now()): Promise<Said[]> {
  const rows = await q.query<{ role: string | null; text: string | null; log: unknown }>(`SELECT m.data->'body'->>'role' AS role, m.data->'body'->>'text' AS text, m.data->'body'->'log' AS log
    FROM records m LEFT JOIN records s ON s.user_id = m.user_id AND s.kind = 'settings' AND s.id = 'main'
    WHERE m.user_id = $1 AND m.kind = 'message' AND m.id <> $2 AND m.data->'body'->>'createdAt' > $3
      AND (s.data->>'chatClearedAt' IS NULL OR m.data->'body'->>'createdAt' > s.data->>'chatClearedAt')
    ORDER BY m.rev DESC LIMIT $4`, [userId, except, new Date(now - TALK_MINUTES * 60_000).toISOString(), TALK_TURNS]);
  return rows.reverse().filter((r) => typeof r.text === 'string' && r.text.trim()).map((r) => {
    const about = [...new Set((Array.isArray(r.log) ? r.log : []).map((e) => (e as { taskId?: unknown } | null)?.taskId).filter((x): x is string => typeof x === 'string'))];
    return { who: r.role === 'user' ? 'person' as const : 'you' as const, text: r.text!.replace(/\s+/g, ' ').trim().slice(0, TALK_LENGTH), ...(r.role !== 'user' && about.length ? { tasks: about } : {}) };
  });
}

/** Removes the content of things deleted a month ago, cleared chats, and expired sign-in data. */
export async function cleanUp(q: Queries): Promise<void> {
  await q.query(`UPDATE records SET data = jsonb_build_object('deletedAt', data->'deletedAt'), times = jsonb_build_object('deletedAt', times->'deletedAt')
    WHERE jsonb_typeof(data->'deletedAt') = 'string' AND (data->>'deletedAt')::timestamptz < now() - interval '30 days' AND data - 'deletedAt' <> '{}'::jsonb`);
  await q.query(`DELETE FROM records m USING records s WHERE m.kind = 'message' AND s.user_id = m.user_id AND s.kind = 'settings' AND s.id = 'main'
    AND m.data->'body'->>'createdAt' <= s.data->>'chatClearedAt'`);
  await q.query('DELETE FROM sessions WHERE expires_at < now()');
  await q.query('DELETE FROM login_codes WHERE expires_at < now()');
  await q.query('DELETE FROM rate_limits WHERE expires_at < now()');
}
