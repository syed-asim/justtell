import type { User } from '@justtell/core';
import { kv } from './kv';

export interface Session { token: string; user: User }

/** Web: used for development and previews. Phones use session.native.ts. */
export async function loadSession(): Promise<Session | null> { try { return JSON.parse(kv.get('session') || 'null'); } catch { return null; } }
export async function saveSession(session: Session | null): Promise<void> { kv.set('session', session && JSON.stringify(session)); }
