/** Handing a text to the rest of the phone: the clipboard, or another app through the system's share sheet. */
import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

/** Puts text on the clipboard. False when the phone or the browser doesn't allow it. */
export async function copyText(text: string): Promise<boolean> {
  try { if (await Clipboard.setStringAsync(text)) return true; } catch { /* the older way below may still work */ }
  if (Platform.OS !== 'web') return false;
  // A page inside a frame is often refused the clipboard; copying a selection still works there.
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(box);
  box.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { box.remove(); }
}

/** Whether there is a share sheet to open. Browsers on computers mostly have none. */
export const canShare = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

/** Opens the share sheet with the text. The person picks the app and sends it there themselves. */
export async function shareText(text: string): Promise<void> {
  try { if (Platform.OS === 'web') await navigator.share({ text }); else await Share.share({ message: text }); } catch { /* closed without choosing */ }
}
