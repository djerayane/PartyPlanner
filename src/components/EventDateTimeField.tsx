import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { CalendarBlank, Clock } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

interface EventDateTimeFieldProps {
  value: Date;
  onChange(value: Date): void;
  minimumDate?: Date;
  error?: string;
}

type PickerStage = 'date' | 'time' | null;

const dateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });
const timeFormatter = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });

export function EventDateTimeField({
  value,
  onChange,
  minimumDate,
  error,
}: EventDateTimeFieldProps) {
  const theme = useAppTheme();
  const [stage, setStage] = useState<PickerStage>(null);

  const chooseDate = (_event: unknown, selected: Date) => {
    const next = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate(),
      value.getHours(),
      value.getMinutes(),
    );
    setStage(null);
    onChange(next);
  };

  const chooseTime = (_event: unknown, selected: Date) => {
    const next = new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      selected.getHours(),
      selected.getMinutes(),
    );
    setStage(null);
    onChange(next);
  };

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <Pressable
          accessibilityLabel="Choisir la date"
          accessibilityRole="button"
          accessibilityValue={{ text: dateFormatter.format(value) }}
          onPress={() => setStage('date')}
          style={({ pressed }) => [styles.control, {
            backgroundColor: theme.surfaceMuted,
            borderColor: error ? theme.danger : theme.border,
            borderRadius: theme.radii.control,
            opacity: pressed ? 0.82 : 1,
          }]}>
          <CalendarBlank color={theme.accent} size={23} weight="duotone" />
          <View style={styles.copy}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Date</Text>
            <Text numberOfLines={2} style={[styles.value, { color: theme.text }]}>{dateFormatter.format(value)}</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityLabel="Choisir l’heure"
          accessibilityRole="button"
          accessibilityValue={{ text: timeFormatter.format(value) }}
          onPress={() => setStage('time')}
          style={({ pressed }) => [styles.control, styles.timeControl, {
            backgroundColor: theme.surfaceMuted,
            borderColor: error ? theme.danger : theme.border,
            borderRadius: theme.radii.control,
            opacity: pressed ? 0.82 : 1,
          }]}>
          <Clock color={theme.accent} size={23} weight="duotone" />
          <View style={styles.copy}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Heure</Text>
            <Text style={[styles.value, { color: theme.text }]}>{timeFormatter.format(value)}</Text>
          </View>
        </Pressable>
      </View>
      {error ? (
        <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
          {error}
        </Text>
      ) : null}
      {stage === 'date' ? (
        <DateTimePicker
          accentColor={theme.accent}
          minimumDate={minimumDate}
          mode="date"
          negativeButton={{ label: fr.common.cancel }}
          onDismiss={() => setStage(null)}
          onValueChange={chooseDate}
          positiveButton={{ label: fr.common.confirm }}
          value={value}
        />
      ) : null}
      {stage === 'time' ? (
        <DateTimePicker
          accentColor={theme.accent}
          is24Hour
          mode="time"
          negativeButton={{ label: fr.common.cancel }}
          onDismiss={() => setStage(null)}
          onValueChange={chooseTime}
          positiveButton={{ label: fr.common.confirm }}
          value={value}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  controls: { flexDirection: 'row', gap: 10 },
  control: {
    alignItems: 'center',
    borderWidth: 1.5,
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 82,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  copy: { flex: 1, gap: 3 },
  label: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  timeControl: { flex: 0.72 },
  value: { fontSize: 16, fontWeight: '800' },
});
