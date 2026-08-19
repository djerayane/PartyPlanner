import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus } from 'phosphor-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type FieldErrors = Partial<Record<'name' | 'startsAt' | 'capacity', string>>;

function parseLocalDateTime(value: string): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(value);
  if (match) {
    const [, day, month, year, hour, minute] = match.map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (
      date.getFullYear() === year
      && date.getMonth() === month - 1
      && date.getDate() === day
      && date.getHours() === hour
      && date.getMinutes() === minute
    ) return date;
    return null;
  }
  // Keep accepting ISO values imported from older drafts, without asking users to type them.
  const legacy = new Date(value);
  return Number.isNaN(legacy.getTime()) ? null : legacy;
}

export default function EventCreateScreen() {
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const mountedRef = useRef(true);
  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const submit = async () => {
    const nextErrors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedDate = startsAt.trim();
    const trimmedCapacity = capacity.trim();
    const parsedDate = trimmedDate ? parseLocalDateTime(trimmedDate) : null;
    let parsedCapacity: number | null = null;
    if (!trimmedName) nextErrors.name = fr.eventForm.nameRequired;
    if (!trimmedDate) nextErrors.startsAt = fr.eventForm.dateRequired;
    else if (!parsedDate) {
      nextErrors.startsAt = fr.eventForm.dateInvalid;
    }
    if (trimmedCapacity) {
      const numericCapacity = Number(trimmedCapacity);
      if (
        !/^\d+$/.test(trimmedCapacity) ||
        !Number.isSafeInteger(numericCapacity) ||
        numericCapacity <= 0
      ) {
        nextErrors.capacity = fr.eventForm.capacityInvalid;
      } else {
        parsedCapacity = numericCapacity;
      }
    }
    setErrors(nextErrors);
    setSubmitError(false);
    if (Object.keys(nextErrors).length > 0 || !services.repository) return;

    setSubmitting(true);
    const timestamp = services.now();
    try {
      const event = await services.repository.createEvent({
        id: services.createId(),
        name: trimmedName,
        startsAt: parsedDate!.toISOString(),
        location: location.trim() || null,
        capacity: parsedCapacity,
        status: 'upcoming',
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      refreshAppData();
      if (mountedRef.current) router.replace(`/events/${event.id}` as Href);
    } catch {
      if (mountedRef.current) {
        setSubmitting(false);
        setSubmitError(true);
      }
    }
  };

  if (services.status === 'loading') {
    return <Screen><Text style={{ color: theme.text }}>{fr.common.loading}</Text></Screen>;
  }

  return (
    <Screen scroll style={styles.form}>
      <View style={styles.intro}>
        <View style={[styles.icon, { backgroundColor: theme.accentSoft }]}><CalendarPlus color={theme.accent} size={32} weight="duotone" /></View>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Votre événement</Text>
        <Text style={[styles.body, { color: theme.textMuted }]}>Donnez-nous l’essentiel. Vous pourrez ajouter les invités juste après.</Text>
      </View>
      <AppTextField
        autoCapitalize="sentences"
        label={fr.eventForm.name}
        onChangeText={setName}
        value={name}
      />
      {errors.name ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.name}</Text> : null}
      <AppTextField
        autoCapitalize="none"
        label={fr.eventForm.dateTime}
        onChangeText={setStartsAt}
        placeholder={fr.eventForm.dateTimePlaceholder}
        value={startsAt}
      />
      {errors.startsAt ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.startsAt}</Text> : null}
      <AppTextField
        label={fr.eventForm.location}
        onChangeText={setLocation}
        value={location}
      />
      <AppTextField
        keyboardType="number-pad"
        label={fr.eventForm.capacity}
        onChangeText={setCapacity}
        value={capacity}
      />
      {errors.capacity ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.capacity}</Text> : null}
      {submitError ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{fr.eventForm.createError}</Text> : null}
      <AppButton
        disabled={submitting || services.status !== 'ready'}
        label={submitError ? fr.eventForm.retryCreate : fr.eventForm.create}
        onPress={() => void submit()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 23 },
  form: { gap: 18 },
  icon: { alignItems: 'center', borderRadius: 18, height: 60, justifyContent: 'center', width: 60 },
  intro: { gap: 8, marginBottom: 6 },
  title: { fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
});
