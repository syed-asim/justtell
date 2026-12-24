import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Button, Field, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

export default function NameScreen() {
  const { t, rename, errorText, signOut } = useApp();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!name.trim() || busy) { setError(t('err.name')); return; }
    setBusy(true);
    try { await rename(name); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 460, alignSelf: 'center', gap: 22 }}>
        <T kind="title" accessibilityRole="header">{t('auth.nameTitle')}</T>
        <Field testID="name" accessibilityLabel={t('auth.name')} placeholder={t('auth.name')} value={name} onChangeText={(v) => { setName(v); setError(null); }} error={error} autoFocus autoComplete="name" textContentType="name" autoCapitalize="words" maxLength={60} returnKeyType="done" onSubmitEditing={save} />
        <View style={{ gap: 4 }}>
          <Button testID="start" title={t('auth.start')} onPress={save} busy={busy} disabled={!name.trim()} />
          <Button kind="text" small title={t('auth.change')} onPress={() => { void signOut(); }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
