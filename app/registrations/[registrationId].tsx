import type { Href } from 'expo-router';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { BlockedPhoneWarning } from '@/components/BlockedPhoneWarning';
import { CapacityWarning } from '@/components/CapacityWarning';
import { CheckInResult } from '@/components/CheckInResult';
import { InvitationCard } from '@/components/InvitationCard';
import { LoadingSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import type { PartyPlannerRepository } from '@/db/repositories';
import {
  checkInByNumber,
  undoCheckIn,
  type CheckInResult as DomainCheckInResult,
} from '@/domain/checkIn';
import { normalizePhone, type CountryCode } from '@/domain/phone';
import { evaluateRegistration } from '@/domain/registration';
import type {
  AttendanceRecord,
  EventRecord,
  RegistrationRecord,
} from '@/domain/types';
import {
  buildInvitationMessage,
  renderInvitationImage,
} from '@/sharing/invitation';
import { shareInvitation, shareInvitationText } from '@/sharing/outgoingShare';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

interface InvitationData {
  attendance: AttendanceRecord | null;
  event: EventRecord;
  registration: RegistrationRecord;
}

type FieldErrors = Partial<Record<'additionalGuests' | 'phone', string>>;

interface Overrides {
  blockOverride: boolean;
  capacityOverride: boolean;
}

type Warning =
  | { kind: 'blocked'; explanation: string | null; overrides: Overrides }
  | { kind: 'capacity'; capacity: number; proposedPeople: number; overrides: Overrides };

async function loadInvitationData(
  repository: PartyPlannerRepository,
  registrationId: string,
): Promise<InvitationData | null> {
  const events = await repository.listEvents();
  const registrationsByEvent = await Promise.all(
    events.map(async (event) => ({
      event,
      registrations: await repository.listRegistrations(event.id),
    })),
  );
  for (const candidate of registrationsByEvent) {
    const registration = candidate.registrations.find(
      (entry) => entry.id === registrationId,
    );
    if (registration) {
      return {
        attendance: await repository.getAttendance(registration.id),
        event: candidate.event,
        registration,
      };
    }
  }
  return null;
}

export default function RegistrationDetailsScreen() {
  const params = useLocalSearchParams<{
    registrationId: string;
    autoShare?: string;
  }>();
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const cardRef = useRef<View>(null);
  const shareTemplateRef = useRef<string | undefined>(undefined);
  const autoShareClaimedRegistrationIdRef = useRef<string | null>(null);
  const detailRequestRef = useRef(0);
  const phoneContactRequestRef = useRef(0);
  const [data, setData] = useState<InvitationData | null>(null);
  const [contactName, setContactName] = useState<string | null>(null);
  const [shareData, setShareData] = useState<InvitationData | null>(null);
  const [loadingError, setLoadingError] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [shareStatus, setShareStatus] = useState<'shared' | 'cancelled' | null>(null);
  const [sharing, setSharing] = useState(false);
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [additionalGuests, setAdditionalGuests] = useState('0');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [warning, setWarning] = useState<Warning | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saveStatus, setSaveStatus] = useState(false);
  const [attendanceResult, setAttendanceResult] = useState<DomainCheckInResult | null>(null);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [actionError, setActionError] = useState<'check-in' | 'undo' | 'delete' | null>(null);
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const contactsEnabled = services.settings?.contactLookupEnabled ?? false;
  const invitationMessageTemplate = services.settings?.invitationMessageTemplate;
  const directory = useMemo(
    () => createExpoContactDirectory(defaultCountry),
    [defaultCountry],
  );

  const readCurrent = useCallback(async () => {
    if (!services.repository) return null;
    const current = await loadInvitationData(
      services.repository,
      params.registrationId,
    );
    if (!current) throw new Error('Registration unavailable');
    return current;
  }, [params.registrationId, services.repository]);

  const refreshDetails = useCallback(async () => {
    const request = ++detailRequestRef.current;
    phoneContactRequestRef.current += 1;
    directory.refresh();
    try {
      const current = await readCurrent();
      if (!current) return;
      const nextContactName = contactsEnabled
        ? await directory.resolveByPhone(current.registration.phoneE164)
        : null;
      if (request !== detailRequestRef.current) return;
      setData(current);
      setContactName(nextContactName);
      setPhone(current.registration.phoneE164);
      setDisplayName(current.registration.displayName ?? '');
      setAdditionalGuests(String(current.registration.additionalGuests));
      setLoadingError(false);
    } catch {
      if (request === detailRequestRef.current) setLoadingError(true);
    }
  }, [contactsEnabled, directory, readCurrent]);

  useFocusEffect(useCallback(() => {
    void refreshDetails();
    return () => {
      detailRequestRef.current += 1;
      phoneContactRequestRef.current += 1;
    };
  }, [refreshDetails]));

  const resolveEditedPhoneContact = (value: string) => {
    const request = ++phoneContactRequestRef.current;
    setContactName(null);
    if (!contactsEnabled) return;
    const normalized = normalizePhone(value, defaultCountry);
    if (normalized.kind === 'invalid') return;
    void directory.resolveByPhone(normalized.e164).then((name) => {
      if (request === phoneContactRequestRef.current) setContactName(name);
    });
  };

  const changePhone = (value: string) => {
    setPhone(value);
    detailRequestRef.current += 1;
    resolveEditedPhoneContact(value);
  };

  const queueShare = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    setShareError(false);
    setShareStatus(null);
    try {
      const current = await readCurrent();
      if (!current) throw new Error('Registration unavailable');
      setData(current);
      setLoadingError(false);
      shareTemplateRef.current = invitationMessageTemplate;
      setShareData(current);
    } catch {
      setSharing(false);
      setShareError(true);
    }
  }, [invitationMessageTemplate, readCurrent, sharing]);

  const retryLoad = useCallback(async () => {
    setLoadingError(false);
    await refreshDetails();
  }, [refreshDetails]);

  useEffect(() => {
    if (
      !data
      || sharing
      || params.autoShare !== '1'
      || autoShareClaimedRegistrationIdRef.current === params.registrationId
    ) {
      return;
    }
    autoShareClaimedRegistrationIdRef.current = params.registrationId;
    router.setParams({ autoShare: undefined });
    void queueShare();
  }, [data, params.autoShare, params.registrationId, queueShare, router, sharing]);

  useEffect(() => {
    if (!shareData) return;
    let active = true;
    const openShare = async () => {
      try {
        const message = buildInvitationMessage(
          shareData.event,
          shareData.registration,
          shareTemplateRef.current,
        );
        let imageUri: string | null = null;
        try {
          imageUri = await renderInvitationImage(cardRef);
        } catch {
          imageUri = null;
        }
        const result = imageUri
          ? await shareInvitation({ imageUri, message })
          : await shareInvitationText(message);
        if (active) setShareStatus(result);
      } catch {
        if (active) setShareError(true);
      } finally {
        if (active) {
          setShareData(null);
          setSharing(false);
        }
      }
    };
    void openShare();
    return () => {
      active = false;
    };
  }, [shareData]);

  const attemptUpdate = async ({ blockOverride, capacityOverride }: Overrides) => {
    if (!data || !services.repository) return;
    const nextErrors: FieldErrors = {};
    const normalizedPhone = normalizePhone(phone, defaultCountry);
    if (normalizedPhone.kind === 'invalid') {
      nextErrors.phone = 'Saisissez un numéro de téléphone valide.';
    }
    const additionalValue = additionalGuests.trim();
    const parsedAdditionalGuests = Number(additionalValue);
    if (!/^\d+$/.test(additionalValue) || !Number.isSafeInteger(parsedAdditionalGuests)) {
      nextErrors.additionalGuests = 'Saisissez un nombre entier positif ou nul.';
    }
    setErrors(nextErrors);
    setSaveError(false);
    setSaveStatus(false);
    if (Object.keys(nextErrors).length > 0 || normalizedPhone.kind === 'invalid') return;

    detailRequestRef.current += 1;
    phoneContactRequestRef.current += 1;
    setSaving(true);
    try {
      const repository = services.repository;
      const [event, registrations, blocks] = await Promise.all([
        repository.getEvent(data.event.id),
        repository.listRegistrations(data.event.id),
        repository.listBlocks(),
      ]);
      if (!event) throw new Error('Event unavailable');
      const otherRegistrations = registrations.filter(
        (registration) => registration.id !== data.registration.id,
      );
      const duplicate = otherRegistrations.find(
        (registration) => registration.phoneE164 === normalizedPhone.e164,
      );
      const blocked = blocks.find((entry) => entry.phoneE164 === normalizedPhone.e164);
      const currentPeople = otherRegistrations.reduce(
        (total, registration) => total + registration.additionalGuests + 1,
        0,
      );
      const decision = evaluateRegistration(
        { additionalGuests: parsedAdditionalGuests, blockOverride, capacityOverride },
        {
          blockedPhone: blocked ? { explanation: blocked.explanation } : null,
          capacity: event.capacity,
          currentPeople,
          existingRegistrationId: duplicate?.id,
        },
      );

      if (decision.kind === 'duplicate') {
        setErrors({ phone: 'Ce numéro est déjà inscrit à cet événement.' });
        setSaving(false);
        return;
      }
      if (decision.kind === 'block-warning') {
        setWarning({
          explanation: decision.explanation,
          kind: 'blocked',
          overrides: { blockOverride, capacityOverride },
        });
        setSaving(false);
        return;
      }
      if (decision.kind === 'capacity-warning') {
        setWarning({
          capacity: decision.capacity,
          kind: 'capacity',
          overrides: { blockOverride, capacityOverride },
          proposedPeople: decision.proposedPeople,
        });
        setSaving(false);
        return;
      }
      if (decision.kind !== 'allowed') throw new Error('Invalid update');

      const phoneChanged = normalizedPhone.e164 !== data.registration.phoneE164;
      const updated = await repository.updateRegistration({
        additionalGuests: parsedAdditionalGuests,
        arrivalTime: data.registration.arrivalTime,
        displayName: displayName.trim() || null,
        id: data.registration.id,
        phoneE164: normalizedPhone.e164,
        qrToken: data.registration.qrToken,
        sharedContactName: phoneChanged ? null : data.registration.sharedContactName,
        updatedAt: services.now(),
      });
      detailRequestRef.current += 1;
      setData({ ...data, event, registration: updated });
      if (phoneChanged) resolveEditedPhoneContact(updated.phoneE164);
      setWarning(null);
      setSaving(false);
      setSaveStatus(true);
      refreshAppData();
    } catch (error) {
      if (
        error
        && typeof error === 'object'
        && 'code' in error
        && error.code === 'DUPLICATE_REGISTRATION'
      ) {
        setErrors({ phone: 'Ce numéro est déjà inscrit à cet événement.' });
      } else {
        setSaveError(true);
      }
      setSaving(false);
    }
  };

  const checkIn = async (blockOverride = false) => {
    if (!data || !services.repository || attendanceBusy) return;
    detailRequestRef.current += 1;
    setAttendanceBusy(true);
    setActionError(null);
    try {
      const nextResult = await checkInByNumber(
        data.event.id,
        data.registration.entryNumber,
        { now: services.now, repository: services.repository },
        { blockOverride },
      );
      setAttendanceResult(nextResult);
      if (nextResult.kind === 'checked-in') {
        setData({ ...data, attendance: nextResult.attendance });
        refreshAppData();
      }
    } catch {
      setActionError('check-in');
    } finally {
      setAttendanceBusy(false);
    }
  };

  const runUndo = async () => {
    if (!data || !services.repository || attendanceBusy) return;
    detailRequestRef.current += 1;
    setAttendanceBusy(true);
    setActionError(null);
    try {
      const nextResult = await undoCheckIn(data.registration.id, {
        now: services.now,
        repository: services.repository,
      });
      setAttendanceResult(nextResult);
      setData((current) => current ? { ...current, attendance: null } : current);
      refreshAppData();
    } catch {
      setActionError('undo');
    } finally {
      setAttendanceBusy(false);
    }
  };

  const runDelete = async () => {
    if (!data || !services.repository) return;
    setActionError(null);
    try {
      detailRequestRef.current += 1;
      await services.repository.deleteRegistration(data.registration.id);
      refreshAppData();
      router.replace(`/events/${data.event.id}` as Href);
    } catch {
      setActionError('delete');
    }
  };

  const confirmUndo = () => {
    if (!data || !services.repository) return;
    Alert.alert(
      'Annuler l’arrivée ?',
      'Cette inscription redeviendra absente de la liste des arrivées.',
      [
        { text: 'Garder l’arrivée', style: 'cancel' },
        {
          text: 'Annuler l’arrivée',
          style: 'destructive',
          onPress: () => void runUndo(),
        },
      ],
    );
  };

  const confirmDelete = () => {
    if (!data || !services.repository) return;
    Alert.alert(
      'Supprimer l’inscription ?',
      'Cette inscription et son arrivée éventuelle seront supprimées.',
      [
        { text: 'Garder', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => void runDelete(),
        },
      ],
    );
  };

  if (services.status === 'loading' || (!data && !loadingError)) {
    return <LoadingSkeleton label={fr.common.loadingRegistration} variant="detail" />;
  }

  if (loadingError || !data) {
    return (
      <Screen style={styles.centered}>
        <Text accessibilityRole="alert" selectable style={[styles.error, { color: theme.danger }]}>
          Impossible de charger cette inscription.
        </Text>
        <AppButton label="Réessayer" onPress={() => void retryLoad()} />
      </Screen>
    );
  }

  if (warning?.kind === 'blocked') {
    return (
      <Screen style={styles.centered}>
        <BlockedPhoneWarning
          confirmLabel="Enregistrer quand même"
          explanation={warning.explanation}
          onBack={() => setWarning(null)}
          onConfirm={() => void attemptUpdate({
            ...warning.overrides,
            blockOverride: true,
          })}
        />
      </Screen>
    );
  }

  if (warning?.kind === 'capacity') {
    return (
      <Screen style={styles.centered}>
        <CapacityWarning
          capacity={warning.capacity}
          confirmLabel="Enregistrer quand même"
          onBack={() => setWarning(null)}
          onConfirm={() => void attemptUpdate({
            ...warning.overrides,
            capacityOverride: true,
          })}
          proposedPeople={warning.proposedPeople}
        />
      </Screen>
    );
  }

  const visibleData = shareData ?? data;
  return (
    <Screen scroll style={styles.content}>
      <View style={styles.cardContainer}>
        <InvitationCard
          event={visibleData.event}
          ref={cardRef}
          registration={visibleData.registration}
        />
      </View>
      <View
        accessibilityLabel={`État : ${data.attendance ? 'Arrivé' : 'Absent'}`}
        style={styles.attendanceStatus}>
        <View style={styles.statusRow}>
          <Text style={[styles.statusText, { color: data.attendance ? theme.success : theme.textMuted }]}>
            {data.attendance ? '✓' : '○'}
          </Text>
          <Text
            selectable
            style={[styles.statusText, { color: data.attendance ? theme.success : theme.textMuted }]}>
            {data.attendance ? 'Arrivé' : 'Absent'}
          </Text>
        </View>
        {data.attendance ? (
          <AppButton
            disabled={attendanceBusy}
            label="Annuler l’arrivée"
            onPress={confirmUndo}
          />
        ) : (
          <AppButton
            disabled={attendanceBusy}
            label="Enregistrer l’arrivée"
            onPress={() => void checkIn()}
          />
        )}
      </View>
      {attendanceResult ? (
        <CheckInResult
          actionLabel={attendanceResult.kind === 'blocked' ? 'Autoriser l’entrée' : undefined}
          onAction={attendanceResult.kind === 'blocked'
            ? () => void checkIn(true)
            : undefined}
          result={attendanceResult}
          unknownKind="number"
        />
      ) : null}
      {actionError ? (
        <View style={styles.form}>
          <Text accessibilityRole="alert" selectable style={[styles.error, { color: theme.danger }]}>
            {actionError === 'check-in'
              ? 'Impossible d’enregistrer l’arrivée.'
              : actionError === 'undo'
                ? 'Impossible d’annuler l’arrivée.'
                : 'Impossible de supprimer l’inscription.'}
          </Text>
          <AppButton
            label="Réessayer"
            onPress={() => void (actionError === 'check-in'
              ? checkIn()
              : actionError === 'undo'
                ? runUndo()
                : runDelete())}
          />
        </View>
      ) : null}
      <View style={styles.form}>
        <AppTextField
          autoComplete="tel"
          keyboardType="phone-pad"
          label="Téléphone"
          onChangeText={changePhone}
          value={phone}
        />
        {errors.phone ? (
          <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
            {errors.phone}
          </Text>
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
        <AppTextField
          keyboardType="number-pad"
          label="Invités supplémentaires"
          onChangeText={setAdditionalGuests}
          value={additionalGuests}
        />
        {errors.additionalGuests ? (
          <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
            {errors.additionalGuests}
          </Text>
        ) : null}
        {saveStatus ? (
          <View accessibilityLiveRegion="polite" style={styles.statusRow}>
            <Text style={{ color: theme.success }}>✓</Text>
            <Text selectable style={{ color: theme.success }}>Modifications enregistrées.</Text>
          </View>
        ) : null}
        {saveError ? (
          <Text accessibilityRole="alert" selectable style={[styles.error, { color: theme.danger }]}>
            Impossible d’enregistrer les modifications. Réessayez.
          </Text>
        ) : null}
        <AppButton
          disabled={saving}
          label="Enregistrer les modifications"
          onPress={() => void attemptUpdate({
            blockOverride: false,
            capacityOverride: false,
          })}
        />
      </View>
      {shareStatus === 'cancelled' ? (
        <Text accessibilityLiveRegion="polite" selectable style={{ color: theme.textMuted }}>
          Invitation non envoyée. L’inscription est bien enregistrée.
        </Text>
      ) : null}
      {shareStatus === 'shared' ? (
        <Text accessibilityLiveRegion="polite" selectable style={{ color: theme.success }}>Partage ouvert.</Text>
      ) : null}
      {shareError ? (
        <Text
          accessibilityRole="alert"
          selectable
          style={[styles.error, { color: theme.danger }]}>
          Impossible de partager l’invitation. L’inscription est bien enregistrée. Réessayez.
        </Text>
      ) : null}
      <AppButton
        disabled={sharing}
        label="Renvoyer l’invitation"
        onPress={() => void queueShare()}
      />
      <AppButton label="Supprimer l’inscription" onPress={confirmDelete} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  attendanceStatus: { gap: 12 },
  cardContainer: { alignItems: 'center' },
  centered: { gap: 16, justifyContent: 'center' },
  content: { gap: 20 },
  error: { lineHeight: 21 },
  form: { gap: 14 },
  statusText: { fontSize: 18, fontWeight: '800' },
  statusRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
});
