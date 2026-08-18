import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { LoadingSkeleton } from '@/components/HomeSkeleton';
import { NoShowSelector } from '@/components/NoShowSelector';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import { blockNoShows } from '@/domain/blocklist';
import type { CountryCode } from '@/domain/phone';
import type { EventRecord, RegistrationRecord } from '@/domain/types';
import { shareInvitationText } from '@/sharing/outgoingShare';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function closeLabel(count: number): string {
  if (count === 0) return "Clôturer l'événement sans bloquer de numéro";
  return `Bloquer ${count} ${count === 1 ? 'numéro' : 'numéros'} et clôturer l'événement`;
}

export default function CloseEventScreen() {
  const params = useLocalSearchParams<{ eventId: string | string[] }>();
  const eventId = firstParam(params.eventId);
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const explanationInitializedRef = useRef(false);
  const loadRequestRef = useRef(0);
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [noShows, setNoShows] = useState<RegistrationRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState(false);
  const [staleSelection, setStaleSelection] = useState(false);
  const [closed, setClosed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState<'shared' | 'cancelled' | 'error' | null>(null);
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const blockExplanationTemplate = services.settings?.blockExplanationMessageTemplate;

  const load = useCallback(async () => {
    if (!services.repository || !eventId) return;
    const request = ++loadRequestRef.current;
    const repository = services.repository;
    try {
      const [loadedEvent, registrations] = await Promise.all([
        repository.getEvent(eventId),
        repository.listRegistrations(eventId),
      ]);
      if (!loadedEvent) throw new Error('Event unavailable');
      const attendance = await Promise.all(
        registrations.map((registration) => repository.getAttendance(registration.id)),
      );
      if (request !== loadRequestRef.current) return;
      const nextNoShows = registrations.filter((registration, index) => !attendance[index]);
      const nextNoShowIds = new Set(nextNoShows.map((registration) => registration.id));
      setEvent(loadedEvent);
      setNoShows(nextNoShows);
      setSelectedIds((current) => new Set(
        [...current].filter((registrationId) => nextNoShowIds.has(registrationId)),
      ));
      if (!explanationInitializedRef.current) {
        explanationInitializedRef.current = true;
        setExplanation(blockExplanationTemplate ?? '');
      }
      setLoadError(false);
    } catch {
      if (request === loadRequestRef.current) setLoadError(true);
    } finally {
      if (request === loadRequestRef.current) setLoading(false);
    }
  }, [blockExplanationTemplate, eventId, services.repository]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      loadRequestRef.current += 1;
    };
  }, [load]));

  const toggle = (registrationId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(registrationId)) next.delete(registrationId);
      else next.add(registrationId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds((current) => (
      noShows.length > 0 && noShows.every((registration) => current.has(registration.id))
        ? new Set()
        : new Set(noShows.map((registration) => registration.id))
    ));
  };

  const performClose = async () => {
    if (!services.repository || closing) return;
    setClosing(true);
    setCloseError(false);
    try {
      const result = await blockNoShows(
        [...selectedIds],
        explanation.trim() || null,
        eventId,
        { now: services.now, repository: services.repository },
      );
      if (result.kind === 'stale-selection') {
        setStaleSelection(true);
        await load();
        return;
      }
      setClosed(true);
      refreshAppData();
    } catch {
      setCloseError(true);
    } finally {
      setClosing(false);
    }
  };

  const confirmClose = () => {
    const label = closeLabel(selectedIds.size);
    Alert.alert(
      `${label} ?`,
      "Cette action clôture l'événement. Les messages ne seront pas envoyés automatiquement.",
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Confirmer', style: 'destructive', onPress: () => void performClose() },
      ],
    );
  };

  const shareExplanation = async () => {
    const message = explanation.trim();
    if (!message || sharing) return;
    setSharing(true);
    setShareStatus(null);
    try {
      setShareStatus(await shareInvitationText(message));
    } catch {
      setShareStatus('error');
    } finally {
      setSharing(false);
    }
  };

  if (services.status === 'loading' || loading) {
    return <LoadingSkeleton label={fr.common.loadingEvent} variant="list" />;
  }

  if (services.status === 'error' || loadError || !event) {
    return (
      <Screen style={styles.centered}>
        <StatePanel role="alert" title="Impossible de charger cet événement.">
          <AppButton label={fr.common.retry} onPress={() => void load()} />
        </StatePanel>
      </Screen>
    );
  }

  if (closed) {
    return (
      <Screen style={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Événement clôturé</Text>
        <Text style={{ color: theme.textMuted }}>
          {selectedIds.size} {selectedIds.size === 1 ? 'numéro bloqué' : 'numéros bloqués'}.
        </Text>
        {explanation.trim() ? (
          <AppButton
            disabled={sharing}
            label="Partager l'explication"
            onPress={() => void shareExplanation()}
          />
        ) : null}
        {shareStatus === 'shared' ? <Text accessibilityLiveRegion="polite" style={{ color: theme.success }}>Partage ouvert.</Text> : null}
        {shareStatus === 'cancelled' ? <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted }}>Partage annulé.</Text> : null}
        {shareStatus === 'error' ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Impossible d’ouvrir le partage.</Text> : null}
        <AppButton label="Retour à l'événement" onPress={() => router.replace(`/events/${eventId}`)} />
      </Screen>
    );
  }

  return (
    <Screen scroll style={styles.content}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Clôturer {event.name}</Text>
        <Text style={{ color: theme.textMuted }}>
          Sélectionnez les absents dont le numéro doit rejoindre la liste de blocage interne.
        </Text>
      </View>
      {noShows.length > 0 ? (
        <NoShowSelector
          defaultCountry={defaultCountry}
          onToggle={toggle}
          onToggleAll={toggleAll}
          registrations={noShows}
          selectedIds={selectedIds}
        />
      ) : (
        <Text style={{ color: theme.textMuted }}>Aucun absent à sélectionner.</Text>
      )}
      <AppTextField
        label="Explication facultative"
        multiline
        onChangeText={setExplanation}
        style={styles.multiline}
        textAlignVertical="top"
        value={explanation}
      />
      <Text style={{ color: theme.textMuted }}>
        Le partage reste facultatif et demandera une action séparée après la clôture.
      </Text>
      {closeError ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Impossible de clôturer l’événement.</Text> : null}
      {staleSelection ? (
        <Text accessibilityRole="alert" style={{ color: theme.warning }}>
          La sélection a changé. Vérifiez les absents avant de confirmer.
        </Text>
      ) : null}
      <AppButton
        disabled={closing}
        label={closeError ? 'Réessayer la clôture' : closeLabel(selectedIds.size)}
        onPress={confirmClose}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { justifyContent: 'center' },
  content: { gap: 20 },
  heading: { gap: 8 },
  multiline: { minHeight: 112, paddingTop: 14 },
  title: { fontSize: 26, fontWeight: '800' },
});
