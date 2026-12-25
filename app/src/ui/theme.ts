import { useMemo } from 'react';
import { Platform, StyleSheet, useColorScheme, type TextStyle } from 'react-native';
import { useApp } from '../state/app';

const light = {
  bg: '#ffffff', sunken: '#f6f6f7', surface: '#ffffff', surface2: '#f3f3f5', surface3: '#ebebee',
  text: '#17171c', text2: '#45454f', muted: '#62626d', faint: '#696974', border: '#ebebef', borderStrong: '#d9d9df',
  accent: '#3150e6', accentInk: '#2741c9', accentSoft: '#eef1fe', onAccent: '#ffffff',
  danger: '#d63636', onDanger: '#ffffff', dangerInk: '#c22f2f', dangerSoft: '#fdefef', warningInk: '#9a5310', warningSoft: '#fdf4e8',
  success: '#1f9d61', successInk: '#167a4a', successSoft: '#e9f7f0', high: '#e5484d', invert: '#17171c', onInvert: '#ffffff', shade: 'rgba(15,15,22,.42)', shadow: 'rgba(20,20,40,.12)',
  // The panel JustTell speaks from, and the text on it.
  hero: '#3150e6', onHero: '#ffffff', onHeroSoft: '#dfe5ff',
};
export type Colors = typeof light;
const dark: Colors = {
  bg: '#121215', sunken: '#0d0d10', surface: '#1a1a1f', surface2: '#222228', surface3: '#2b2b32',
  text: '#f2f2f5', text2: '#c8c8d0', muted: '#a0a0ab', faint: '#92929d', border: '#26262d', borderStrong: '#41414b',
  accent: '#6d86ff', accentInk: '#9aabff', accentSoft: '#1f2446', onAccent: '#0b0d1c',
  danger: '#f0605f', onDanger: '#1d0a0b', dangerInk: '#ff8f8e', dangerSoft: '#3a1c1e', warningInk: '#f6bd7f', warningSoft: '#36261a',
  success: '#3fc185', successInk: '#3fc185', successSoft: '#16302a', high: '#f0605f', invert: '#f2f2f5', onInvert: '#121215', shade: 'rgba(0,0,0,.6)', shadow: 'rgba(0,0,0,.5)',
  hero: '#27307a', onHero: '#ffffff', onHeroSoft: '#c9d2ff',
};

/** Board stage colours, readable as dots on both backgrounds. */
const STAGES: Record<string, [string, string]> = {
  slate: ['#7c7c88', '#9a9aa6'], blue: ['#3b6ef0', '#6f97ff'], violet: ['#7c55e0', '#a48bf5'], amber: ['#c98208', '#efb04a'],
  green: ['#1f9d61', '#3fc185'], rose: ['#d9436f', '#f2799b'], teal: ['#10908f', '#3fc0bd'], orange: ['#d9651a', '#f5935a'],
};

type Weight = 400 | 500 | 600 | 700;
const FILES: Record<Weight, string> = { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold', 700: 'Inter_700Bold' };
// Inter has no letters for these: use the phone's own font, which does.
const SYSTEM_FONT = new Set(['zh', 'hi', 'ar', 'bn', 'ur']);

export const radius = { s: 8, m: 12, l: 16, xl: 22, round: 999 };
export const MAX_WIDTH = 680;

export interface Theme { dark: boolean; c: Colors; rtl: boolean; font(weight: Weight): TextStyle; align: 'left' | 'right'; tall: number; stage(color: string): string }

export function useTheme(): Theme {
  const { theme, language, rtl } = useApp();
  const system = useColorScheme();
  const isDark = theme === 'system' ? system === 'dark' : theme === 'dark';
  return useMemo(() => ({
    dark: isDark,
    c: isDark ? dark : light,
    rtl,
    font: (weight) => (SYSTEM_FONT.has(language) ? { fontWeight: String(weight) as TextStyle['fontWeight'] } : { fontFamily: Platform.OS === 'web' ? `${FILES[weight]}, system-ui, sans-serif` : FILES[weight] }),
    // Phones mirror "left" themselves in right-to-left languages; browsers don't.
    align: Platform.OS === 'web' && rtl ? 'right' : 'left',
    tall: language === 'ur' ? 1.3 : SYSTEM_FONT.has(language) && language !== 'zh' ? 1.12 : 1,
    stage: (color) => (STAGES[color] || STAGES.slate!)[isDark ? 1 : 0],
  }), [isDark, language, rtl]);
}

export const hairline = StyleSheet.hairlineWidth;
