/** Reading a text or a photo for things to do: one at a time, and every screen can tell that it is going on. */
import { useSyncExternalStore } from 'react';
import { useApp, useData } from '../state/app';
import { useOverlay } from '../ui/overlay';
import { choosePhoto, shrink, type Picture } from './photo';

let busy = false; // choosing a photo, or reading
let reading = false;
const watchers = new Set<() => void>();
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
const setReading = (on: boolean) => { reading = on; watchers.forEach((w) => w()); };

/** Something is being read right now. */
export const useReading = (): boolean => useSyncExternalStore(watch, () => reading, () => false);

/**
 * Each returns whether something now waits for a yes (the card on the first screen). What was
 * read is not kept anywhere; when nothing was found, or it couldn't be read, a short notice says so.
 */
export function useRead() {
  const { t, photo } = useApp();
  const { notify } = useOverlay();
  const client = useData();
  const run = async (make: () => Promise<{ text: string } | Picture | 'denied' | null>): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    try {
      const input = await make();
      if (!input) return false;
      if (input === 'denied') { notify({ text: t('camera.denied') }); return false; }
      setReading(true);
      const { why } = await client.read(input);
      if (why === 'found') { if (process.env.EXPO_PUBLIC_PREVIEW && 'image' in input) notify({ text: t('read.sample') }); return true; }
      const cannot = 'image' in input && (!photo || client.status().online === false);
      notify({ text: t(why === 'nothing' ? 'a.foundNone' : cannot ? 'read.noPhoto' : 'read.failed') });
      return false;
    } catch (e) {
      console.warn('Reading failed', e instanceof Error ? e.message : '');
      notify({ text: t('read.failed') });
      return false;
    } finally { busy = false; setReading(false); }
  };
  return {
    text: (text: string) => run(async () => ({ text })),
    photo: (from: 'camera' | 'library') => run(() => choosePhoto(from)),
    picture: (uri: string) => run(() => shrink(uri)),
  };
}
