/** Small settings that belong to this device only (web). */
const prefix = process.env.EXPO_PUBLIC_PREVIEW && window.name ? `jt.${window.name}.` : 'jt.'; // the preview page shows two phones
export const kv = {
  get(key: string): string | null { try { return localStorage.getItem(prefix + key); } catch { return null; } },
  set(key: string, value: string | null): void { try { if (value === null) localStorage.removeItem(prefix + key); else localStorage.setItem(prefix + key, value); } catch { /* private window */ } },
};
