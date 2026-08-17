import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { InvitationCard } from '@/components/InvitationCard';
import { Screen } from '@/components/Screen';
import type { PartyPlannerRepository } from '@/db/repositories';
import type { EventRecord, RegistrationRecord } from '@/domain/types';
import {
  buildInvitationMessage,
  renderInvitationImage,
} from '@/sharing/invitation';
import { shareInvitation, shareInvitationText } from '@/sharing/outgoingShare';
import { useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

interface InvitationData {
  event: EventRecord;
  registration: RegistrationRecord;
}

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
    if (registration) return { event: candidate.event, registration };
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
  const autoShareClaimedRegistrationIdRef = useRef<string | null>(null);
  const [data, setData] = useState<InvitationData | null>(null);
  const [shareData, setShareData] = useState<InvitationData | null>(null);
  const [loadingError, setLoadingError] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [shareStatus, setShareStatus] = useState<'shared' | 'cancelled' | null>(null);
  const [sharing, setSharing] = useState(false);

  const readCurrent = useCallback(async () => {
    if (!services.repository) return null;
    const current = await loadInvitationData(
      services.repository,
      params.registrationId,
    );
    if (!current) throw new Error('Registration unavailable');
    return current;
  }, [params.registrationId, services.repository]);

  useEffect(() => {
    if (services.status !== 'ready' || !services.repository) return;
    let active = true;
    const load = async () => {
      try {
        const current = await readCurrent();
        if (active && current) {
          setData(current);
          setLoadingError(false);
        }
      } catch {
        if (active) setLoadingError(true);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [readCurrent, services.repository, services.status]);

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
      setShareData(current);
    } catch {
      setSharing(false);
      setShareError(true);
    }
  }, [readCurrent, sharing]);

  const retryLoad = useCallback(async () => {
    setLoadingError(false);
    try {
      const current = await readCurrent();
      if (current) setData(current);
    } catch {
      setLoadingError(true);
    }
  }, [readCurrent]);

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
        const message = buildInvitationMessage(shareData.event, shareData.registration);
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

  if (services.status === 'loading' || (!data && !loadingError)) {
    return (
      <Screen>
        <Text style={{ color: theme.text }}>Chargement en cours</Text>
      </Screen>
    );
  }

  if (loadingError || !data) {
    return (
      <Screen style={styles.centered}>
        <Text selectable style={[styles.error, { color: theme.danger }]}>
          Impossible de charger cette inscription.
        </Text>
        <AppButton label="Réessayer" onPress={() => void retryLoad()} />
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
      {shareStatus === 'cancelled' ? (
        <Text selectable style={{ color: theme.textMuted }}>
          Invitation non envoyée. L’inscription est bien enregistrée.
        </Text>
      ) : null}
      {shareStatus === 'shared' ? (
        <Text selectable style={{ color: theme.success }}>Partage ouvert.</Text>
      ) : null}
      {shareError ? (
        <Text selectable style={[styles.error, { color: theme.danger }]}>
          Impossible de partager l’invitation. L’inscription est bien enregistrée. Réessayez.
        </Text>
      ) : null}
      <AppButton
        disabled={sharing}
        label="Renvoyer l’invitation"
        onPress={() => void queueShare()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardContainer: { alignItems: 'center' },
  centered: { gap: 16, justifyContent: 'center' },
  content: { gap: 20 },
  error: { lineHeight: 21 },
});
