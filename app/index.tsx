import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { HomeSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import { refreshAppData, useUpcomingEvents } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const events = useUpcomingEvents();
  const theme = useAppTheme();

  if (events.status === 'loading') {
    return <HomeSkeleton />;
  }

  if (events.status === 'error') {
    return (
      <Screen style={styles.centered}>
        <StatePanel role="alert" title={fr.home.loadError}>
          <AppButton label={fr.common.retry} onPress={refreshAppData} />
        </StatePanel>
      </Screen>
    );
  }

  return (
    <Screen scroll style={styles.list}>
      <AppButton label={fr.navigation.settings} onPress={() => router.push('/settings' as Href)} />
      {events.data.length === 0 ? (
        <StatePanel title={fr.home.emptyTitle}>
          <Text selectable style={{ color: theme.textMuted, textAlign: 'center' }}>
            {fr.home.emptyBody}
          </Text>
          <AppButton label={fr.home.createEvent} onPress={() => router.push('/events/new')} />
        </StatePanel>
      ) : (
        <>
          <AppButton label={fr.home.createEvent} onPress={() => router.push('/events/new')} />
          {events.data.map((summary) => (
            <Pressable
          accessibilityHint={`${fr.home.eventCounts(
            summary.registrations.length,
            summary.expectedPeople,
          )}. ${fr.home.checkedInPeople(summary.checkedInPeople)}.${
            summary.event.capacity ? ` ${fr.home.capacity(summary.event.capacity)}.` : ''
          }`}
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
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center' },
  list: { gap: 16 },
  card: { borderWidth: 1, gap: 8, padding: 18 },
  eventName: { fontSize: 20, fontWeight: '700' },
});
