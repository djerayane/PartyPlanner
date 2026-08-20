import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { CalendarBlank, CalendarPlus, UsersThree } from 'phosphor-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { EventDateTimeField } from '@/components/EventDateTimeField';
import { AppTextField } from '@/components/AppTextField';
import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type FieldErrors = Partial<Record<'name' | 'capacity', string>>;

export function defaultEventStart(nowIso: string): Date {
  const result = new Date(nowIso);
  result.setMinutes(0, 0, 0);
  result.setHours(result.getHours() + 1);
  return result;
}

export default function EventCreateScreen() {
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const mountedRef = useRef(true);
  const [name, setName] = useState('');
  const [minimumDate] = useState(() => new Date(services.now()));
  const [startsAt, setStartsAt] = useState(() => defaultEventStart(services.now()));
  const [capacity, setCapacity] = useState('');
  const [capacityLimited, setCapacityLimited] = useState(false);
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
    const trimmedCapacity = capacityLimited ? capacity.trim() : '';
    let parsedCapacity: number | null = null;
    if (!trimmedName) nextErrors.name = fr.eventForm.nameRequired;
    if (capacityLimited) {
      const numericCapacity = Number(trimmedCapacity);
      if (
        !trimmedCapacity ||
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
        startsAt: startsAt.toISOString(),
        location: null,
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

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Les essentiels</Text>
        <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Choisissez un nom simple à reconnaître.</Text>
        <AppTextField
          autoCapitalize="sentences"
          autoComplete="off"
          label={fr.eventForm.name}
          onChangeText={setName}
          placeholder="Party"
          value={name}
        />
        {errors.name ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.name}</Text> : null}
      </View>

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeading}>
          <View style={[styles.sectionIcon, { backgroundColor: theme.accentSoft }]}>
            <CalendarBlank color={theme.accent} size={23} weight="duotone" />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Date et heure</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Chaque valeur ouvre le sélecteur Android adapté.</Text>
          </View>
        </View>
        <EventDateTimeField
          minimumDate={minimumDate}
          onChange={setStartsAt}
          value={startsAt}
        />
      </View>

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeading}>
          <View style={[styles.sectionIcon, { backgroundColor: theme.accentSoft }]}>
            <UsersThree color={theme.accent} size={23} weight="duotone" />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Nombre de participants</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Choisissez si l’événement doit avoir une limite.</Text>
          </View>
        </View>
        <View accessibilityRole="radiogroup" style={styles.capacityModes}>
          <AppButton
            accessibilityLabel="Sans limite"
            label="Sans limite"
            onPress={() => {
              setCapacityLimited(false);
              setErrors((current) => ({ ...current, capacity: undefined }));
            }}
            selected={!capacityLimited}
            variant="filter"
          />
          <AppButton
            accessibilityLabel="Capacité limitée"
            label="Limitée"
            onPress={() => setCapacityLimited(true)}
            selected={capacityLimited}
            variant="filter"
          />
        </View>
        {capacityLimited ? (
          <View style={styles.capacityDetails}>
            <AppTextField
              keyboardType="number-pad"
              label="Capacité maximale"
              onChangeText={setCapacity}
              placeholder="50"
              value={capacity}
            />
            <View style={styles.presets}>
              {[20, 50, 100].map((preset) => (
                <AppButton
                  accessibilityLabel={`${preset} personnes`}
                  key={preset}
                  label={String(preset)}
                  onPress={() => setCapacity(String(preset))}
                  selected={capacity === String(preset)}
                  variant="filter"
                />
              ))}
            </View>
            {errors.capacity ? <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.capacity}</Text> : null}
          </View>
        ) : (
          <View style={[styles.unlimitedNote, { backgroundColor: theme.surfaceMuted }]}>
            <Text style={[styles.unlimitedText, { color: theme.textMuted }]}>Aucune limite ne sera appliquée lors des inscriptions.</Text>
          </View>
        )}
      </View>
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
  capacityDetails: { gap: 14 },
  capacityModes: { flexDirection: 'row', gap: 8 },
  form: { gap: 18 },
  icon: { alignItems: 'center', borderRadius: 18, height: 60, justifyContent: 'center', width: 60 },
  intro: { gap: 8, marginBottom: 6 },
  presets: { flexDirection: 'row', gap: 8 },
  section: { borderRadius: 22, borderWidth: 1, gap: 16, padding: 18 },
  sectionCopy: { flex: 1, gap: 3 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  sectionHint: { fontSize: 14, lineHeight: 20 },
  sectionIcon: { alignItems: 'center', borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  sectionTitle: { fontSize: 19, fontWeight: '800' },
  title: { fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
  unlimitedNote: { borderRadius: 14, padding: 14 },
  unlimitedText: { fontSize: 14, lineHeight: 20 },
});
