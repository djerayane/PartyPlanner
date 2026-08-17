import type { PropsWithChildren } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, ViewStyle } from 'react-native';

import { useAppTheme } from '@/theme/tokens';

type ScreenProps = PropsWithChildren<{ scroll?: boolean; style?: ViewStyle }>;

export function Screen({ children, scroll = false, style }: ScreenProps) {
  const theme = useAppTheme();
  const contentStyle = [styles.content, style];
  if (scroll) {
    return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}><ScrollView contentContainerStyle={contentStyle}>{children}</ScrollView></SafeAreaView>;
  }
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }, contentStyle]}>{children}</SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { flex: 1 }, content: { flexGrow: 1, padding: 24 } });
