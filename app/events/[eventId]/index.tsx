import type { Href } from 'expo-router';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Keyboard, Plus, QrCode, UsersThree } from 'phosphor-react-native';

import { AppButton } from '@/components/AppButton';
import { GuestRow } from '@/components/GuestRow';
import { LoadingSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import type { AttendanceRecord, EventRecord, RegistrationRecord } from '@/domain/types';
import type { CountryCode } from '@/domain/phone';
import { useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type GuestFilter = 'all' | 'arrived' | 'absent';

interface EventDetailsData {
  attendanceByRegistration: Record<string, AttendanceRecord | null>;
  contactNames: Record<string, string | null>;
  event: EventRecord;
  registrations: RegistrationRecord[];
}

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function EventDetailsScreen() {
  const params = useLocalSearchParams<{ eventId: string | string[] }>();
  const eventId = firstParam(params.eventId);
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const requestRef = useRef(0);
  const [data, setData] = useState<EventDetailsData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<GuestFilter>('all');
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const contactsEnabled = services.settings?.contactLookupEnabled ?? false;
  const directory = useMemo(
    () => createExpoContactDirectory(defaultCountry),
    [defaultCountry],
  );

  const load = useCallback(async () => {
    if (!services.repository || !eventId) return;
    const request = ++requestRef.current;
    directory.refresh();
    try {
      const repository = services.repository;
      const [event, registrations] = await Promise.all([
        repository.getEvent(eventId),
        repository.listRegistrations(eventId),
      ]);
      if (!event) throw new Error('Event unavailable');
      const attendance = await Promise.all(
        registrations.map((registration) => repository.getAttendance(registration.id)),
      );
      const names = contactsEnabled
        ? await Promise.all(
          registrations.map((registration) => directory.resolveByPhone(registration.phoneE164)),
        )
        : registrations.map(() => null);
      if (request !== requestRef.current) return;
      setData({
        attendanceByRegistration: Object.fromEntries(
          registrations.map((registration, index) => [registration.id, attendance[index]]),
        ),
        contactNames: Object.fromEntries(
          registrations.map((registration, index) => [registration.id, names[index]]),
        ),
        event,
        registrations,
      });
      setLoadError(false);
    } catch {
      if (request === requestRef.current) setLoadError(true);
    }
  }, [contactsEnabled, directory, eventId, services.repository]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]));

  if (services.status === 'loading' || (!data && !loadError)) {
    return <LoadingSkeleton label={fr.common.loadingEvent} variant="list" />;
  }

  if (services.status === 'error' || loadError || !data) {
    return (
      <Screen style={styles.centered}>
        <StatePanel role="alert" title="Impossible de charger cet événement.">
          <AppButton label="Réessayer" onPress={() => void load()} />
        </StatePanel>
      </Screen>
    );
  }

  const arrived = data.registrations.filter(
    (registration) => Boolean(data.attendanceByRegistration[registration.id]),
  );
  const absent = data.registrations.filter(
    (registration) => !data.attendanceByRegistration[registration.id],
  );
  const visibleRegistrations = filter === 'arrived'
    ? arrived
    : filter === 'absent'
      ? absent
      : data.registrations;
  const expectedPeople = data.registrations.reduce(
    (total, registration) => total + registration.additionalGuests + 1,
    0,
  );
  const checkedInPeople = arrived.reduce(
    (total, registration) => total + registration.additionalGuests + 1,
    0,
  );

  const openScanner = (mode: 'number' | 'qr') => router.push({
    pathname: '/events/[eventId]/scan',
    params: { eventId, mode },
  } as Href);

  return (
    <Screen scroll style={styles.content}>
      <View style={styles.summary}>
        <Text accessibilityRole="header" selectable style={[styles.eventName, { color: theme.text }]}>
          {data.event.name}
        </Text>
        <View style={[styles.progressCard, { backgroundColor: theme.surface }]}>
          <View style={[styles.progressIcon, { backgroundColor: theme.accentSoft }]}><UsersThree color={theme.accent} size={28} weight="duotone" /></View>
          <View style={styles.progressCopy}>
            <Text selectable style={[styles.peopleCount, { color: theme.text }]}>{expectedPeople} {expectedPeople === 1 ? 'personne prévue' : 'personnes prévues'}</Text>
            <Text selectable style={[styles.arrivedCount, { color: theme.success }]}>{checkedInPeople} {checkedInPeople === 1 ? 'personne arrivée' : 'personnes arrivées'}</Text>
          </View>
        </View>
        {data.event.capacity !== null ? (
          <Text selectable style={{ color: theme.textMuted }}>
            {fr.eventDetails.capacity(expectedPeople, data.event.capacity)}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <AppButton
          accessibilityLabel="Scanner un QR"
          icon={<QrCode color={theme.onAccent} size={24} weight="bold" />}
          label="Scanner une invitation"
          onPress={() => openScanner('qr')}
        />
        <View style={styles.secondaryActions}>
        <AppButton
          icon={<Plus color={theme.text} size={21} weight="bold" />}
          label="Ajouter un invité"
          onPress={() => router.push(`/events/${eventId}/register` as Href)}
          variant="secondary"
        />
        <AppButton icon={<Keyboard color={theme.text} size={21} weight="bold" />} label="Saisir un numéro" onPress={() => openScanner('number')} variant="secondary" />
        </View>
        {data.event.status !== 'closed' ? (
          <AppButton
            label="Clôturer l'événement"
            onPress={() => router.push(`/events/${eventId}/close` as Href)}
            variant="quiet"
          />
        ) : null}
      </View>
      <View accessibilityRole="tablist" style={styles.filters}>
        <AppButton
          accessibilityLabel={`Tous ${data.registrations.length}`}
          label={`Tous ${data.registrations.length}`}
          onPress={() => setFilter('all')}
          selected={filter === 'all'}
          variant="filter"
        />
        <AppButton
          accessibilityLabel={`Arrivés ${arrived.length}`}
          label={`Arrivés ${arrived.length}`}
          onPress={() => setFilter('arrived')}
          selected={filter === 'arrived'}
          variant="filter"
        />
        <AppButton
          accessibilityLabel={`Absents ${absent.length}`}
          label={`Absents ${absent.length}`}
          onPress={() => setFilter('absent')}
          selected={filter === 'absent'}
          variant="filter"
        />
      </View>
      <View style={styles.guestList}>
        {visibleRegistrations.length === 0 ? (
          data.registrations.length === 0 ? (
            <StatePanel title={fr.eventDetails.emptyTitle}>
              <Text selectable style={{ color: theme.textMuted, textAlign: 'center' }}>
                {fr.eventDetails.emptyBody}
              </Text>
            </StatePanel>
          ) : (
            <Text selectable style={{ color: theme.textMuted }}>
              {fr.eventDetails.filteredEmpty}
            </Text>
          )
        ) : visibleRegistrations.map((registration) => (
          <GuestRow
            attendance={data.attendanceByRegistration[registration.id]}
            contactName={data.contactNames[registration.id]}
            key={registration.id}
            onPress={() => router.push(`/registrations/${registration.id}` as Href)}
            registration={registration}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10 },
  arrivedCount: { fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '700' },
  centered: { justifyContent: 'center' },
  content: { gap: 20 },
  eventName: { fontSize: 30, fontWeight: '900', letterSpacing: -0.6 },
  filters: { flexDirection: 'row', gap: 8 },
  guestList: { gap: 12 },
  peopleCount: { fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '800' },
  progressCard: { alignItems: 'center', borderRadius: 22, flexDirection: 'row', gap: 14, padding: 16 },
  progressCopy: { flex: 1, gap: 3 },
  progressIcon: { alignItems: 'center', borderRadius: 16, height: 52, justifyContent: 'center', width: 52 },
  secondaryActions: { gap: 10 },
  summary: { gap: 12 },
});
