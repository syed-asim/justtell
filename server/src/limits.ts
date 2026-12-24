import { createHmac } from 'node:crypto';
import type { Queries } from './db.ts';
import { Refused } from './errors.ts';

/** Counts an event and refuses it above `max` per `seconds`. Shared by all servers through the database. */
export function createLimits(db: Queries, secret: string) {
  return async function limit(name: string, who: string, max: number, seconds: number): Promise<void> {
    const key = createHmac('sha256', secret).update(`limit|${name}|${seconds}|${who}`).digest();
    const period = Math.floor(Date.now() / 1000 / seconds);
    const [row] = await db.query<{ count: number }>(
      `INSERT INTO rate_limits (key, period, count, expires_at) VALUES ($1, $2, 1, to_timestamp($3))
       ON CONFLICT (key, period) DO UPDATE SET count = rate_limits.count + 1 RETURNING count`,
      [key, period, (period + 1) * seconds],
    );
    if (row!.count > max) throw new Refused('too_many', 429);
  };
}

/** A lighter one for signed-in requests: in memory, per server. */
export function createBurstLimit(max: number, ms: number) {
  let counts = new Map<string, number>();
  let started = Date.now();
  return (who: string) => {
    if (Date.now() - started > ms) { counts = new Map(); started = Date.now(); }
    const n = (counts.get(who) || 0) + 1;
    counts.set(who, n);
    if (n > max) throw new Refused('slow_down', 429);
  };
}
