/** Things shown on top of a screen: questions, sheets with choices, and short notices. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Icon } from './icons';
import { Button, T, Tap, type Choice } from './kit';
import { radius, useTheme } from './theme';

interface Question { title: string; body?: string; confirm: string; cancel?: string; danger?: boolean }
interface Notice { text: string; action?: { label: string; run: () => void } }
interface Overlay { ask(q: Question): Promise<boolean>; notify(n: Notice): void; /** Shows notices this much higher, for a screen with a message box at the bottom. */ lift(px: number): void }

const Context = createContext<Overlay | null>(null);
export const useOverlay = (): Overlay => { const v = useContext(Context); if (!v) throw new Error('useOverlay outside its provider'); return v; };

/** From the bottom on phones, in the middle on wide screens. */
export function Sheet({ open, onClose, title, children, scroll = true }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const { t, rtl } = useApp();
  const insets = useSafeAreaInsets();
  const head = title ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingStart: 20, paddingEnd: 12, paddingBottom: 6 }}>
      <T kind="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
      <Tap onPress={onClose} accessibilityLabel={t('close')} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} color={c.muted} /></Tap>
    </View>
  ) : null;
  const rise = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!open) return;
    rise.setValue(1);
    Animated.timing(rise, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [open, rise]);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1, backgroundColor: c.shade }} {...(Platform.OS === 'web' ? { dir: rtl ? 'rtl' : 'ltr' } : {})}>
        {/* Tapping outside also closes it; the button above says so to everyone else. */}
        <Pressable accessible={false} focusable={false} tabIndex={-1} importantForAccessibility="no" onPress={onClose} style={{ flexGrow: 1, flexShrink: 0, minHeight: 60 }} />
        <Animated.View accessibilityViewIsModal style={{ flexShrink: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.surface, borderTopStartRadius: radius.xl, borderTopEndRadius: radius.xl, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 14), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 80] }) }] }}>
          <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.borderStrong, marginBottom: 8 }} />
          {head}
          {scroll ? <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}>{children}</ScrollView> : children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A sheet to pick one thing from a list. */
export function Picker<V extends string | number>({ open, onClose, title, options, value, onPick, footer }: { open: boolean; onClose: () => void; title: string; options: Choice<V>[]; value?: V | null; onPick: (v: V) => void; footer?: ReactNode }) {
  const { c } = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: 8, paddingBottom: 6 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Tap key={String(o.value)} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ checked: on }} onPress={() => { onPick(o.value); onClose(); }}
              style={{ minHeight: 50, borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: on ? c.accentSoft : 'transparent' }}>
              {o.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: o.color }} /> : null}
              {o.icon ? <Icon name={o.icon} size={19} color={on ? c.accentInk : c.muted} /> : null}
              <T color={on ? 'accentInk' : 'text'} style={{ flex: 1 }}>{o.label}</T>
              {o.count !== undefined ? <T kind="small" color="muted">{o.count}</T> : null}
              {on ? <Icon name="check" size={18} color={c.accentInk} /> : null}
            </Tap>
          );
        })}
        {footer}
      </View>
    </Sheet>
  );
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const { t, rtl } = useApp();
  const insets = useSafeAreaInsets();
  const [question, setQuestion] = useState<Question | null>(null);
  const [notice, setNotice] = useState<(Notice & { n: number }) | null>(null);
  const [raised, lift] = useState(0);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const counter = useRef(0);
  const fade = useRef(new Animated.Value(0)).current;

  const reply = (yes: boolean) => { setQuestion(null); answer.current?.(yes); answer.current = null; };
  const ask = useCallback((q: Question) => new Promise<boolean>((resolve) => { answer.current?.(false); answer.current = resolve; setQuestion(q); }), []);
  const notify = useCallback((n: Notice) => { setNotice({ ...n, n: ++counter.current }); AccessibilityInfo.announceForAccessibility(n.text); }, []);

  useEffect(() => {
    if (!notice) return undefined;
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
    const timer = setTimeout(() => Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(() => setNotice((now) => (now?.n === notice.n ? null : now))), notice.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [notice, fade]);

  const value = useMemo(() => ({ ask, notify, lift }), [ask, notify]);
  return (
    <Context.Provider value={value}>
      {children}
      {notice ? (
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', start: 0, end: 0, bottom: insets.bottom + 72 + raised, paddingHorizontal: 16, alignItems: 'center', opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
          <View accessibilityRole="alert" style={{ maxWidth: 440, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.invert, borderRadius: 14, paddingStart: 16, paddingEnd: notice.action ? 6 : 16, minHeight: 48, boxShadow: `0 6px 24px ${c.shadow}` }}>
            <T kind="label" style={{ color: c.onInvert, flexShrink: 1, paddingVertical: 10 }} numberOfLines={2}>{notice.text}</T>
            {notice.action ? (
              <Tap testID="notice-action" accessibilityLabel={notice.action.label} onPress={() => { notice.action!.run(); setNotice(null); }} style={{ paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' }}>
                <T kind="label" style={{ color: c.onInvert, textDecorationLine: 'underline' }}>{notice.action.label}</T>
              </Tap>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
      <Modal visible={Boolean(question)} transparent animationType="fade" onRequestClose={() => reply(false)} statusBarTranslucent navigationBarTranslucent>
        <View style={{ flex: 1, backgroundColor: c.shade, alignItems: 'center', justifyContent: 'center', padding: 24 }} {...(Platform.OS === 'web' ? { dir: rtl ? 'rtl' : 'ltr' } : {})}>
          {question ? (
            <View accessibilityViewIsModal accessibilityRole="alert" style={{ width: '100%', maxWidth: 380, backgroundColor: c.surface, borderRadius: radius.xl, padding: 22, gap: 8 }}>
              <T kind="heading">{question.title}</T>
              {question.body ? <T color="text2">{question.body}</T> : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <Button testID="ask-no" kind="soft" small title={question.cancel || t('cancel')} onPress={() => reply(false)} style={{ flex: 1, minHeight: 46 }} />
                <Button testID="ask-yes" kind={question.danger ? 'danger' : 'primary'} small title={question.confirm} onPress={() => reply(true)} style={{ flex: 1, minHeight: 46 }} />
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </Context.Provider>
  );
}
