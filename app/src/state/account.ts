/**
 * The signed-in person's data, opened once for the whole running app. The screens use it, and
 * so does an answer given on a reminder while the app is closed (reminders/background): two
 * copies of the same data would not know of each other's changes.
 */
import { createClient, type Api, type Client, type Language } from '@justtell/core';
import { createBackend } from './backend';
import { deviceLanguage, localeFor, timeZone } from './device';
import { kv } from './kv';
import type { Session } from './session';
import { openStorage } from './storage';

let current: Session | null = null;
let api: Api | null = null;
let opened: { userId: string; client: Promise<Client> } | null = null;

/** Who is signed in, as far as this running app knows. Calls to the server carry this person's token. */
export const session = (): Session | null => current;
export function setSession(next: Session | null): void { current = next; }

export const backend = (): Api => (api ||= createBackend(() => current?.token ?? null));

/** Opens that person's data on this phone, or hands back what is already open. */
export function open(userId: string): Promise<Client> {
  if (opened?.userId === userId) return opened.client;
  const client = (async () => {
    const next: Client = createClient({
      storage: openStorage(), api: backend(), language: (kv.get('language') as Language | null) || deviceLanguage(), timeZone,
      locale: () => localeFor(next.settings().language || (kv.get('language') as string | null) || deviceLanguage()),
    });
    await next.init(userId);
    return next;
  })();
  const entry = { userId, client };
  opened = entry;
  client.catch(() => { if (opened === entry) opened = null; });
  return client;
}

/** After signing out, or before another person signs in: the next one starts from their own data. */
export function close(): void { opened = null; }
