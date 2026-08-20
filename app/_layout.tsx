import { usePathname, useRouter } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { HomeSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import {
  AppServicesProvider,
  useAppServices,
  useUpcomingEvents,
} from '@/state/appServices';
import {
  addIncomingShareListener,
  clearInitialShare,
  getInitialShare,
} from '@/sharing/incomingShare';
import {
  parseSharePayload,
  type IncomingSharePayload,
} from '@/sharing/sharePayload';
import type { NativeSharePayload } from '../modules/partyplanner-share-intent';
import type { CountryCode } from '@/domain/phone';
import { useAppTheme } from '@/theme/tokens';

function IncomingShareCoordinator() {
  const services = useAppServices();
  const events = useUpcomingEvents();
  const router = useRouter();
  const theme = useAppTheme();
  const [pendingShare, setPendingShare] = useState<IncomingSharePayload | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const sharingEnabled = services.status === 'ready' && services.onboardingComplete;

  useEffect(() => {
    if (!sharingEnabled) return;
    let active = true;
    let receivedLiveShare = false;
    const receive = (payload: NativeSharePayload) => {
      if (!active) return;
      receivedLiveShare = true;
      setPendingShare(parseSharePayload(payload, defaultCountry));
      setSelectedEventId(null);
      setSelectedPhone(null);
    };
    const subscription = addIncomingShareListener(receive);
    void getInitialShare()
      .then((payload) => {
        if (payload && !receivedLiveShare) receive(payload);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      subscription.remove();
    };
  }, [defaultCountry, sharingEnabled]);

  const selectedEvent = events.status === 'ready'
    ? events.data.find((summary) => summary.event.id === selectedEventId)?.event
    : undefined;
  const eventId = selectedEvent?.id
    ?? (events.status === 'ready' && events.data.length === 1 ? events.data[0].event.id : null);
  const phone = selectedPhone && pendingShare?.phones.includes(selectedPhone)
    ? selectedPhone
    : pendingShare?.phones.length === 1
      ? pendingShare.phones[0]
      : pendingShare?.phones.length === 0
        ? undefined
        : null;

  useEffect(() => {
    if (!pendingShare?.token || !eventId || phone === null) return;
    const acknowledgedToken = pendingShare.token;
    const params: {
      eventId: string;
      focusPhone?: string;
      sharedPhone?: string;
      sharedName?: string;
    } = { eventId };
    if (phone) {
      params.sharedPhone = phone;
      if (pendingShare.contactName) params.sharedName = pendingShare.contactName;
    } else {
      params.focusPhone = '1';
    }

    router.push({ pathname: '/events/[eventId]/register', params });
    void clearInitialShare(acknowledgedToken)
      .catch(() => undefined)
      .finally(() => {
        setPendingShare((current) =>
          current?.token === acknowledgedToken ? null : current,
        );
      });
  }, [eventId, pendingShare, phone, router]);

  const needsEventChoice = Boolean(
    pendingShare
      && events.status === 'ready'
      && events.data.length > 1
      && !selectedEvent,
  );
  const needsPhoneChoice = Boolean(
    pendingShare
      && eventId
      && pendingShare.phones.length > 1
      && phone === null,
  );
  const dismissPendingShare = () => {
    const token = pendingShare?.token;
    setPendingShare(null);
    setSelectedEventId(null);
    setSelectedPhone(null);
    if (token) void clearInitialShare(token).catch(() => undefined);
  };

  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={dismissPendingShare}
      transparent
      visible={needsEventChoice || needsPhoneChoice}>
      <View style={styles.shareBackdrop}>
        <View style={[
          styles.sharePanel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}>
          <Text accessibilityRole="header" style={[styles.shareTitle, { color: theme.text }]}>
            {needsEventChoice ? fr.sharing.chooseEvent : fr.sharing.choosePhone}
          </Text>
          <ScrollView contentContainerStyle={styles.shareChoices}>
            {needsEventChoice && events.status === 'ready'
              ? events.data.map(({ event }) => (
                <AppButton
                  key={event.id}
                  label={event.name}
                  onPress={() => setSelectedEventId(event.id)}
                />
              ))
              : pendingShare?.phones.map((candidate) => (
                <AppButton
                  key={candidate}
                  label={candidate}
                  onPress={() => setSelectedPhone(candidate)}
                />
              ))}
          </ScrollView>
          <AppButton label={fr.common.cancel} onPress={dismissPendingShare} />
        </View>
      </View>
    </Modal>
  );
}

export function RootNavigator() {
  const services = useAppServices();
  const pathname = usePathname();
  const router = useRouter();
  const theme = useAppTheme();
  const needsOnboarding = services.status === 'ready' && !services.onboardingComplete;
  const isOnboardingRoute = pathname === '/onboarding';

  useEffect(() => {
    if (needsOnboarding && !isOnboardingRoute) {
      router.replace('/onboarding');
    }
  }, [isOnboardingRoute, needsOnboarding, router]);

  if (services.status === 'loading') {
    return <HomeSkeleton />;
  }
  if (services.status === 'error') {
    return (
      <Screen>
        <StatePanel role="alert" title={fr.initialization.errorTitle}>
          <AppButton label={fr.common.retry} onPress={services.retryInitialization} />
        </StatePanel>
      </Screen>
    );
  }

  if (needsOnboarding && !isOnboardingRoute) {
    return <HomeSkeleton />;
  }

  return (
    <>
      <Stack screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: theme.background },
        headerTitle: '',
        headerTransparent: false,
      }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="events/new" options={{ title: fr.navigation.newEvent }} />
        <Stack.Screen name="settings/index" options={{ title: fr.navigation.settings }} />
      </Stack>
      <IncomingShareCoordinator />
    </>
  );
}

export default function RootLayout() {
  return <AppServicesProvider><RootNavigator /></AppServicesProvider>;
}

const styles = StyleSheet.create({
  shareBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  sharePanel: {
    borderWidth: 1,
    gap: 20,
    maxHeight: '80%',
    maxWidth: 520,
    padding: 24,
    width: '100%',
  },
  shareTitle: { fontSize: 22, fontWeight: '700' },
  shareChoices: { gap: 12 },
});
