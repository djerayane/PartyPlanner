import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/tokens';

type ScreenProps = PropsWithChildren<{ scroll?: boolean; style?: ViewStyle }>;

export function Screen({ children, scroll = false, style }: ScreenProps) {
  const theme = useAppTheme();
  const contentStyle = [styles.content, style];
  if (scroll) {
    return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}><ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={contentStyle}>{children}</ScrollView></SafeAreaView>;
  }
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }, contentStyle]}>{children}</SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { flex: 1 }, content: { alignSelf: 'center', flexGrow: 1, maxWidth: 720, paddingHorizontal: 20, paddingBottom: 36, paddingTop: 20, width: '100%' } });
