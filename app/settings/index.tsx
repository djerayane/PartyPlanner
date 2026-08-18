import type { Href } from 'expo-router';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

function statusLabel(status: NonNullable<ReturnType<typeof useAppServices>['settings']>['backupStatus']) {
  switch (status) {
    case 'up_to_date': return fr.backup.upToDate;
    case 'pending': return fr.backup.pending;
    case 'failed': return fr.backup.failed;
    default: return fr.backup.disabled;
  }
}

export default function SettingsScreen() {
  const services = useAppServices();
  const router = useRouter();
  const theme = useAppTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [restored, setRestored] = useState<string | null>(null);
  const settings = services.settings;

  const perform = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(false);
    setRestored(null);
    try {
      await operation();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const restore = () => perform(async () => {
    const summary = await services.restoreBackup();
    if (summary) {
      setRestored(fr.backup.restored(
        summary.events,
        summary.registrations,
        summary.attendance,
        summary.blockedPhones,
      ));
    }
  });

  if (services.status !== 'ready' || !settings) {
    return <Screen><Text style={{ color: theme.text }}>{fr.common.loading}</Text></Screen>;
  }

  const enabled = settings.backupFolderUri !== null;
  const lastSuccess = settings.lastSuccessfulBackupAt
    ? new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(new Date(settings.lastSuccessfulBackupAt))
    : null;

  return (
    <Screen scroll style={styles.content}>
      <Text style={[styles.title, { color: theme.text }]}>{fr.backup.title}</Text>
      <Text style={{ color: theme.textMuted }}>{fr.backup.privacy}</Text>
      <Text style={{ color: theme.textMuted }}>{fr.backup.automaticTiming}</Text>

      <View style={[styles.panel, {
        backgroundColor: theme.surface,
        borderColor: theme.border,
        borderRadius: theme.radii.panel,
      }]}>
        <Text style={[styles.status, { color: theme.text }]}>
          {statusLabel(settings.backupStatus)}
        </Text>
        <Text style={{ color: theme.textMuted }}>
          {lastSuccess ? fr.backup.lastSuccess(lastSuccess) : fr.backup.noSuccess}
        </Text>
      </View>

      {error ? <Text selectable style={{ color: theme.danger }}>{fr.backup.operationError}</Text> : null}
      {restored ? <Text selectable style={{ color: theme.success }}>{restored}</Text> : null}

      <AppButton
        disabled={busy}
        label={enabled ? fr.backup.changeFolder : fr.backup.chooseFolder}
        onPress={() => void perform(async () => {
          await services.chooseBackupFolder();
        })}
      />
      {enabled ? (
        <>
          {settings.backupStatus === 'failed' ? (
            <AppButton
              disabled={busy}
              label={fr.backup.retry}
              onPress={() => void perform(services.retryBackup)}
            />
          ) : null}
          <AppButton
            disabled={busy}
            label={fr.backup.backupNow}
            onPress={() => void perform(services.backupNow)}
          />
          <AppButton
            disabled={busy}
            label={fr.backup.restore}
            onPress={() => void restore()}
          />
          <AppButton
            disabled={busy}
            label={fr.backup.disable}
            onPress={() => void perform(services.disableBackup)}
          />
        </>
      ) : null}

      <View style={styles.links}>
        <AppButton
          label={fr.backup.messages}
          onPress={() => router.push('/settings/messages' as Href)}
        />
        <AppButton
          label={fr.backup.blockedPhones}
          onPress={() => router.push('/settings/blocked' as Href)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  title: { fontSize: 28, fontWeight: '800' },
  panel: { borderWidth: 1, gap: 8, padding: 18 },
  status: { fontSize: 20, fontWeight: '700' },
  links: { gap: 12, marginTop: 16 },
});
