import type { ComponentProps } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useAppTheme } from '@/theme/tokens';

type AppTextFieldProps = ComponentProps<typeof TextInput> & { label: string };

export function AppTextField({ label, style, ...props }: AppTextFieldProps) {
  const theme = useAppTheme();
  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.textMuted}
        style={[styles.input, {
          backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radii.control,
          color: theme.text, minHeight: theme.controlHeight,
        }, style]}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 }, input: { borderWidth: 1, fontSize: 16, paddingHorizontal: 14 }, label: { fontSize: 14, fontWeight: '600' },
});
