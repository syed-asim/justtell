/** A message written for the person to send. The app never sends it: it can be changed here, copied, or handed to another app. */
import { useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { MAX_DRAFT, cleanDraft, type Task } from '@justtell/core';
import { useApp, useData } from '../state/app';
import { canShare, copyText, shareText } from '../state/copy';
import { Icon } from '../ui/icons';
import { T, Tap } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { useTheme } from '../ui/theme';

export function DraftCard({ task }: { task: Task }) {
  const { t } = useApp();
  const { c, font, align } = useTheme();
  const { notify } = useOverlay();
  const { tasks: engine } = useData();
  const [value, setValue] = useState(task.draft || '');
  const [focus, setFocus] = useState(false);
  const [height, setHeight] = useState(0);
  // Changed on another phone, or by the assistant: shown unless it is being typed in right now.
  useEffect(() => { if (!focus) setValue(task.draft || ''); }, [task.draft, focus]);

  /** What would be sent: what is in the box, or what was there before if the box was emptied. */
  const text = cleanDraft(value) || task.draft || '';
  const keep = () => { if (text !== task.draft) engine.updateTask(task.id, { draft: text }); if (text !== value) setValue(text); };
  const copy = async () => { keep(); notify({ text: t((await copyText(text)) ? 'draft.copied' : 'err.generic') }); };
  const share = () => { keep(); void shareText(text); };
  const remove = () => {
    const was = task.draft;
    engine.updateTask(task.id, { draft: null });
    notify({ text: t('draft.removed'), action: { label: t('undo'), run: () => { if (engine.getTask(task.id)) engine.updateTask(task.id, { draft: was }); } } });
  };
  const pill = { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 } as const;
  const main = { backgroundColor: c.accent }; const other = { backgroundColor: c.surface };
  return (
    <View testID="draft" style={{ backgroundColor: c.accentSoft, borderRadius: 22, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
        <Icon name="message" size={17} color={c.accentInk} />
        <T kind="strong" color="accentInk" style={[{ flex: 1 }, font(600)]}>{t('draft.title')}</T>
        <Tap testID="draft-remove" onPress={remove} accessibilityLabel={t('draft.remove')} hitSlop={6} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginVertical: -6, marginEnd: -6 }}><Icon name="trash" size={17} color={c.muted} /></Tap>
      </View>
      {/* The frame is around the field, not on it: a field that sizes itself by its content must not have a border of its own. */}
      <View style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1.5, borderColor: focus ? c.accent : c.surface, overflow: 'hidden' }}>
        <TextInput testID="draft-text" multiline value={value} onChangeText={setValue} onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); keep(); }} maxLength={MAX_DRAFT} maxFontSizeMultiplier={1.6}
          accessibilityLabel={t('draft.title')} selectionColor={c.accent} scrollEnabled={false} onContentSizeChange={(e) => setHeight(Math.ceil(e.nativeEvent.contentSize.height))}
          style={[{ paddingHorizontal: 13, paddingTop: 11, paddingBottom: 11, fontSize: 16, lineHeight: 23, color: c.text, textAlign: align, minHeight: 68 },
            Platform.OS === 'web' ? ({ height: Math.max(68, height), outlineStyle: 'none', resize: 'none' } as object) : null, font(400)]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {canShare ? (
          <Tap testID="draft-share" onPress={share} accessibilityLabel={t('draft.share')} style={[pill, main, { flex: 1 }]}>
            <Icon name="send" size={17} color={c.onAccent} /><T kind="strong" style={[{ color: c.onAccent }, font(600)]}>{t('draft.share')}</T>
          </Tap>
        ) : null}
        <Tap testID="draft-copy" onPress={() => void copy()} accessibilityLabel={t('draft.copy')} style={[pill, canShare ? other : [main, { flex: 1 }]]}>
          <Icon name="copy" size={17} color={canShare ? c.accentInk : c.onAccent} /><T kind="strong" style={[{ color: canShare ? c.accentInk : c.onAccent }, font(600)]}>{t('draft.copy')}</T>
        </Tap>
      </View>
      <T color="text2" style={{ fontSize: 14.5, paddingHorizontal: 4 }}>{t('draft.hint')}</T>
    </View>
  );
}
