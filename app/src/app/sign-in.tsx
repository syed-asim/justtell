/** Google, or a one-time code by email or text message. */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGUAGE_LIST, type ServerConfig, type SignIn } from '@justtell/core';
import { useApp } from '../state/app';
import { deviceName } from '../state/device';
import { googleReady } from '../state/google';
import { Icon } from '../ui/icons';
import { Button, Field, IconButton, T, Tap } from '../ui/kit';
import { GoogleMark, Logo } from '../ui/logo';
import { Picker, useOverlay } from '../ui/overlay';
import { useTheme } from '../ui/theme';

interface Challenge { challengeId: string; to: string; devCode?: string }

export default function SignInScreen() {
  const { t, api, language, setLanguage, again, cancelAgain, user, client, finishSignIn, signInWithGoogle, errorText } = useApp();
  const { c } = useTheme();
  const { ask } = useOverlay();
  const insets = useSafeAreaInsets();
  const [server, setServer] = useState<ServerConfig | null>(null);
  const [to, setTo] = useState(again ? user?.email || user?.phone || '' : '');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState<'google' | 'code' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [languages, setLanguages] = useState(false);

  useEffect(() => { let gone = false; api.config().then((v) => { if (!gone) setServer(v); }).catch(() => {}); return () => { gone = true; }; }, [api]);

  const google = (server?.google ?? true) && googleReady();
  const phone = server?.phone ?? true;

  /** Someone else signing in on this phone would replace changes that were never sent. */
  const finish = async (result: SignIn) => {
    const lost = again && client && result.user.id !== user?.id ? client.status().waiting : 0;
    if (lost && !(await ask({ title: t('set.signOutLost', { n: lost }), confirm: t('auth.continue'), danger: true }))) return;
    await finishSignIn(result);
  };
  const run = async (kind: 'google' | 'code', fn: () => Promise<unknown>) => {
    setBusy(kind); setError(null);
    try { await fn(); } catch (e) { setError(kind === 'google' && !(e instanceof Error && 'code' in e && e.code === 'offline') ? t('err.google_failed') : errorText(e)); } finally { setBusy(null); }
  };
  const start = () => run('code', async () => setChallenge(await api.startCode(to, language)));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, flexDirection: 'row', minHeight: 52 }}>
        {challenge || again ? <IconButton icon="back" label={t('back')} onPress={() => { setError(null); if (challenge) setChallenge(null); else cancelAgain(); }} /> : null}
        <View style={{ flex: 1 }} />
        <Tap testID="language" onPress={() => setLanguages(true)} accessibilityLabel={t('set.language')} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingHorizontal: 12 }}>
          <Icon name="globe" size={17} color={c.muted} /><T kind="label" color="text2">{LANGUAGE_LIST.find((l) => l.code === language)?.name}</T>
        </Tap>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'center' }}>
        {challenge ? <CodeStep challenge={challenge} setChallenge={setChallenge} finish={finish} /> : (
          <>
            <View style={{ gap: 12, paddingBottom: 36, paddingTop: 12 }}>
              <Logo size={60} />
              <T kind="hero" accessibilityRole="header" style={{ marginTop: 14 }}>JustTell</T>
              <T color="muted" style={{ fontSize: 17, lineHeight: 26 }}>{again ? t('auth.expired') : t('auth.tagline')}</T>
            </View>
            <View style={{ gap: 14 }}>
              {google ? <Button testID="google" kind="plain" title={t('auth.google')} icon={<GoogleMark />} busy={busy === 'google'} disabled={busy !== null} onPress={() => run('google', signInWithGoogle)} />
                : server?.dev ? <Button testID="google" kind="plain" title={t('auth.googleSoon')} icon={<GoogleMark />} disabled /> : null}
              {google || server?.dev ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 2 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: c.border }} /><T kind="small" color="muted">{t('auth.or')}</T><View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
                </View>
              ) : null}
              <Field testID="destination" label={phone ? t('auth.emailOrPhone') : t('auth.email')} placeholder={phone ? 'name@example.com / +1 …' : 'name@example.com'} value={to} onChangeText={(v) => { setTo(v); setError(null); }} error={error}
                autoCapitalize="none" autoCorrect={false} autoComplete={phone ? 'username' : 'email'} textContentType="username" keyboardType={phone ? 'default' : 'email-address'} inputMode={phone ? 'text' : 'email'} returnKeyType="go" onSubmitEditing={() => { if (to.trim()) void start(); }} />
              <Button testID="continue" title={t('auth.continue')} busy={busy === 'code'} disabled={!to.trim() || busy !== null} onPress={start} />
              <T kind="small" color="muted" center>{t('auth.hint')}</T>
            </View>
          </>
        )}
      </ScrollView>
      <Picker open={languages} onClose={() => setLanguages(false)} title={t('set.language')} value={language} options={LANGUAGE_LIST.map((l) => ({ value: l.code, label: l.name }))} onPick={setLanguage} />
    </KeyboardAvoidingView>
  );
}

