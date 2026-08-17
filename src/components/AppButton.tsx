import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

type AppButtonProps = Omit<ComponentProps<typeof Pressable>, 'children' | 'style'> & { label: string };

export function AppButton({ disabled = false, label, onPress, ...props }: AppButtonProps) {
  const theme = useAppTheme();
  const isDisabled = Boolean(disabled);
  const visibleLabel = isDisabled ? `${label} — ${fr.form.unavailable}` : label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: isDisabled ? theme.surfaceMuted : theme.accent,
        borderRadius: theme.radii.control,
        minHeight: theme.controlHeight,
        opacity: pressed && !isDisabled ? 0.88 : isDisabled ? 0.55 : 1,
        transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
      }]}
      {...props}>
      <Text numberOfLines={1} style={[styles.label, { color: isDisabled ? theme.textMuted : theme.onAccent }]}>
        {visibleLabel}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  label: { fontSize: 16, fontWeight: '700' },
});
