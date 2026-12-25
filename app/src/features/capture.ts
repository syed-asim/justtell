/** Decisions about what was heard or shared. No phone code here, so it can be tested. */

/** A recording stops by itself after this long: a message, not a meeting. */
export const MAX_RECORD_MS = 60_000;
/** Shorter than this holds no word. */
const MIN_RECORD_MS = 600;
/** Quieter than this at its loudest (dBFS) is a room, not a voice. */
const QUIET_DB = -45;

/**
 * Whether a recording is worth sending: long enough to hold a word, and not silence. A speech
 * model that is given silence makes words up, so silence never reaches it. `peak`: the loudest
 * moment in dBFS, or null when the phone didn't measure.
 */
export function heard(ms: number, peak: number | null): boolean {
  return ms >= MIN_RECORD_MS && (peak === null || peak > QUIET_DB);
}

/** Loudness (dBFS: -160 is silence, 0 as loud as it gets) as 0 to 1, for drawing. */
export function loudness(db: number | null | undefined): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 60) / 50));
}

/** The kind a recording is sent as, from the name it was saved under. */
export function audioType(uri: string): string {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase();
  return ({ m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', webm: 'audio/webm', wav: 'audio/wav', ogg: 'audio/ogg', '3gp': 'audio/3gpp', mp3: 'audio/mpeg' } as Record<string, string>)[ext || ''] || 'audio/mp4';
}

export interface SharedItem { value: string; shareType: string; mimeType?: string | null }
export type Shared = { text: string } | { picture: number };

/**
 * What to take from what another app shared: its text (a link is text; the page behind it
 * is never fetched), or else one picture, by its place in the list. Anything else is left alone.
 */
export function pickShared(items: SharedItem[]): Shared | null {
  const texts = items.filter((x) => (x.shareType === 'text' || x.shareType === 'url') && x.value?.trim()).map((x) => x.value.trim());
  if (texts.length) return { text: [...new Set(texts)].join('\n') };
  const picture = items.findIndex((x) => x.shareType === 'image' || (x.shareType === 'file' && /^image\//.test(x.mimeType || '')));
  return picture >= 0 ? { picture } : null;
}

/** One short line, and not just a link: something a person could have typed to the assistant. */
export function isOneLine(text: string): boolean {
  const s = text.trim();
  return s.length > 0 && s.length <= 200 && !/[\r\n]/.test(s) && !/^https?:\/\/\S+$/i.test(s);
}
