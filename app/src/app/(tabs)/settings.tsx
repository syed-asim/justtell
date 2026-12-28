import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, ScrollView, View } from 'react-native';
import { LANGUAGE_LIST, factsOf, formatChatTime, formatNumber, formatTime, span } from '@justtell/core';
import { askPermission, getPermission, type Permission } from '../../reminders';
import { useApp, useData, type ThemeChoice } from '../../state/app';
import { saveFile } from '../../state/export-file';
import { TimePicker } from '../../ui/dates';
import { Button, Field, Group, Header, Row, Segments, Switch, T } from '../../ui/kit';
import { Picker, Sheet, useOverlay } from '../../ui/overlay';
import { useTheme } from '../../ui/theme';

const SNOOZE = [5, 10, 15, 30, 60];

export default function SettingsScreen() {
  const { t, user, language, setLanguage, theme, setTheme, rename, signOut, deleteAccount, api, errorText, ai } = useApp();
  const { c } = useTheme();
  const { ask, notify } = useOverlay();
  const client = useData();
  const router = useRouter();
  const settings = client.settings();
  const status = client.status();
  const [sheet, setSheet] = useState<'name' | 'language' | 'titles' | 'time' | 'snooze' | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [permission, setPermission] = useState<Permission>('unavailable');
  // The morning message is a notification whose button asks for a plan: only on a phone, and only with a model behind the server.
  const morning = ai && permission !== 'unavailable';

  const readPermission = useCallback(() => { getPermission().then(setPermission).catch(() => {}); }, []);
  useEffect(() => { readPermission(); const s = AppState.addEventListener('change', (v) => { if (v === 'active') readPermission(); }); return () => s.remove(); }, [readPermission]);

  const run = async (what: string, fn: () => Promise<unknown>) => { if (busy) return; setBusy(what); try { await fn(); } catch (e) { notify({ text: errorText(e) }); } finally { setBusy(null); } };
  const saveName = () => run('name', async () => { await rename(name); setSheet(null); });
  const exportData = () => run('export', async () => {
    await client.sync(); // include what is still waiting on this phone
    await saveFile(`justtell-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await api.exportData(), null, 2));
  });
  const leave = async () => {
    if (status.waiting) await client.sync();
    const lost = client.status().waiting;
    if (await ask({ title: t('set.signOutAsk'), ...(lost ? { body: t('set.signOutLost', { n: lost }) } : {}), confirm: t('set.signOut'), danger: Boolean(lost) })) await run('out', signOut);
  };
  const erase = async () => { if (await ask({ title: t('set.deleteAccount'), body: t('set.deleteAccountAsk'), confirm: t('set.deleteForGood'), danger: true })) await run('delete', deleteAccount); };
  const notifications = async () => { if (permission === 'ask') setPermission(await askPermission()); else await Linking.openSettings(); };

  const sync = status.syncing ? t('sync.syncing') : status.signedOut || status.online === false ? t('sync.offline') : status.waiting ? t('sync.waiting', { n: status.waiting }) : status.lastSync ? `${t('sync.done')} · ${formatChatTime(new Date(status.lastSync).toISOString())}` : t('sync.syncing');
  return (
    <View style={{ flex: 1, backgroundColor: c.sunken }}>
      <Header title={t('tab.settings')} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40, gap: 24, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
        <Group title={t('set.account')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}><T kind="heading" color="accentInk" center>{[...(user?.name || '?')][0]?.toLocaleUpperCase()}</T></View>
            <View style={{ flex: 1 }}><T kind="heading">{user?.name}</T><T kind="small" color="muted">{user?.email || user?.phone || (user?.google ? 'Google' : '')}</T></View>
          </View>
          <View style={{ height: 1, backgroundColor: c.border }} />
          <Row testID="edit-name" title={t('set.name')} value={user?.name || ''} onPress={() => { setName(user?.name || ''); setSheet('name'); }} />
          <Row testID="sync-now" title={t('sync.now')} detail={sync} onPress={() => { void client.sync(); }} last />
        </Group>

        <Group title={t('set.appearance')}>
          <Row testID="language-row" icon="globe" title={t('set.language')} value={LANGUAGE_LIST.find((l) => l.code === language)?.name} onPress={() => setSheet('language')} />
          {/* Only the model writes titles in another language than they were said in: without one there is nothing to choose. */}
          {ai ? <Row testID="titles-row" icon="edit" title={t('set.titles')} detail={settings.taskLanguage ? t('set.titlesHint') : undefined} value={LANGUAGE_LIST.find((l) => l.code === settings.taskLanguage)?.name || t('set.titlesSpoken')} onPress={() => setSheet('titles')} /> : null}
          <View style={{ padding: 12 }}><Segments<ThemeChoice> label={t('set.appearance')} value={theme} onChange={setTheme} options={[{ value: 'system', label: t('set.system') }, { value: 'light', label: t('set.light') }, { value: 'dark', label: t('set.dark') }]} /></View>
        </Group>

        <Group title={t('set.reminders')}>
          {permission === 'unavailable' ? <Row icon="bell" title={t('set.notifications')} detail={t('set.notificationsWeb')} />
            : permission === 'granted' ? <Row icon="bell" title={t('set.notifications')} value={t('set.notificationsOn')} tone="successInk" />
              : <Row icon="bell" title={t('set.notifications')} detail={t('set.notificationsOff')} right={<Button small title={t('set.turnOn')} onPress={() => { void notifications(); }} />} />}
          <Row testID="reminder-time" icon="clock" title={t('set.reminderTime')} detail={t('set.reminderTimeHint')} value={formatTime(settings.defaultReminderTime)} onPress={() => setSheet('time')} />
          <Row testID="snooze" icon="alarm" title={t('set.snooze')} value={span(settings.snoozeMinutes, 'minute', language)} onPress={() => setSheet('snooze')} last={!morning} />
          {morning ? <Row testID="morning" icon="sunrise" title={t('set.morning')} detail={t('set.morningHint')} right={<Switch value={settings.morning !== false} onChange={(on) => client.setSetting('morning', on)} label={t('set.morning')} />} last /> : null}
        </Group>

        <Group title={t('tab.tasks')}><Row testID="stages-row" icon="board" title={t('stages.title')} onPress={() => router.push('/stages')} last /></Group>

        {/* What the assistant remembers about the person is only used by a model: without one there is nothing to show. */}
        {ai ? (
          <Group>
            <Row testID="memory-row" icon="notes" title={t('memory.title')} value={settings.memory === false ? t('form.none') : formatNumber(factsOf(settings).length, language)} onPress={() => router.push('/memory')} last />
          </Group>
        ) : null}

        <Group title={t('set.data')}>
          {process.env.EXPO_PUBLIC_PREVIEW ? null : <Row testID="export" title={t('set.export')} onPress={exportData} />}
          <Row testID="sign-out" title={t('set.signOut')} onPress={() => { void leave(); }} />
          <Row testID="delete-account" title={t('set.deleteAccount')} danger onPress={() => { void erase(); }} last />
        </Group>
        <T kind="small" color="muted" center>{t('set.version', { v: Constants.expoConfig?.version || '' })}</T>
      </ScrollView>

      <Picker open={sheet === 'language'} onClose={() => setSheet(null)} title={t('set.language')} value={language} options={LANGUAGE_LIST.map((l) => ({ value: l.code, label: l.name }))} onPick={setLanguage} />
      <Picker open={sheet === 'titles'} onClose={() => setSheet(null)} title={t('set.titles')} value={settings.taskLanguage || ''} options={[{ value: '', label: t('set.titlesSpoken') }, ...LANGUAGE_LIST.map((l) => ({ value: l.code, label: l.name }))]}
        onPick={(v) => client.setSetting('taskLanguage', (v || null) as typeof settings.taskLanguage)} />
      <Picker open={sheet === 'snooze'} onClose={() => setSheet(null)} title={t('set.snooze')} value={settings.snoozeMinutes} options={SNOOZE.map((n) => ({ value: n, label: span(n, 'minute', language) }))} onPick={(n) => client.setSetting('snoozeMinutes', n)} />
      <Sheet open={sheet === 'time'} onClose={() => setSheet(null)} title={t('set.reminderTime')}><View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><TimePicker value={settings.defaultReminderTime} onChange={(v) => client.setSetting('defaultReminderTime', v)} /></View></Sheet>
      <Sheet open={sheet === 'name'} onClose={() => setSheet(null)} title={t('set.name')}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 14 }}>
          <Field testID="new-name" accessibilityLabel={t('set.name')} value={name} onChangeText={setName} maxLength={60} autoFocus autoComplete="name" onSubmitEditing={saveName} />
          <Button testID="save-name" title={t('save')} onPress={saveName} busy={busy === 'name'} disabled={!name.trim()} />
        </View>
      </Sheet>
    </View>
  );
}
