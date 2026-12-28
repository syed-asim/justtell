/** What the phone tells us about its owner's preferences. */
import { getCalendars, getLocales } from 'expo-localization';
import { Platform } from 'react-native';
import { pickLanguage } from '@justtell/core';

export const deviceLanguage = () => pickLanguage(getLocales().map((l) => l.languageTag));

/** The languages the phone is set up for, its owner's first: a hint for speech to text about which languages they speak. */
export const deviceLanguages = (): string[] => [...new Set(getLocales().map((l) => (l.languageCode || l.languageTag.split('-')[0] || '').toLowerCase()).filter((c) => /^[a-z]{2,3}$/.test(c)))].slice(0, 6);

/** The locale for dates and times in a language: the phone's own region and clock if they fit. */
export function localeFor(language: string): string {
  const own = getLocales().map((l) => l.languageTag).find((tag) => tag.split('-')[0] === language) || language;
  const h24 = getCalendars()[0]?.uses24hourClock;
  const base = own.replace(/-u-.*$/i, ''); // no Intl.Locale: phones' engine doesn't have it
  return h24 === null || h24 === undefined || Platform.OS === 'web' ? base : `${base}-u-hc-${h24 ? 'h23' : 'h12'}`;
}

export const timeZone = () => getCalendars()[0]?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const deviceName = Platform.select({ ios: 'iPhone', android: 'Android', default: 'Web' });
/** The first day of the week here, 0 (Sunday) to 6. */
export const firstWeekday = () => { const d = getCalendars()[0]?.firstWeekday; return d ? d - 1 : 1; };
