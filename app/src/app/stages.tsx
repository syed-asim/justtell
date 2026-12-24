/** The columns of the board: names, colours, order, and which to show. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LOCKED_STAGES, MAX_STAGES, STAGE_COLORS, TaskError, type Stage } from '@justtell/core';
import { useApp, useData } from '../state/app';
import { Icon } from '../ui/icons';
import { Button, Center, Field, Group, IconButton, Switch, T, Tap } from '../ui/kit';
import { Sheet, useOverlay } from '../ui/overlay';
import { hairline, useTheme } from '../ui/theme';

export default function StagesScreen() {
  const { t } = useApp();
  const { c, stage: stageColor } = useTheme();
  const { ask, notify } = useOverlay();
  const { tasks: engine } = useData();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<Stage | 'new' | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('slate');
  const [error, setError] = useState<string | null>(null);
  const stages = engine.getStages();

  const attempt = (fn: () => void): boolean => {
    try { fn(); return true; } catch (e) { const text = t(`error.${e instanceof TaskError ? e.code : 'invalid'}`); if (editing) setError(text); else notify({ text }); return false; }
  };
  const edit = (s: Stage | 'new') => { setEditing(s); setError(null); setName(s === 'new' ? '' : s.name); setColor(s === 'new' ? STAGE_COLORS[stages.length % STAGE_COLORS.length]! : s.color); };
  const save = () => { if (attempt(() => { if (editing === 'new') engine.addStage(name, color); else if (editing) engine.updateStage(editing.id, { ...(name.trim() === editing.name ? {} : { name }), color }); })) setEditing(null); };
  const remove = async (s: Stage) => {
    setEditing(null);
    const first = stages.find((x) => x.id === 'todo')!;
    if (Platform.OS === 'ios') await new Promise((r) => setTimeout(r, 450)); // one sheet has to be gone before the next can open
    if (await ask({ title: s.name, body: t('stages.deleteAsk', { name: first.name }), confirm: t('delete'), danger: true })) attempt(() => { engine.deleteStage(s.id); });
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.sunken }}>
      <Center style={{ paddingTop: insets.top + 8, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6, paddingBottom: 6 }}>
        <IconButton testID="back" icon="back" label={t('back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/tasks'))} />
        <T kind="heading" accessibilityRole="header">{t('stages.title')}</T>
      </Center>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <Group hint={t('stages.hint')}>
          {stages.map((s, i) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', paddingStart: 16, paddingEnd: 12, minHeight: 58, gap: 2, borderBottomWidth: i === stages.length - 1 ? 0 : hairline, borderBottomColor: c.borderStrong }}>
              <Tap testID={`edit-${s.name}`} onPress={() => edit(s)} accessibilityLabel={`${t('edit')}: ${s.name}`} style={{ flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: stageColor(s.color) }} />
                <T style={{ flexShrink: 1 }} color={s.hidden ? 'muted' : 'text'}>{s.name}</T>
                <Icon name="edit" size={14} color={c.faint} />
              </Tap>
              <IconButton icon="up" iconSize={17} size={38} color="muted" label={`${t('stages.up')}: ${s.name}`} disabled={i === 0} onPress={() => attempt(() => { engine.moveStage(s.id, -1); })} />
              <IconButton icon="down" iconSize={17} size={38} color="muted" label={`${t('stages.down')}: ${s.name}`} disabled={i === stages.length - 1} onPress={() => attempt(() => { engine.moveStage(s.id, 1); })} />
              <View style={{ width: 6 }} />
              <Switch label={`${t('stages.show')}: ${s.name}`} value={!s.hidden} onChange={(v) => { if (!v && stages.filter((x) => !x.hidden).length === 1) return; attempt(() => { engine.updateStage(s.id, { hidden: !v }); }); }} />
            </View>
          ))}
        </Group>
        {stages.length < MAX_STAGES ? <Button testID="add-stage" kind="plain" icon="plus" title={t('stages.add')} onPress={() => edit('new')} /> : null}
      </ScrollView>
      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? t('stages.add') : t('edit')}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 18 }}>
          <Field testID="stage-name" label={t('stages.name')} value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} maxLength={30} autoFocus={editing === 'new'} onSubmitEditing={save} />
          <View style={{ gap: 8 }}>
            <T kind="label" color="text2">{t('stages.color')}</T>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('stages.color')} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {STAGE_COLORS.map((v, i) => <Tap key={v} testID={`color-${v}`} accessibilityRole="radio" accessibilityState={{ checked: v === color }} accessibilityLabel={`${t('stages.color')} ${i + 1}`} onPress={() => setColor(v)} style={{ width: 38, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: stageColor(v), alignItems: 'center', justifyContent: 'center' }}>{v === color ? <Icon name="check" size={17} color={c.surface} stroke={3} /> : null}</View></Tap>)}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {editing && editing !== 'new' && !LOCKED_STAGES.includes(editing.id) ? <Button testID="delete-stage" kind="soft" title={t('delete')} onPress={() => remove(editing)} style={{ flex: 1 }} /> : null}
            <Button testID="save-stage" title={t('save')} onPress={save} style={{ flex: 1 }} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
