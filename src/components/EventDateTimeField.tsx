import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { CalendarBlank } from 'phosphor-react-native';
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

const formatter = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
});

export function EventDateTimeField({
  value,
  onChange,
  minimumDate,
  error,
}: EventDateTimeFieldProps) {
  const theme = useAppTheme();
  const [stage, setStage] = useState<PickerStage>(null);
  const [draft, setDraft] = useState(value);

  const chooseDate = (_event: unknown, selected: Date) => {
    const next = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate(),
      value.getHours(),
      value.getMinutes(),
    );
    setDraft(next);
    setStage('time');
  };

  const chooseTime = (_event: unknown, selected: Date) => {
    const next = new Date(
      draft.getFullYear(),
      draft.getMonth(),
      draft.getDate(),
      selected.getHours(),
      selected.getMinutes(),
    );
    setStage(null);
    onChange(next);
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.text }]}>{fr.eventForm.dateTime}</Text>
      <Pressable
        accessibilityLabel={fr.eventForm.chooseDateTime}
        accessibilityRole="button"
        accessibilityValue={{ text: formatter.format(value) }}
        onPress={() => {
          setDraft(value);
          setStage('date');
        }}
        style={({ pressed }) => [styles.control, {
          backgroundColor: theme.surface,
          borderColor: error ? theme.danger : theme.border,
          borderRadius: theme.radii.control,
          minHeight: theme.controlHeight,
          opacity: pressed ? 0.82 : 1,
        }]}>
        <CalendarBlank color={theme.accent} size={24} weight="duotone" />
        <Text style={[styles.value, { color: theme.text }]}>{formatter.format(value)}</Text>
      </Pressable>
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
          positiveButton={{ label: fr.common.continue }}
          value={draft}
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
          value={draft}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  control: {
    alignItems: 'center',
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  label: { fontSize: 15, fontWeight: '700' },
  value: { flex: 1, fontSize: 17, fontWeight: '700' },
});
