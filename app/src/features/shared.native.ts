/** What another app handed over through the share sheet ("Share → JustTell"). */
import * as Sharing from 'expo-sharing';
import { pickShared } from './capture';

/** The text, or where the picture is. Null when nothing usable was shared. Call `clearShared` once it has been dealt with. */
export async function takeShared(): Promise<{ text: string } | { uri: string } | null> {
  const items = Sharing.getSharedPayloads();
  const pick = items.length ? pickShared(items) : null;
  if (!pick) { if (items.length) clearShared(); return null; }
  if ('text' in pick) return pick;
  // Only a picture is "resolved" (copied to where the app can read it); a link never is, so no page is fetched.
  const resolved = await Sharing.getResolvedSharedPayloadsAsync();
  const uri = resolved[pick.picture]?.contentUri || resolved.find((x) => x.contentType === 'image')?.contentUri;
  if (!uri) { clearShared(); return null; }
  return { uri };
}

export function clearShared(): void {
  try { Sharing.clearSharedPayloads(); } catch { /* nothing to clear */ }
}
