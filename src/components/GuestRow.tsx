import { Pressable, StyleSheet, Text, View } from 'react-native';

import { resolveGuestLabel } from '@/contacts/contactDirectory';
import type { AttendanceRecord, RegistrationRecord } from '@/domain/types';
import { useAppTheme } from '@/theme/tokens';

interface GuestRowProps {
  attendance: AttendanceRecord | null;
  contactName: string | null;
  onPress(): void;
  registration: RegistrationRecord;
}

export function GuestRow({
  attendance,
  contactName,
  onPress,
  registration,
}: GuestRowProps) {
  const theme = useAppTheme();
  const label = resolveGuestLabel(registration, contactName);
  const partySize = registration.additionalGuests + 1;
  const attendanceLabel = attendance ? 'Arrivé' : 'Absent';
  const phone = label.secondary ?? label.primary;

  return (
    <Pressable
      accessibilityHint={`Entrée n° ${registration.entryNumber}. ${partySize} ${
        partySize === 1 ? 'personne' : 'personnes'
      }. ${attendanceLabel}. Téléphone : ${phone}.`}
      accessibilityLabel={`Voir l’inscription de ${label.primary}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderRadius: theme.radii.panel,
          opacity: pressed ? 0.82 : 1,
        },
      ]}>
      <View style={styles.heading}>
        <Text selectable style={[styles.entry, { color: theme.textMuted }]}>
          Entrée n° {registration.entryNumber}
        </Text>
        <View
          accessibilityLabel={`État : ${attendanceLabel}`}
          style={styles.attendanceGroup}>
          <Text style={[styles.attendance, { color: attendance ? theme.success : theme.textMuted }]}>
            {attendance ? '✓' : '○'}
          </Text>
          <Text
            selectable
            style={[styles.attendance, { color: attendance ? theme.success : theme.textMuted }]}>
            {attendanceLabel}
          </Text>
        </View>
      </View>
      <Text selectable style={[styles.primary, { color: theme.text }]}>
        {label.primary}
      </Text>
      {label.secondary ? (
        <Text selectable style={[styles.secondary, { color: theme.textMuted }]}>
          {label.secondary}
        </Text>
      ) : null}
      <Text selectable style={[styles.partySize, { color: theme.text }]}>
        {partySize} {partySize === 1 ? 'personne' : 'personnes'}
      </Text>
      <Text style={[styles.openLabel, { color: theme.accent }]}>Voir l’inscription</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  attendance: { fontSize: 14, fontWeight: '700' },
  attendanceGroup: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  entry: { fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600' },
  heading: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  openLabel: { fontSize: 14, fontWeight: '700', minHeight: 20 },
  partySize: { fontSize: 15 },
  primary: { fontSize: 19, fontWeight: '700' },
  row: { borderWidth: 1, gap: 6, minHeight: 48, padding: 16 },
  secondary: { fontSize: 15 },
});
