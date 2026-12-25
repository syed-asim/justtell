/** A photo to read: taken or chosen, then made small enough to send. Works on phones and in a browser. */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { forget } from './files';

export interface Picture { image: string; type: 'image/jpeg' }

/** The longer side, in pixels: enough to read handwriting, small enough for a slow connection. */
const LONGEST = 1600;

/** The picture at `uri` as a JPEG no larger than needed. The copy made on the way is removed. */
export async function shrink(uri: string): Promise<Picture | null> {
  let picture = await ImageManipulator.manipulate(uri).renderAsync();
  if (Math.max(picture.width, picture.height) > LONGEST) {
    picture = await ImageManipulator.manipulate(uri).resize(picture.width >= picture.height ? { width: LONGEST } : { height: LONGEST }).renderAsync();
  }
  const saved = await picture.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
  if (saved.uri !== uri) forget(saved.uri);
  return saved.base64 ? { image: saved.base64, type: 'image/jpeg' } : null;
}

/** Null: the person changed their mind. 'denied': the camera may not be used. */
export async function choosePhoto(from: 'camera' | 'library'): Promise<Picture | 'denied' | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return 'denied';
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;
  try { return await shrink(asset.uri); } finally { forget(asset.uri); }
}
