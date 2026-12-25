/**
 * The share sheet ("Share → JustTell") opens the app with an address of its own. There is no
 * screen behind it: what was shared is picked up on the first screen (see Incoming in _layout.tsx).
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return /(^|\/)expo-sharing(\/|\?|$)/.test(path) ? '/' : path;
}
