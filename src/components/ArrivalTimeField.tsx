import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Clock, X } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

interface ArrivalTimeFieldProps {
  defaultTime: Date;
  onChange(value: string | null): void;
  value: string | null;
}

function pickerValue(value: string | null, fallback: Date): Date {
  if (!value) return fallback;
  const [hours, minutes] = value.split(':').map(Number);
  const result = new Date(fallback);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function formatTime(value: Date): string {
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}

export function ArrivalTimeField({ defaultTime, onChange, value }: ArrivalTimeFieldProps) {
  const theme = useAppTheme();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityLabel={value ? 'Modifier l’heure d’arrivée' : 'Définir une heure d’arrivée'}
        accessibilityRole="button"
        accessibilityValue={{ text: value ?? 'Non définie' }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.control, {
          backgroundColor: value ? theme.accentSoft : theme.surfaceMuted,
          borderColor: value ? theme.accent : theme.border,
          borderRadius: theme.radii.control,
          opacity: pressed ? 0.82 : 1,
        }]}>
        <View style={[styles.icon, { backgroundColor: value ? theme.accent : theme.surface }]}>
          <Clock color={value ? theme.onAccent : theme.accent} size={23} weight="duotone" />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Heure d’arrivée</Text>
          <Text style={[styles.value, { color: value ? theme.accent : theme.text }]}>{value ?? 'Non définie'}</Text>
        </View>
      </Pressable>
      {value ? (
        <Pressable
          accessibilityLabel="Retirer l’heure d’arrivée"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => onChange(null)}
          style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.6 : 1 }]}>
          <X color={theme.textMuted} size={18} weight="bold" />
          <Text style={[styles.removeText, { color: theme.textMuted }]}>Retirer l’heure</Text>
        </Pressable>
      ) : null}
      {open ? (
        <DateTimePicker
          accentColor={theme.accent}
          is24Hour
          mode="time"
          negativeButton={{ label: fr.common.cancel }}
          onDismiss={() => setOpen(false)}
          onValueChange={(_event: unknown, selected: Date) => {
            setOpen(false);
            onChange(formatTime(selected));
          }}
          positiveButton={{ label: fr.common.confirm }}
          value={pickerValue(value, defaultTime)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  control: { alignItems: 'center', borderWidth: 1.5, flexDirection: 'row', gap: 12, minHeight: 78, padding: 12 },
  copy: { flex: 1, gap: 3 },
  icon: { alignItems: 'center', borderRadius: 14, height: 46, justifyContent: 'center', width: 46 },
  label: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  remove: { alignItems: 'center', alignSelf: 'flex-end', flexDirection: 'row', gap: 5, paddingVertical: 2 },
  removeText: { fontSize: 13, fontWeight: '700' },
  value: { fontSize: 22, fontVariant: ['tabular-nums'], fontWeight: '900' },
});
