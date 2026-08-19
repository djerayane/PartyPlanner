import { useContext, type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/tokens';

type ScreenProps = PropsWithChildren<{ scroll?: boolean; style?: ViewStyle }>;

export function Screen({ children, scroll = false, style }: ScreenProps) {
  const theme = useAppTheme();
  const insets = useContext(SafeAreaInsetsContext) ?? {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  };
  const contentStyle = [
    styles.content,
    {
      paddingBottom: 36 + insets.bottom,
      paddingLeft: 20 + insets.left,
      paddingRight: 20 + insets.right,
      paddingTop: 20 + insets.top,
    },
    style,
  ];
  if (scroll) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={contentStyle}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 }, content: { alignSelf: 'center', flexGrow: 1, maxWidth: 720, paddingHorizontal: 20, paddingBottom: 36, paddingTop: 20, width: '100%' } });
