import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { useAppTheme } from '@/theme/tokens';

interface BlockedPhoneWarningProps {
  confirmLabel?: string;
  explanation: string | null;
  onBack(): void;
  onConfirm(): void;
}

export function BlockedPhoneWarning({
  confirmLabel = 'Ajouter quand même',
  explanation,
  onBack,
  onConfirm,
}: BlockedPhoneWarningProps) {
  const theme = useAppTheme();

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.panel,
        {
          backgroundColor: theme.surface,
          borderColor: theme.danger,
          borderRadius: theme.radii.panel,
        },
      ]}>
      <Text selectable style={[styles.title, { color: theme.danger }]}>Numéro bloqué</Text>
      <Text selectable style={{ color: theme.text }}>
        Ce numéro figure dans la liste des numéros bloqués.
      </Text>
      {explanation ? (
        <Text selectable style={[styles.explanation, { color: theme.text }]}>
          {explanation}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <AppButton label="Revenir" onPress={onBack} />
        <AppButton label={confirmLabel} onPress={onConfirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 12 },
  explanation: { fontWeight: '600' },
  panel: { borderWidth: 2, gap: 16, padding: 20 },
  title: { fontSize: 22, fontWeight: '800' },
});
