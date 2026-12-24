/** The building blocks every screen uses. */
import * as Haptics from 'expo-haptics';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type AccessibilityState, type PressableProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icons';
import { MAX_WIDTH, hairline, radius, useTheme, type Colors } from './theme';

const SIZES = {
  hero: [30, 1.2, 600, -0.7], title: [24, 1.25, 600, -0.5], heading: [17, 1.35, 600, -0.2], body: [16, 1.45, 400, -0.1], strong: [16, 1.4, 500, -0.15], label: [14, 1.4, 500, -0.05], small: [13, 1.4, 400, 0], caption: [12, 1.35, 500, 0],
} as const;
export type TextKind = keyof typeof SIZES;

export function T({ kind = 'body', color = 'text', center, style, ...props }: TextProps & { kind?: TextKind; color?: keyof Colors; center?: boolean }) {
  const { c, font, align, tall } = useTheme();
  const [size, line, weight, spacing] = SIZES[kind];
  return <Text maxFontSizeMultiplier={1.6} {...props} style={[{ fontSize: size, lineHeight: Math.round(size * line * tall), letterSpacing: tall > 1 ? 0 : spacing, color: c[color], textAlign: center ? 'center' : align }, font(weight), style]} />;
}

const ring = (c: Colors): ViewStyle => (Platform.OS === 'web' ? ({ outlineColor: c.accent, outlineStyle: 'solid', outlineWidth: 2, outlineOffset: 2 } as ViewStyle) : {});

/** On or off, open or closed, said in the way phones and browsers each understand. */
function spoken(state: AccessibilityState | undefined, role: string): object {
  if (Platform.OS !== 'web' || !state) return { accessibilityState: state };
  const { checked, selected, expanded, busy } = state;
  return { ...(checked === undefined ? {} : { 'aria-checked': checked }), ...(expanded === undefined ? {} : { 'aria-expanded': expanded }), ...(busy ? { 'aria-busy': true } : {}), ...(selected === undefined ? {} : { [role === 'button' ? 'aria-pressed' : 'aria-selected']: selected }) };
}

/** Pressable with the same feedback everywhere, and a visible focus ring for keyboards. */
export function Tap({ style, fade = 0.6, children, accessibilityState, ...props }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; fade?: number; children?: ReactNode }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <Pressable accessibilityRole="button" {...props} {...spoken(accessibilityState, props.accessibilityRole || 'button')} onFocus={(e) => { setFocus(Platform.OS === 'web' && (e.target as unknown as HTMLElement)?.matches?.(':focus-visible') === true); props.onFocus?.(e); }} onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
      style={({ pressed }) => [style, pressed && { opacity: fade }, props.disabled && { opacity: 0.45 }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as ViewStyle), focus && ring(c)]}>
      {children}
    </Pressable>
  );
}