const RESEND = 30;

function CodeStep({ challenge, setChallenge, finish }: { challenge: Challenge; setChallenge: (c: Challenge | null) => void; finish: (r: SignIn) => Promise<void> }) {
  const { t, api, language, errorText } = useApp();
  const { c, font } = useTheme();
  const { notify } = useOverlay();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [wait, setWait] = useState(RESEND);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => { if (wait <= 0) return undefined; const timer = setTimeout(() => setWait((n) => n - 1), 1000); return () => clearTimeout(timer); }, [wait]);

  const check = async (value: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await finish(await api.verifyCode(challenge.challengeId, value, deviceName)); } catch (e) { setError(errorText(e)); setCode(''); setBusy(false); input.current?.focus(); }
  };
  const type = (v: string) => { const digits = v.normalize('NFKC').replace(/[٠-٩۰-۹०-९০-৯]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯'.indexOf(d) % 10)).replace(/\D/g, '').slice(0, 6); setCode(digits); setError(null); if (digits.length === 6) void check(digits); };
  const resend = async () => {
    setError(null);
    try { setChallenge(await api.startCode(challenge.to, language)); setCode(''); setWait(RESEND); notify({ text: t('auth.newCodeSent') }); } catch (e) { setError(errorText(e)); }
  };
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 8 }}>
        <T kind="title" accessibilityRole="header">{t('auth.codeTitle')}</T>
        <T color="muted">{t('auth.codeSent', { to: `\u2066${challenge.to}\u2069` })}</T>
      </View>
      <View style={{ gap: 10 }}>
        {/* One real field over six boxes, so pasting and the phone's code suggestion work. */}
        <View style={{ height: 60 }}>
          <View style={{ flexDirection: Platform.OS !== 'web' || document.documentElement.dir !== 'rtl' ? 'row' : 'row-reverse', gap: 8, height: 60 }} aria-hidden {...(Platform.OS === 'web' ? {} : { direction: 'ltr' })}>
            {Array.from({ length: 6 }, (_, i) => {
              const here = focus && i === Math.min(code.length, 5);
              return <View key={i} style={{ flex: 1, borderRadius: 14, borderWidth: here ? 2 : 1.5, borderColor: error ? c.danger : here ? c.accent : c.borderStrong, alignItems: 'center', justifyContent: 'center' }}><T kind="title">{code[i] || ''}</T></View>;
            })}
          </View>
          <TextInput ref={input} testID="code" autoFocus value={code} onChangeText={type} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} accessibilityLabel={t('auth.code')} keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode" caretHidden editable={!busy}
            style={[{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, color: 'transparent', backgroundColor: 'transparent', fontSize: 16 }, font(400), Platform.OS === 'web' && ({ outlineStyle: 'none', caretColor: 'transparent' } as object)]} />
        </View>
        {error ? <T kind="small" color="dangerInk" accessibilityRole="alert">{error}</T> : null}
        {challenge.devCode ? <T testID="dev-code" kind="small" color="warningInk">{`Development: ${challenge.devCode}`}</T> : null}
      </View>
      <Button testID="verify" title={t('auth.continue')} busy={busy} disabled={code.length < 6} onPress={() => check(code)} />
      <View style={{ gap: 2 }}>
        <Button testID="resend" kind="text" small title={wait > 0 ? t('auth.resendIn', { n: wait }) : t('auth.resend')} disabled={wait > 0} onPress={resend} />
        <Button testID="change" kind="text" small title={t('auth.change')} onPress={() => setChallenge(null)} />
      </View>
    </View>
  );
}
