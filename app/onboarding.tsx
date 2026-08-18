import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

export default function OnboardingScreen() {
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const mountedRef = useRef(true);
  const [contactsDeferred, setContactsDeferred] = useState(false);
  const [backupDeferred, setBackupDeferred] = useState(false);
  const [backupEnabled, setBackupEnabled] = useState(false);
  const [backupError, setBackupError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const finish = async () => {
    setSubmitting(true);
    setError(false);
    try {
      await services.completeOnboarding({ defaultCountry: 'FR' });
      if (mountedRef.current) router.replace('/');
    } catch {
      if (mountedRef.current) {
        setSubmitting(false);
        setError(true);
      }
    }
  };

  const chooseBackupFolder = async () => {
    setBackupError(false);
    try {
      const chosen = await services.chooseBackupFolder();
      if (chosen && mountedRef.current) {
        setBackupEnabled(true);
        setBackupDeferred(true);
      }
    } catch {
      if (mountedRef.current) setBackupError(true);
    }
  };

  if (services.status === 'loading') {
    return <Screen><Text style={{ color: theme.text }}>{fr.common.loading}</Text></Screen>;
  }

  return (
    <Screen scroll style={styles.content}>
      <Text style={[styles.title, { color: theme.text }]}>{fr.onboarding.title}</Text>
      <Text style={{ color: theme.textMuted }}>{fr.onboarding.intro}</Text>

      <View style={styles.section}>
        <Text style={[styles.heading, { color: theme.text }]}>{fr.onboarding.countryLabel}</Text>
        <Pressable
          accessibilityLabel={fr.onboarding.france}
          accessibilityRole="radio"
          accessibilityState={{ checked: true }}
          style={[styles.choice, {
            backgroundColor: theme.surface,
            borderColor: theme.accent,
            borderRadius: theme.radii.control,
          }]}>
          <View style={[styles.radio, { borderColor: theme.accent }]}>
            <View style={[styles.radioCenter, { backgroundColor: theme.accent }]} />
          </View>
          <Text style={{ color: theme.text }}>{fr.onboarding.france}</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={[styles.heading, { color: theme.text }]}>{fr.onboarding.contactsTitle}</Text>
        <Text style={{ color: theme.textMuted }}>{fr.onboarding.contactsExplanation}</Text>
        {contactsDeferred ? (
          <Text style={{ color: theme.success }}>{fr.onboarding.contactsDeferred}</Text>
        ) : (
          <AppButton label={fr.onboarding.deferContacts} onPress={() => setContactsDeferred(true)} />
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.heading, { color: theme.text }]}>{fr.onboarding.backupTitle}</Text>
        <Text style={{ color: theme.textMuted }}>{fr.onboarding.backupExplanation}</Text>
        {backupDeferred ? (
          <Text style={{ color: theme.success }}>
            {backupEnabled ? fr.backup.pending : fr.onboarding.backupDeferred}
          </Text>
        ) : (
          <>
            <AppButton
              label={fr.onboarding.chooseBackupFolder}
              onPress={() => void chooseBackupFolder()}
            />
            <AppButton label={fr.onboarding.deferBackup} onPress={() => setBackupDeferred(true)} />
          </>
        )}
        {backupError ? <Text style={{ color: theme.danger }}>{fr.backup.operationError}</Text> : null}
      </View>

      {error ? <Text selectable style={{ color: theme.danger }}>{fr.onboarding.saveError}</Text> : null}
      <AppButton
        disabled={!contactsDeferred || !backupDeferred || submitting}
        label={fr.onboarding.finish}
        onPress={() => void finish()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 24 },
  title: { fontSize: 28, fontWeight: '800' },
  section: { gap: 12 },
  heading: { fontSize: 18, fontWeight: '700' },
  choice: { alignItems: 'center', borderWidth: 2, flexDirection: 'row', gap: 12, minHeight: 48, padding: 12 },
  radio: { alignItems: 'center', borderRadius: 10, borderWidth: 2, height: 20, justifyContent: 'center', width: 20 },
  radioCenter: { borderRadius: 5, height: 10, width: 10 },
});
