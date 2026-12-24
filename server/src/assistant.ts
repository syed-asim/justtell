/**
 * Turns a message into changes and a reply.
 *
 * Today this is the built-in rule engine, the same code the phone uses offline. A hosted
 * model goes here later: it can work out what a message means before answer() runs, and
 * fall back to the rules. Most of what it needs is there already: core/src/report.js finds
 * the task a phrase means, asks when that isn't clear, does several things in one go, and
 * whatever a message changed can be undone. Speech needs only a new endpoint that returns text for this one.
 */
import { createReplica, runMessage, type Context, type DataRecord } from '@justtell/core';

export interface MessageRequest { id: string; text: string; context: Context; timeZone: string; locale: string | null; language: string; records: DataRecord[] }

/** The time zone if it is a real one, otherwise UTC. */
export function safeTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z][\w+/-]{0,60}$/.test(v)) return 'UTC';
  try { return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone; } catch { return 'UTC'; }
}

export function answer({ id, text, context, timeZone, locale, language, records }: MessageRequest) {
  // "Tomorrow at 5" depends on where the person is. Everything between these lines runs
  // without waiting for anything, so no other request can see this setting.
  const before = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    const replica = createReplica({ language });
    replica.load(records);
    return runMessage({ replica, id, text, context, locale });
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
}