export function Button({ title, onPress, kind = 'primary', icon, busy, disabled, small, style, testID }: { title: string; onPress?: () => void; kind?: 'primary' | 'plain' | 'soft' | 'danger' | 'text'; icon?: IconName | ReactNode; busy?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  const [bg, fg] = ({ primary: [c.accent, c.onAccent], plain: [c.surface, c.text], soft: [c.surface2, c.text], danger: [c.danger, c.onDanger], text: ['transparent', c.accentInk] } as const)[kind];
  return (
    <Tap testID={testID} onPress={onPress} disabled={disabled || busy} accessibilityLabel={title} accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      style={[{ minHeight: small ? 40 : 52, paddingHorizontal: small ? 14 : 20, paddingVertical: 8, borderRadius: small ? radius.m : 14, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, kind === 'plain' && { borderWidth: 1, borderColor: c.borderStrong }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : typeof icon === 'string' ? <Icon name={icon as IconName} size={small ? 17 : 19} color={fg} /> : icon}
      <T kind={small ? 'label' : 'strong'} style={{ color: fg, flexShrink: 1 }} center>{title}</T>
    </Tap>
  );
}

export function IconButton({ icon, label, onPress, color = 'text2', size = 44, tint, disabled, testID, iconSize = 21 }: { icon: IconName; label: string; onPress: () => void; color?: keyof Colors; size?: number; tint?: keyof Colors; disabled?: boolean; testID?: string; iconSize?: number }) {
  const { c } = useTheme();
  return (
    <Tap testID={testID} onPress={onPress} disabled={disabled} accessibilityLabel={label} hitSlop={Math.max(0, (44 - size) / 2)} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', ...(tint ? { backgroundColor: c[tint] } : {}) }}>
      <Icon name={icon} size={iconSize} color={c[color]} />
    </Tap>
  );
}

/** Browsers lay out an empty field left to right; its hint must follow the language. */
export const hintDirection = (rtl: boolean, value?: string): object => (Platform.OS === 'web' && !value ? { dir: rtl ? 'rtl' : 'ltr' } : {});

export function Field({ label, error, style, box, ref, ...props }: TextInputProps & { label?: string; error?: string | null; box?: StyleProp<ViewStyle>; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const { c, font, align, rtl } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6 }, box]}>
      {label ? <T kind="label" color="text2">{label}</T> : null}
      <TextInput ref={ref} accessibilityLabel={label || props.placeholder} placeholderTextColor={c.faint} selectionColor={c.accent} maxFontSizeMultiplier={1.6} {...hintDirection(rtl, props.value)} {...props}
        onFocus={(e) => { setFocus(true); props.onFocus?.(e); }} onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
        style={[{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: error ? c.danger : focus ? c.accent : c.borderStrong, backgroundColor: c.surface, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: c.text, textAlign: align }, font(400), Platform.OS === 'web' && ({ outlineStyle: 'none' } as unknown as TextStyle), style]} />
      {error ? <T kind="small" color="dangerInk" accessibilityRole="alert">{error}</T> : null}
    </View>
  );
}

/** `name`: what is read out when there is only an icon. */
export interface Choice<V> { value: V; label: string; name?: string; icon?: IconName; color?: string; count?: number }

/** One of a few choices, side by side. */
export function Segments<V extends string | number>({ options, value, onChange, label, style, onGrey }: { onGrey?: boolean; options: Choice<V>[]; value: V; onChange: (v: V) => void; label: string; style?: StyleProp<ViewStyle> }) {
  const { c, dark } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: 'row', backgroundColor: onGrey && !dark ? c.surface3 : c.surface2, borderRadius: radius.m, padding: 3, gap: 2 }, style]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap key={String(o.value)} onPress={() => onChange(o.value)} accessibilityRole="radio" testID={`choice-${o.value}`} accessibilityLabel={o.name || o.label} accessibilityState={{ checked: on }}
            style={[{ flex: 1, minHeight: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingVertical: 4 }, on && { backgroundColor: dark ? c.surface3 : c.surface, boxShadow: `0 1px 3px ${c.shadow}` }]}>
            {o.color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: o.color }} /> : null}
            {o.icon ? <Icon name={o.icon} size={16} color={on ? c.text : c.muted} /> : null}
            {o.label ? <T kind="label" color={on ? 'text' : 'muted'} numberOfLines={2} center style={{ flexShrink: 1 }}>{o.label}</T> : null}
          </Tap>
        );
      })}
    </View>
  );
}

/** One of a few choices with longer names: they wrap onto the next line. */
export function Pills<V extends string>({ options, value, onChange, label, prefix }: { options: Choice<V>[]; value: V; onChange: (v: V) => void; label: string; prefix: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => (
        <Tap key={o.value} testID={`${prefix}-${o.value}`} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ checked: value === o.value }} accessibilityLabel={o.label} style={{ minHeight: 40, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, justifyContent: 'center', backgroundColor: value === o.value ? c.accentSoft : c.surface2 }}>
          <T kind="label" color={value === o.value ? 'accentInk' : 'text2'}>{o.label}</T>
        </Tap>
      ))}
    </View>
  );
}

