/** Reading a recording to send it, and removing it afterwards: nothing recorded stays on the phone. */
import { File } from 'expo-file-system';
import { audioType } from './capture';

export async function readFile(uri: string): Promise<{ data: string; type: string }> {
  return { data: await new File(uri).base64(), type: audioType(uri) };
}

export function forget(uri: string | null | undefined): void {
  if (!uri?.startsWith('file:')) return; // only the app's own copies
  try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* already gone */ }
}
