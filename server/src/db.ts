/** PostgreSQL. In development, without DATABASE_URL, an embedded one (PGlite) in ./data. */
import { readdir, readFile, mkdir } from 'node:fs/promises';
import pg from 'pg';

type Row = Record<string, any>;
export interface Queries { query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Queries { tx<T>(fn: (q: Queries) => Promise<T>): Promise<T>; close(): Promise<void> }

export function connectPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10, statement_timeout: 15_000, idle_in_transaction_session_timeout: 15_000 });
  pool.on('error', (e) => console.error('Database connection lost:', e.message));
  const wrap = (c: pg.Pool | pg.PoolClient): Queries => ({ query: async (sql, params) => (await c.query(sql, params as any[])).rows as any });
  return {
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch((err) => { broken = err; });
        throw e;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** `dir` null keeps everything in memory (tests). */
export async function connectEmbedded(dir: string | null): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) await mkdir(dir, { recursive: true });
  const lite = dir ? new PGlite(dir) : new PGlite();
  await lite.waitReady;
  const wrap = (c: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> }): Queries => ({ query: async (sql, params) => (await c.query(sql, params as any[])).rows as any });
  return { ...wrap(lite), tx: (fn) => lite.transaction((t) => fn(wrap(t))) as any, close: () => lite.close() };
}

/** Runs the files in migrations/ that this database hasn't had yet, in order. */
export async function migrate(db: Db): Promise<string[]> {
  const dir = new URL('../migrations/', import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  await db.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, run_at timestamptz NOT NULL DEFAULT now())');
  const ran: string[] = [];
  for (const name of files) {
    const sql = await readFile(new URL(name, dir), 'utf8');
    await db.tx(async (q) => {
      await q.query('LOCK TABLE migrations IN EXCLUSIVE MODE'); // two servers starting at once
      if ((await q.query('SELECT 1 FROM migrations WHERE name = $1', [name])).length) return;
      for (const statement of sql.replace(/^\s*--.*$/gm, '').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await q.query(statement);
      await q.query('INSERT INTO migrations (name) VALUES ($1)', [name]);
      ran.push(name);
    });
  }
  return ran;
}
