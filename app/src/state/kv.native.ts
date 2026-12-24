import Storage from 'expo-sqlite/kv-store';

/** Small settings that belong to this device only. */
export const kv = {
  get(key: string): string | null { try { return Storage.getItemSync(key); } catch { return null; } },
  set(key: string, value: string | null): void { try { if (value === null) Storage.removeItemSync(key); else Storage.setItemSync(key, value); } catch (e) { console.warn('Saving a setting failed', e); } },
};
