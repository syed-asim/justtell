import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

/** Opens the phone's share sheet with the file, then removes our copy. */
export async function saveFile(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  try { await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: name, UTI: 'public.json' }); } finally { if (file.exists) file.delete(); }
}
