import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Center, IconButton, T } from './kit';
import { useTheme } from './theme';

/** The top of a screen that was opened from another: the way back, a title, and its buttons. */
export function TopBar({ title, onBack, children }: { title?: string; onBack: () => void; children?: ReactNode }) {
  const { t } = useApp();
  const { font } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Center style={{ paddingTop: insets.top + 6, paddingStart: 10, paddingEnd: 12, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: insets.top + 54 }}>
      <IconButton testID="back" icon="back" label={t('back')} iconSize={23} onPress={onBack} />
      {title ? <T accessibilityRole="header" numberOfLines={1} style={[{ flex: 1, fontSize: 21, lineHeight: 28, letterSpacing: -0.3 }, font(600)]}>{title}</T> : null}
      {children}
    </Center>
  );
}
