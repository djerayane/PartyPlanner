import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/tokens';

type StatePanelProps = PropsWithChildren<{ title: string }>;

export function StatePanel({ children, title }: StatePanelProps) {
  const theme = useAppTheme();
  return (
    <View accessibilityRole="summary" style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radii.panel }]}>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ panel: { borderWidth: 1, gap: 12, padding: 20 }, title: { fontSize: 18, fontWeight: '700', textAlign: 'center' } });
