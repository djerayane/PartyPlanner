import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { useAppTheme } from '@/theme/tokens';

interface CapacityWarningProps {
  capacity: number;
  confirmLabel?: string;
  onBack(): void;
  onConfirm(): void;
  proposedPeople: number;
}

export function CapacityWarning({
  capacity,
  confirmLabel = 'Ajouter quand même',
  onBack,
  onConfirm,
  proposedPeople,
}: CapacityWarningProps) {
  const theme = useAppTheme();

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.panel,
        {
          backgroundColor: theme.surface,
          borderColor: theme.warning,
          borderRadius: theme.radii.panel,
        },
      ]}>
      <Text selectable style={[styles.title, { color: theme.warning }]}>Capacité dépassée</Text>
      <Text selectable style={{ color: theme.text }}>
        Cette inscription porterait le total à {proposedPeople}{' '}
        {proposedPeople === 1 ? 'personne' : 'personnes'} pour une limite de{' '}
        {capacity}.
      </Text>
      <View style={styles.actions}>
        <AppButton label="Revenir" onPress={onBack} />
        <AppButton label={confirmLabel} onPress={onConfirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 12 },
  panel: { borderWidth: 2, gap: 16, padding: 20 },
  title: { fontSize: 22, fontWeight: '800' },
});
