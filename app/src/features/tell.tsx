/** The bottom of a screen with the assistant: the message box, and the other ways to tell it something — talking, a photo, a pasted text. */
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { MAX_READ } from '@justtell/core';
import { useApp, useData } from '../state/app';
import { Button, Field, Row, T } from '../ui/kit';
import { Sheet } from '../ui/overlay';
import { Composer } from './chat';
import { Listen } from './listen';
import { useRead, useReading } from './read';

export function Tell({ value, onChange, onSend, busy }: { value: string; onChange: (v: string) => void; /** A typed or spoken message. */ onSend: (text: string) => void; busy: boolean }) {
  const { t, ai, voice, photo } = useApp();
  const client = useData();
  const read = useRead();
  const reading = useReading();
  const [listening, setListening] = useState(false);
  // One sheet with two views: an iPhone can't open a second sheet while the first is still closing.
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'more' | 'paste'>('more');
  const [pasted, setPasted] = useState('');
  const online = client.status().online !== false;
  // Reading needs the server's model. A message can always be typed, and is understood without one.
  const canRead = ai && online;
  const canTalk = voice && online;

  const takePhoto = (from: 'camera' | 'library') => {
    setOpen(false);
    // An iPhone can't open the camera while the sheet is still closing; a browser must open its file chooser at once.
    if (Platform.OS === 'ios') setTimeout(() => void read.photo(from), 450); else void read.photo(from);
  };
  const paste = async () => {
    try { const text = await Clipboard.getStringAsync(); if (text.trim()) setPasted(text.slice(0, MAX_READ)); } catch { /* not allowed: the field is there to paste into */ }
  };
  const readPasted = () => { const text = pasted.trim(); if (!text) return; setOpen(false); setPasted(''); void read.text(text); };

  return (
    <>
      <Composer value={value} onChange={onChange} onSend={() => onSend(value)} busy={busy || reading}
        onTalk={canTalk ? () => setListening(true) : undefined} onMore={canRead ? () => { setView(photo ? 'more' : 'paste'); setOpen(true); } : undefined} />
      {listening ? <Listen onClose={() => setListening(false)} onText={onSend} /> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={t(view === 'more' ? 'read.more' : 'read.paste')} scroll={false}>
        {view === 'more' ? (
          <View style={{ paddingBottom: 6 }}>
            <Row testID="read-camera" icon="camera" title={t('read.camera')} onPress={() => takePhoto('camera')} />
            <Row testID="read-library" icon="image" title={t('read.library')} onPress={() => takePhoto('library')} />
            <Row testID="read-paste" icon="paste" title={t('read.paste')} onPress={() => setView('paste')} last />
            <T kind="small" color="muted" style={{ paddingHorizontal: 20, paddingTop: 12 }}>{t('read.private')}</T>
          </View>
        ) : (
          <View style={{ paddingHorizontal: 20, paddingBottom: 6, gap: 12 }}>
            <Field testID="paste-text" value={pasted} onChangeText={setPasted} placeholder={t('read.pasteHint')} multiline maxLength={MAX_READ} textAlignVertical="top" style={{ minHeight: 132, maxHeight: 220 }} />
            <T kind="small" color="muted">{t('read.private')}</T>
            {pasted.trim()
              ? <Button testID="paste-go" title={t('read.go')} onPress={readPasted} />
              : <Button testID="paste-fill" kind="soft" icon="paste" title={t('read.paste')} onPress={() => void paste()} />}
          </View>
        )}
      </Sheet>
    </>
  );
}
