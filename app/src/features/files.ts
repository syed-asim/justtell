/** In a browser a recording is a piece of memory, not a file. Phones use files.native.ts. */
export async function readFile(uri: string): Promise<{ data: string; type: string }> {
  const blob = await (await fetch(uri)).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });
  return { data, type: blob.type || 'audio/webm' };
}

export function forget(uri: string | null | undefined): void {
  if (uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
}
