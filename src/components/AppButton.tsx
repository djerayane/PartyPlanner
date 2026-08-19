import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

type AppButtonProps = Omit<ComponentProps<typeof Pressable>, 'children' | 'style'> & {
  label: string;
  icon?: ReactNode;
  selected?: boolean;
  variant?: 'filter' | 'primary' | 'secondary' | 'quiet' | 'danger';
};

export function AppButton({
  accessibilityState,
  disabled = false,
  icon,
  label,
  onPress,
  selected = false,
  variant = 'primary',
  ...props
}: AppButtonProps) {
  const theme = useAppTheme();
  const isDisabled = Boolean(disabled);
  const isFilter = variant === 'filter';
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';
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
        backgroundColor: isDisabled ? theme.surfaceMuted
          : isPrimary ? theme.accent
            : isDanger ? theme.dangerSoft
              : isFilter && selected ? theme.accentSoft
                : variant === 'quiet' ? 'transparent' : theme.surface,
        borderColor: isFilter && selected ? theme.accent : variant === 'secondary' ? theme.border : 'transparent',
        borderWidth: (isFilter && selected) || variant === 'secondary' ? 1 : 0,
        borderRadius: theme.radii.control,
        minHeight: theme.controlHeight,
        opacity: pressed && !isDisabled ? 0.88 : isDisabled ? 0.55 : 1,
        transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
      }]}
      {...props}>
      {icon}
      <Text style={[styles.label, {
        color: isDisabled
          ? theme.textMuted
          : isPrimary ? theme.onAccent
            : isDanger ? theme.danger
              : isFilter && selected ? theme.accent : theme.text,
      }]}>
        {visibleLabel}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  label: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
});
