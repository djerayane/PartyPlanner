import type { Href } from 'expo-router';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarBlank, Minus, Phone, Plus, UserCircle } from 'phosphor-react-native';

import { BlockedPhoneWarning } from '@/components/BlockedPhoneWarning';
import { CapacityWarning } from '@/components/CapacityWarning';
import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { ArrivalTimeField } from '@/components/ArrivalTimeField';
import { Screen } from '@/components/Screen';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import { normalizePhone, type CountryCode } from '@/domain/phone';
import { evaluateRegistration } from '@/domain/registration';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type FieldErrors = Partial<Record<'phone', string>>;
type Warning =
  | { kind: 'blocked'; explanation: string | null; overrides: Overrides }
  | { kind: 'capacity'; capacity: number; proposedPeople: number; overrides: Overrides };

interface Overrides {
  blockOverride: boolean;
  capacityOverride: boolean;
}

export default function RegisterGuestScreen() {
  const params = useLocalSearchParams<{
    eventId: string;
    focusPhone?: string;
    sharedPhone?: string;
    sharedName?: string;
  }>();
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const mountedRef = useRef(true);
  const contactRequestRef = useRef(0);
  const [phone, setPhone] = useState(params.sharedPhone ?? '');
  const [additionalGuests, setAdditionalGuests] = useState(0);
  const [arrivalTime, setArrivalTime] = useState<string | null>(null);
  const [eventName, setEventName] = useState<string | null>(null);
  const [eventStartsAt, setEventStartsAt] = useState<Date | null>(null);
  const [contactName, setContactName] = useState<string | null>(null);
  const [contactsDenied, setContactsDenied] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [warning, setWarning] = useState<Warning | null>(null);
  const [submitError, setSubmitError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const contactLookupEnabled = services.settings?.contactLookupEnabled ?? false;
  const directory = useMemo(
    () => createExpoContactDirectory(defaultCountry),
    [defaultCountry],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      contactRequestRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!services.repository) return;
    let active = true;
    void services.repository.getEvent(params.eventId).then((event) => {
      if (active) {
        setEventName(event?.name ?? null);
        setEventStartsAt(event ? new Date(event.startsAt) : null);
      }
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [params.eventId, services.repository]);

  const resolveContact = useCallback(async () => {
    const request = ++contactRequestRef.current;
    const isCurrent = () => mountedRef.current && request === contactRequestRef.current;
    if (!contactLookupEnabled) {
      if (isCurrent()) {
        setContactName(null);
        setContactsDenied(false);
      }
      return;
    }

    let permission = await directory.getPermission();
    if (!isCurrent()) return;
    if (permission === 'undetermined') {
      permission = await directory.requestAccess();
      if (!isCurrent()) return;
    }
    if (permission !== 'granted') {
      if (isCurrent()) {
        setContactName(null);
        setContactsDenied(true);
      }
      return;
    }

    const resolvedName = await directory.resolveByPhone(phone);
    if (isCurrent()) {
      setContactName(resolvedName);
      setContactsDenied(false);
    }
  }, [contactLookupEnabled, directory, phone]);

  useFocusEffect(useCallback(() => {
    directory.refresh();
    void resolveContact();
    return () => {
      contactRequestRef.current += 1;
    };
  }, [directory, resolveContact]));

  const attemptRegistration = async ({
    blockOverride,
    capacityOverride,
  }: Overrides) => {
    const nextErrors: FieldErrors = {};
    const normalizedPhone = normalizePhone(phone, defaultCountry);
    if (normalizedPhone.kind === 'invalid') {
      nextErrors.phone = 'Saisissez un numéro de téléphone valide.';
    }

    setErrors(nextErrors);
    setSubmitError(false);
    if (
      Object.keys(nextErrors).length > 0
      || normalizedPhone.kind === 'invalid'
      || !services.repository
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const repository = services.repository;
      const [event, registrations, blocks] = await Promise.all([
        repository.getEvent(params.eventId),
        repository.listRegistrations(params.eventId),
        repository.listBlocks(),
      ]);
      if (!event) throw new Error('event unavailable');

      const existing = registrations.find(
        (registration) => registration.phoneE164 === normalizedPhone.e164,
      );
      const blocked = blocks.find((entry) => entry.phoneE164 === normalizedPhone.e164);
      const currentPeople = registrations.reduce(
        (total, registration) => total + registration.additionalGuests + 1,
        0,
      );
      const decision = evaluateRegistration(
        { additionalGuests, blockOverride, capacityOverride },
        {
          currentPeople,
          capacity: event.capacity,
          existingRegistrationId: existing?.id,
          blockedPhone: blocked ? { explanation: blocked.explanation } : null,
        },
      );

      if (decision.kind === 'duplicate') {
        router.replace(`/registrations/${decision.registrationId}` as Href);
        return;
      }
      if (decision.kind === 'block-warning') {
        if (mountedRef.current) {
          setWarning({
            kind: 'blocked',
            explanation: decision.explanation,
            overrides: { blockOverride, capacityOverride },
          });
          setSubmitting(false);
        }
        return;
      }
      if (decision.kind === 'capacity-warning') {
        if (mountedRef.current) {
          setWarning({
            kind: 'capacity',
            capacity: decision.capacity,
            proposedPeople: decision.proposedPeople,
            overrides: { blockOverride, capacityOverride },
          });
          setSubmitting(false);
        }
        return;
      }
      if (decision.kind !== 'allowed') {
        throw new Error('invalid registration');
      }

      const timestamp = services.now();
      const registration = await repository.createRegistration({
        id: services.createId(),
        eventId: event.id,
        phoneE164: normalizedPhone.e164,
        displayName: null,
        sharedContactName: params.sharedName?.trim() || null,
        additionalGuests,
        arrivalTime,
        qrToken: services.createId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      refreshAppData();
      router.replace({
        pathname: '/registrations/[registrationId]',
        params: { autoShare: '1', registrationId: registration.id },
      } as Href);
    } catch (error) {
      if (
        error
        && typeof error === 'object'
        && 'code' in error
        && error.code === 'DUPLICATE_REGISTRATION'
        && 'registrationId' in error
      ) {
        router.replace(`/registrations/${String(error.registrationId)}` as Href);
        return;
      }
      if (mountedRef.current) {
        setSubmitting(false);
        setSubmitError(true);
      }
    }
  };

  if (services.status === 'loading') {
    return <Screen><Text style={{ color: theme.text }}>Chargement en cours</Text></Screen>;
  }

  if (warning?.kind === 'blocked') {
    return (
      <Screen style={styles.warning}>
        <BlockedPhoneWarning
          explanation={warning.explanation}
          onBack={() => setWarning(null)}
          onConfirm={() => void attemptRegistration({
            ...warning.overrides,
            blockOverride: true,
          })}
        />
      </Screen>
    );
  }

  if (warning?.kind === 'capacity') {
    return (
      <Screen style={styles.warning}>
        <CapacityWarning
          capacity={warning.capacity}
          onBack={() => setWarning(null)}
          onConfirm={() => void attemptRegistration({
            ...warning.overrides,
            capacityOverride: true,
          })}
          proposedPeople={warning.proposedPeople}
        />
      </Screen>
    );
  }

  const recognizedName = contactName ?? params.sharedName?.trim() ?? null;
  const partySize = additionalGuests + 1;

  return (
    <Screen scroll style={styles.form}>
      <View style={styles.intro}>
        <Text style={[styles.eyebrow, { color: theme.accent }]}>NOUVELLE INVITATION</Text>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Ajouter un invité</Text>
        {eventName ? (
          <View style={[styles.eventContext, { backgroundColor: theme.accentSoft }]}>
            <CalendarBlank color={theme.accent} size={20} weight="duotone" />
            <Text style={[styles.eventName, { color: theme.text }]}>{eventName}</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeading}>
          <View style={[styles.sectionIcon, { backgroundColor: theme.surfaceMuted }]}>
            <Phone color={theme.accent} size={22} weight="duotone" />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Coordonnées</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Le numéro servira pour l’invitation et l’arrivée.</Text>
          </View>
        </View>
        <AppTextField
          autoFocus={params.focusPhone === '1'}
          autoComplete="tel"
          keyboardType="phone-pad"
          label="Téléphone"
          onChangeText={setPhone}
          placeholder="06 12 34 56 78"
          textContentType="telephoneNumber"
          value={phone}
        />
      {errors.phone ? (
        <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.phone}</Text>
      ) : null}
      {recognizedName ? (
        <View
          accessibilityLabel={`Contact reconnu : ${recognizedName}`}
          style={[styles.contactCard, { backgroundColor: theme.accentSoft }]}>
          <View style={[styles.contactAvatar, { backgroundColor: theme.accent }]}>
            <UserCircle color={theme.onAccent} size={28} weight="fill" />
          </View>
          <View style={styles.contactCopy}>
            <Text style={[styles.contactLabel, { color: theme.accent }]}>Contact reconnu</Text>
            <Text style={[styles.contactName, { color: theme.text }]}>{recognizedName}</Text>
          </View>
        </View>
      ) : null}
      {contactsDenied ? (
        <View style={styles.inlineState}>
          <Text accessibilityRole="alert" selectable style={{ color: theme.textMuted }}>
            {fr.contacts.denied}
          </Text>
          <AppButton
            label={fr.contacts.openAndroidSettings}
            onPress={() => void Linking.openSettings().catch(() => undefined)}
          />
        </View>
      ) : null}
      </View>

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.partyHeader}>
          <View style={styles.sectionCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Taille du groupe</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Combien de personnes entreront avec cette invitation ?</Text>
          </View>
          <Text style={[styles.partyTotal, { color: theme.accent }]}>
            {partySize} {partySize === 1 ? 'personne au total' : 'personnes au total'}
          </Text>
        </View>
        <View style={[styles.stepper, { backgroundColor: theme.surfaceMuted }]}>
          <Pressable
            accessibilityLabel="Retirer une personne du groupe"
            accessibilityRole="button"
            accessibilityState={{ disabled: additionalGuests === 0 }}
            disabled={additionalGuests === 0}
            hitSlop={8}
            onPress={() => setAdditionalGuests((current) => Math.max(0, current - 1))}
            style={({ pressed }) => [styles.stepperButton, {
              backgroundColor: theme.surface,
              opacity: additionalGuests === 0 ? 0.35 : pressed ? 0.7 : 1,
            }]}>
            <Minus color={theme.text} size={24} weight="bold" />
          </Pressable>
          <View accessibilityLabel={`${partySize} personnes dans le groupe`} style={styles.stepperValue}>
            <Text style={[styles.stepperNumber, { color: theme.text }]}>{partySize}</Text>
            <Text style={[styles.stepperCaption, { color: theme.textMuted }]}>au total</Text>
          </View>
          <Pressable
            accessibilityLabel="Ajouter une personne au groupe"
            accessibilityRole="button"
            accessibilityState={{ disabled: additionalGuests >= 99 }}
            disabled={additionalGuests >= 99}
            hitSlop={8}
            onPress={() => setAdditionalGuests((current) => Math.min(99, current + 1))}
            style={({ pressed }) => [styles.stepperButton, {
              backgroundColor: theme.accent,
              opacity: additionalGuests >= 99 ? 0.35 : pressed ? 0.8 : 1,
            }]}>
            <Plus color={theme.onAccent} size={24} weight="bold" />
          </Pressable>
        </View>
      </View>

      <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionCopy}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Arrivée prévue</Text>
          <Text style={[styles.sectionHint, { color: theme.textMuted }]}>Facultatif. Cette heure sera visible directement dans la liste des invités.</Text>
        </View>
        <ArrivalTimeField
          defaultTime={eventStartsAt ?? new Date()}
          onChange={setArrivalTime}
          value={arrivalTime}
        />
      </View>
      {submitError ? (
        <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
          Impossible d’ajouter cet invité. Réessayez.
        </Text>
      ) : null}
      <AppButton
        disabled={submitting || services.status !== 'ready'}
        label={submitError ? 'Réessayer l’ajout' : 'Ajouter l’invité'}
        onPress={() => void attemptRegistration({
          blockOverride: false,
          capacityOverride: false,
        })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  contactAvatar: { alignItems: 'center', borderRadius: 18, height: 48, justifyContent: 'center', width: 48 },
  contactCard: { alignItems: 'center', borderRadius: 18, flexDirection: 'row', gap: 13, padding: 14 },
  contactCopy: { flex: 1, gap: 2 },
  contactLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  contactName: { fontSize: 19, fontWeight: '800' },
  eventContext: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: 12, flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  eventName: { fontSize: 15, fontWeight: '700' },
  eyebrow: { fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  form: { gap: 18 },
  intro: { gap: 9 },
  inlineState: { gap: 10 },
  partyHeader: { gap: 10 },
  partyTotal: { fontSize: 16, fontWeight: '800' },
  section: { borderRadius: 22, borderWidth: 1, gap: 18, padding: 18 },
  sectionCopy: { flex: 1, gap: 3 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  sectionHint: { fontSize: 14, lineHeight: 20 },
  sectionIcon: { alignItems: 'center', borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  sectionTitle: { fontSize: 19, fontWeight: '800' },
  stepper: { alignItems: 'center', borderRadius: 20, flexDirection: 'row', justifyContent: 'space-between', padding: 8 },
  stepperButton: { alignItems: 'center', borderRadius: 16, height: 56, justifyContent: 'center', width: 64 },
  stepperCaption: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  stepperNumber: { fontSize: 30, fontVariant: ['tabular-nums'], fontWeight: '900', lineHeight: 34 },
  stepperValue: { alignItems: 'center', minWidth: 92 },
  title: { fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
  warning: { justifyContent: 'center' },
});
