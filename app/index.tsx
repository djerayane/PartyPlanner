import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import { refreshAppData, useAppServices, useUpcomingEvents } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const services = useAppServices();
  const events = useUpcomingEvents();
  const theme = useAppTheme();

  useEffect(() => {
    if (services.status === 'ready' && !services.onboardingComplete) {
      router.replace('/onboarding');
    }
  }, [router, services.onboardingComplete, services.status]);

  if (services.status === 'loading' || events.status === 'loading') {
    return (
      <Screen style={styles.list}>
        <Text style={{ color: theme.text }}>{fr.home.loading}</Text>
        <View accessibilityLabel={fr.home.loading} style={[styles.skeleton, { backgroundColor: theme.surfaceMuted }]} />
        <View accessibilityLabel={fr.home.loading} style={[styles.skeleton, { backgroundColor: theme.surfaceMuted }]} />
      </Screen>
    );
  }

  if (events.status === 'error') {
    return (
      <Screen style={styles.centered}>
        <StatePanel title={fr.home.loadError}>
          <AppButton label={fr.common.retry} onPress={refreshAppData} />
        </StatePanel>
      </Screen>
    );
  }

  return (
    <Screen scroll style={styles.list}>
      <AppButton label={fr.home.createEvent} onPress={() => router.push('/events/new')} />
      {events.data.length === 0 ? (
        <StatePanel title={fr.home.emptyTitle} />
      ) : events.data.map((summary) => (
        <Pressable
          accessibilityLabel={summary.event.name}
          accessibilityRole="button"
          key={summary.event.id}
          onPress={() => router.push(`/events/${summary.event.id}` as Href)}
          style={({ pressed }) => [styles.card, {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: theme.radii.panel,
            opacity: pressed ? 0.82 : 1,
          }]}>
          <Text selectable style={[styles.eventName, { color: theme.text }]}>{summary.event.name}</Text>
          <Text selectable style={{ color: theme.textMuted }}>
            {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(summary.event.startsAt))}
          </Text>
          <Text selectable style={{ color: theme.text }}>
            {fr.home.eventCounts(summary.registrations.length, summary.expectedPeople)}
          </Text>
          <Text selectable style={{ color: theme.text }}>
            {fr.home.checkedInPeople(summary.checkedInPeople)}
          </Text>
          {summary.event.capacity ? (
            <Text selectable style={{ color: theme.textMuted }}>
              {fr.home.capacity(summary.event.capacity)}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center' },
  list: { gap: 16 },
  skeleton: { borderRadius: 16, height: 132 },
  card: { borderWidth: 1, gap: 8, padding: 18 },
  eventName: { fontSize: 20, fontWeight: '700' },
});
