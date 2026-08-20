import { Pressable, StyleSheet, Text, View } from 'react-native';

import { resolveGuestLabel } from '@/contacts/contactDirectory';
import type { CountryCode } from '@/domain/phone';
import type { RegistrationRecord } from '@/domain/types';
import { useAppTheme } from '@/theme/tokens';

interface NoShowSelectorProps {
  defaultCountry?: CountryCode;
  onToggle(registrationId: string): void;
  onToggleAll(): void;
  registrations: RegistrationRecord[];
  selectedIds: ReadonlySet<string>;
}

function Checkmark({ checked }: { checked: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.checkbox, {
      backgroundColor: checked ? theme.accent : theme.surface,
      borderColor: checked ? theme.accent : theme.border,
      borderRadius: theme.radii.control / 2,
    }]}>
      {checked ? (
        <Text style={{ color: theme.onAccent, fontWeight: '800' }}>✓</Text>
      ) : null}
    </View>
  );
}

export function NoShowSelector({
  defaultCountry = 'FR',
  onToggle,
  onToggleAll,
  registrations,
  selectedIds,
}: NoShowSelectorProps) {
  const theme = useAppTheme();
  const allSelected = registrations.length > 0
    && registrations.every((registration) => selectedIds.has(registration.id));

  return (
    <View style={styles.list}>
      <Pressable
        accessibilityLabel="Sélectionner tous les absents"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: allSelected }}
        onPress={onToggleAll}
        style={[styles.row, {
          backgroundColor: theme.surfaceMuted,
          borderColor: theme.border,
          borderRadius: theme.radii.control,
          minHeight: theme.controlHeight,
        }]}>
        <Checkmark checked={allSelected} />
        <Text style={[styles.selectAll, { color: theme.text }]}>Sélectionner tous les absents</Text>
      </Pressable>
      {registrations.map((registration) => {
        const label = resolveGuestLabel(registration, null, defaultCountry);
        const checked = selectedIds.has(registration.id);
        const partySize = registration.additionalGuests + 1;
        return (
          <Pressable
            accessibilityLabel={`Bloquer ${label.primary}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            key={registration.id}
            onPress={() => onToggle(registration.id)}
            style={[styles.row, {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: theme.radii.control,
              minHeight: theme.controlHeight,
            }]}>
            <Checkmark checked={checked} />
            <View style={styles.labelGroup}>
              <Text style={[styles.name, { color: theme.text }]}>{label.primary}</Text>
              {label.secondary ? (
                <Text style={{ color: theme.textMuted }}>{label.secondary}</Text>
              ) : null}
              <Text style={{ color: theme.textMuted }}>
                {partySize} {partySize === 1 ? 'personne' : 'personnes'}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  checkbox: {
    alignItems: 'center',
    borderWidth: 2,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  labelGroup: { flex: 1, gap: 3 },
  list: { gap: 10 },
  name: { fontSize: 16, fontWeight: '700' },
  row: { alignItems: 'center', borderWidth: 1, flexDirection: 'row', gap: 12, padding: 12 },
  selectAll: { fontSize: 16, fontWeight: '700' },
});
