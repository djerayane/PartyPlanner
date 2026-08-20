import { Check, CaretRight, Clock, User } from 'phosphor-react-native';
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
  const arrivalHint = registration.arrivalTime
    ? `Arrivée prévue à ${registration.arrivalTime}. `
    : '';

  return (
    <Pressable
      accessibilityHint={`Entrée n° ${registration.entryNumber}. ${partySize} ${
        partySize === 1 ? 'personne' : 'personnes'
      }. ${arrivalHint}${attendanceLabel}. Téléphone : ${phone}.`}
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
      <View style={[styles.avatar, { backgroundColor: attendance ? theme.successSoft : theme.surfaceMuted }]}>
        {attendance ? <Check color={theme.success} size={23} weight="bold" /> : <User color={theme.textMuted} size={23} weight="duotone" />}
      </View>
      <View style={styles.content}>
        <View style={styles.heading}>
          <Text selectable style={[styles.entry, { color: theme.textMuted }]}>Entrée n° {registration.entryNumber}</Text>
          <View
          accessibilityLabel={`État : ${attendanceLabel}`}
          style={styles.attendanceGroup}>
          <Text
            selectable
            style={[styles.attendance, { color: attendance ? theme.success : theme.textMuted }]}>
            {attendanceLabel}
          </Text>
        </View>
        </View>
        <Text selectable style={[styles.primary, { color: theme.text }]}>{label.primary}</Text>
        {label.secondary ? (
          <Text selectable style={[styles.secondary, { color: theme.textMuted }]}>{label.secondary}</Text>
        ) : null}
        {registration.arrivalTime ? (
          <View
            accessibilityLabel={`Arrivée prévue à ${registration.arrivalTime}`}
            style={[styles.arrival, { backgroundColor: theme.accentSoft }]}>
            <Clock color={theme.accent} size={17} weight="bold" />
            <Text style={[styles.arrivalTime, { color: theme.accent }]}>{registration.arrivalTime}</Text>
          </View>
        ) : null}
        <Text selectable style={[styles.partySize, { color: theme.text }]}>{partySize} {partySize === 1 ? 'personne' : 'personnes'}</Text>
        <Text style={[styles.openLabel, { color: theme.accent }]}>Voir l’inscription</Text>
      </View>
      <CaretRight color={theme.textMuted} size={20} weight="bold" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  attendance: { fontSize: 14, fontWeight: '700' },
  attendanceGroup: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  arrival: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: 10, flexDirection: 'row', gap: 5, paddingHorizontal: 9, paddingVertical: 5 },
  arrivalTime: { fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '900' },
  avatar: { alignItems: 'center', borderRadius: 16, height: 52, justifyContent: 'center', width: 52 },
  content: { flex: 1, gap: 4 },
  entry: { fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '600' },
  heading: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  openLabel: { fontSize: 14, fontWeight: '700', minHeight: 20 },
  partySize: { fontSize: 15 },
  primary: { fontSize: 19, fontWeight: '700' },
  row: { alignItems: 'center', borderWidth: 1, flexDirection: 'row', gap: 12, minHeight: 84, padding: 14 },
  secondary: { fontSize: 15 },
});
