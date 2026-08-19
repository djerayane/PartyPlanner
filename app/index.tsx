import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { CalendarBlank, Gear, Plus, UsersThree } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Mes événements</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>Tout ce qu’il faut pour accueillir vos invités.</Text>
        </View>
        <Pressable
          accessibilityLabel={fr.navigation.settings}
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => router.push('/settings' as Href)}
          style={({ pressed }) => [styles.settings, { backgroundColor: theme.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}>
          <Gear color={theme.text} size={24} weight="bold" />
        </Pressable>
      </View>
      {events.data.length === 0 ? (
        <StatePanel title={fr.home.emptyTitle}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.accentSoft }]}>
            <CalendarBlank color={theme.accent} size={38} weight="duotone" />
          </View>
          <Text selectable style={{ color: theme.textMuted, textAlign: 'center' }}>
            {fr.home.emptyBody}
          </Text>
          <AppButton icon={<Plus color={theme.onAccent} size={22} weight="bold" />} label={fr.home.createEvent} onPress={() => router.push('/events/new')} />
        </StatePanel>
      ) : (
        <>
          <AppButton icon={<Plus color={theme.onAccent} size={22} weight="bold" />} label={fr.home.createEvent} onPress={() => router.push('/events/new')} />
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
            shadowColor: theme.shadow,
            opacity: pressed ? 0.82 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          }]}>
          <View style={styles.cardTop}>
            <Text selectable style={[styles.eventName, { color: theme.text }]}>{summary.event.name}</Text>
            <Text style={[styles.chevron, { color: theme.accent }]}>›</Text>
          </View>
          <Text selectable style={[styles.date, { color: theme.textMuted }]}>
            {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(summary.event.startsAt))}
          </Text>
          <View style={[styles.metrics, { backgroundColor: theme.surfaceMuted }]}>
            <UsersThree color={theme.textMuted} size={22} weight="duotone" />
            <View style={styles.metricCopy}>
              <Text selectable style={[styles.metricStrong, { color: theme.text }]}>{fr.home.eventCounts(summary.registrations.length, summary.expectedPeople)}</Text>
              <Text selectable style={[styles.arrived, { color: theme.success }]}>{fr.home.checkedInPeople(summary.checkedInPeople)}</Text>
            </View>
          </View>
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
  arrived: { fontSize: 15, fontWeight: '700' },
  card: { borderWidth: 1, elevation: 2, gap: 12, padding: 20, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.06, shadowRadius: 18 },
  cardTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  chevron: { fontSize: 34, fontWeight: '500', lineHeight: 34 },
  date: { fontSize: 16 },
  emptyIcon: { alignItems: 'center', alignSelf: 'center', borderRadius: 28, height: 64, justifyContent: 'center', width: 64 },
  eventName: { flex: 1, fontSize: 22, fontWeight: '800' },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  headerCopy: { flex: 1, gap: 4 },
  list: { gap: 18 },
  metricCopy: { flex: 1, gap: 3 },
  metrics: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 12, padding: 14 },
  metricStrong: { fontSize: 15, fontWeight: '700' },
  settings: { alignItems: 'center', borderRadius: 14, height: 48, justifyContent: 'center', width: 48 },
  subtitle: { fontSize: 15, lineHeight: 21 },
  title: { fontSize: 30, fontWeight: '900', letterSpacing: -0.7 },
});
