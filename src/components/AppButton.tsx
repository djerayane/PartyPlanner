import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

type AppButtonProps = Omit<ComponentProps<typeof Pressable>, 'children' | 'style'> & {
  label: string;
  selected?: boolean;
  variant?: 'filter' | 'primary';
};

export function AppButton({
  accessibilityState,
  disabled = false,
  label,
  onPress,
  selected = false,
  variant = 'primary',
  ...props
}: AppButtonProps) {
  const theme = useAppTheme();
  const isDisabled = Boolean(disabled);
  const isFilter = variant === 'filter';
  const visibleLabel = isDisabled
    ? `${label} ${fr.form.unavailable}`
    : isFilter && selected
      ? `✓ ${label}`
      : label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        ...accessibilityState,
        disabled: isDisabled,
        selected: isFilter ? selected : accessibilityState?.selected,
      }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: isDisabled
          ? theme.surfaceMuted
          : isFilter && !selected
            ? theme.surface
            : theme.accent,
        borderColor: isFilter ? (selected ? theme.accent : theme.border) : 'transparent',
        borderWidth: isFilter ? 1 : 0,
        borderRadius: theme.radii.control,
        minHeight: theme.controlHeight,
        opacity: pressed && !isDisabled ? 0.88 : isDisabled ? 0.55 : 1,
        transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
      }]}
      {...props}>
      <Text style={[styles.label, {
        color: isDisabled
          ? theme.textMuted
          : isFilter && !selected
            ? theme.text
            : theme.onAccent,
      }]}>
        {visibleLabel}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  label: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