export function Chip({ label, on, onPress, icon, count, dot, alert, expand, onGrey, testID }: { onGrey?: boolean; label: string; on?: boolean; onPress: () => void; icon?: IconName; count?: string; dot?: string; alert?: boolean; expand?: boolean; testID?: string }) {
  const { c, dark } = useTheme();
  const fg = on ? c.onInvert : alert ? c.dangerInk : c.text2;
  return (
    <Tap testID={testID} onPress={onPress} accessibilityState={{ selected: Boolean(on) }} accessibilityLabel={count ? `${label}, ${count}` : label} hitSlop={{ top: 4, bottom: 4 }}
      style={{ minHeight: 36, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on ? c.invert : alert ? c.dangerSoft : onGrey && !dark ? c.surface3 : c.surface2 }}>
      {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
      {icon ? <Icon name={icon} size={15} color={fg} /> : null}
      <T kind="label" style={{ color: fg }}>{label}</T>
      {count ? <T kind="caption" style={{ color: fg, opacity: 0.75 }}>{count}</T> : null}
      {expand ? <Icon name="expand" size={14} color={fg} /> : null}
    </Tap>
  );
}

/** A row of chips that scrolls sideways when there isn't room. */
export function ChipRow({ children, label, pad = 20 }: { children: ReactNode; label?: string; pad?: number }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: pad, paddingVertical: 3 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

export function Switch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { c } = useTheme();
  return (
    <Tap accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} hitSlop={8} fade={0.85}
      style={{ width: 48, height: 29, borderRadius: 15, padding: 3, backgroundColor: value ? c.accent : c.borderStrong, alignItems: value ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 23, height: 23, borderRadius: 12, backgroundColor: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.25)' }} />
    </Tap>
  );
}

/** A rounded group of rows, as in the phone's own settings. */
export function Group({ title, children, hint, style }: { title?: string; children: ReactNode; hint?: string; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <View style={[{ gap: 8 }, style]}>
      {title ? <T kind="label" color="muted" style={{ paddingHorizontal: 4 }}>{title}</T> : null}
      <View style={{ backgroundColor: c.surface, borderRadius: radius.l, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}>{children}</View>
      {hint ? <T kind="small" color="muted" style={{ paddingHorizontal: 4 }}>{hint}</T> : null}
    </View>
  );
}

export function Row({ icon, title, value, detail, onPress, right, danger, last, open, tone, testID }: { icon?: IconName; title: string; value?: string; detail?: string; onPress?: () => void; right?: ReactNode; danger?: boolean; last?: boolean; open?: boolean; tone?: keyof Colors; testID?: string }) {
  const { c, align } = useTheme();
  const body = (
    <>
      {icon ? <View style={{ flexShrink: 0 }}><Icon name={icon} size={19} color={danger ? c.dangerInk : c.muted} /></View> : null}
      <View style={{ flexShrink: 1, flexGrow: value && !detail ? 0 : 1, paddingVertical: 12, gap: 1 }}>
        <T color={danger ? 'dangerInk' : 'text'} style={{ fontSize: 15.5 }}>{title}</T>
        {detail ? <T kind="small" color="muted">{detail}</T> : null}
      </View>
      {value ? <T kind="label" color={tone || 'muted'} style={[detail ? { flexShrink: 0 } : { flex: 1 }, { textAlign: align === 'left' ? 'right' : 'left' }]} numberOfLines={detail ? 1 : 2}>{value}</T> : null}
      {right}
      {onPress && !right ? (open === undefined ? (danger ? null : <Icon name="next" size={17} color={c.faint} />) : <View style={open ? { transform: [{ rotate: '180deg' }] } : null}><Icon name="expand" size={17} color={c.faint} /></View>) : null}
    </>
  );
  const box: ViewStyle = { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: last ? 0 : hairline, borderBottomColor: c.borderStrong };
  return onPress ? <Tap testID={testID} onPress={onPress} accessibilityLabel={[title, value].filter(Boolean).join(': ')} {...(open === undefined ? {} : { accessibilityState: { expanded: open } })} style={box}>{body}</Tap> : <View style={box}>{body}</View>;
}

/** The top of a tab: a large title and its buttons. */
export function Header({ title, children, below }: { title: string; children?: ReactNode; below?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 10 }}>
      <Center><View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingStart: 20, paddingEnd: 12, gap: 4 }}>
        <T kind="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
        {children}
      </View></Center>
      {below ? <View style={{ paddingTop: 6 }}>{below}</View> : null}
    </View>
  );
}

/** Keeps lines readable on tablets. */
export const Center = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }, style]}>{children}</View>;

export const Divider = () => { const { c } = useTheme(); return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.borderStrong }} />; };

/** A light tap you can feel, on phones that have it. */
export const buzz = () => { if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
