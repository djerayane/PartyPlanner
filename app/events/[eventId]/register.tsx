import type { Href } from 'expo-router';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { BlockedPhoneWarning } from '@/components/BlockedPhoneWarning';
import { CapacityWarning } from '@/components/CapacityWarning';
import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { Screen } from '@/components/Screen';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import { normalizePhone, type CountryCode } from '@/domain/phone';
import { evaluateRegistration } from '@/domain/registration';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type FieldErrors = Partial<Record<'phone' | 'additionalGuests', string>>;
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
  const [displayName, setDisplayName] = useState('');
  const [additionalGuests, setAdditionalGuests] = useState('0');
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

    const additionalValue = additionalGuests.trim();
    const parsedAdditionalGuests = Number(additionalValue);
    if (
      !/^\d+$/.test(additionalValue)
      || !Number.isSafeInteger(parsedAdditionalGuests)
    ) {
      nextErrors.additionalGuests = 'Saisissez un nombre entier positif ou nul.';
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
        { additionalGuests: parsedAdditionalGuests, blockOverride, capacityOverride },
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
        displayName: displayName.trim() || null,
        sharedContactName: params.sharedName?.trim() || null,
        additionalGuests: parsedAdditionalGuests,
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

  return (
    <Screen scroll style={styles.form}>
      <AppTextField
        autoFocus={params.focusPhone === '1'}
        autoComplete="tel"
        keyboardType="phone-pad"
        label="Téléphone"
        onChangeText={setPhone}
        value={phone}
      />
      {errors.phone ? (
        <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.phone}</Text>
      ) : null}
      <AppTextField
        autoCapitalize="words"
        label="Nom facultatif"
        onChangeText={setDisplayName}
        value={displayName}
      />
      {contactName ? (
        <Text selectable style={{ color: theme.textMuted }}>
          Nom du contact Android : {contactName}
        </Text>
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
      <AppTextField
        keyboardType="number-pad"
        label="Invités supplémentaires"
        onChangeText={setAdditionalGuests}
        value={additionalGuests}
      />
      {errors.additionalGuests ? (
        <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>{errors.additionalGuests}</Text>
      ) : null}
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
  form: { gap: 16 },
  inlineState: { gap: 10 },
  warning: { justifyContent: 'center' },
});
