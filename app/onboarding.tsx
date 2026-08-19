import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AddressBook, CloudCheck, Confetti, GlobeHemisphereWest } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import type { CountryCode } from '@/domain/phone';
import { ProgressDots } from '@/onboarding/ProgressDots';
import { useAppServices } from '@/state/appServices';
import type { RecoveryResult } from '@/backup/recovery';
import { useAppTheme } from '@/theme/tokens';

const countries: { code: CountryCode; label: string }[] = [
  { code: 'FR', label: 'France, indicatif +33' },
  { code: 'BE', label: 'Belgique, indicatif +32' },
  { code: 'CH', label: 'Suisse, indicatif +41' },
  { code: 'LU', label: 'Luxembourg, indicatif +352' },
];

type ContactState = 'idle' | 'requesting' | 'granted' | 'denied';

export default function OnboardingScreen() {
  const router = useRouter();
  const services = useAppServices();
  const theme = useAppTheme();
  const mountedRef = useRef(true);
  const [step, setStep] = useState(0);
  const [country, setCountry] = useState<CountryCode>('FR');
  const [contactState, setContactState] = useState<ContactState>('idle');
  const [contactLookupEnabled, setContactLookupEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryResult | null>(null);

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
      await services.completeOnboarding({ defaultCountry: country, contactLookupEnabled });
      if (mountedRef.current) router.replace('/');
    } catch {
      if (mountedRef.current) {
        setSubmitting(false);
        setError(true);
      }
    }
  };

  const requestContacts = async () => {
    setContactState('requesting');
    const directory = createExpoContactDirectory(country);
    const permission = await directory.requestAccess().catch(() => 'denied' as const);
    if (!mountedRef.current) return;
    const granted = permission === 'granted';
    setContactLookupEnabled(granted);
    setContactState(granted ? 'granted' : 'denied');
  };

  if (services.status === 'loading') {
    return <Screen><Text style={{ color: theme.text }}>{fr.common.loading}</Text></Screen>;
  }

  const advanceWithoutContacts = () => {
    setContactLookupEnabled(false);
    setContactState('denied');
    setStep(3);
  };

  const connectGoogle = async () => {
    setSubmitting(true);
    setError(false);
    try {
      const result = await services.connectGoogleBackup();
      if (!mountedRef.current) return;
      setRecovery(result);
      if (result.kind === 'local_conflict') {
        setSubmitting(false);
        return;
      }
      await services.completeOnboarding({ defaultCountry: country, contactLookupEnabled });
      if (mountedRef.current) router.replace('/');
    } catch {
      if (mountedRef.current) {
        setSubmitting(false);
        setError(true);
      }
    }
  };

  return (
    <Screen scroll style={styles.content}>
      <ProgressDots current={step} total={4} />

      {step === 0 ? (
        <View style={styles.step}>
          <StepIcon><Confetti color={theme.accent} size={38} weight="duotone" /></StepIcon>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            {fr.onboarding.welcomeTitle}
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>{fr.onboarding.welcomeBody}</Text>
          <View style={styles.actions}>
            <AppButton label={fr.onboarding.start} onPress={() => setStep(1)} />
          </View>
        </View>
      ) : null}

      {step === 1 ? (
        <View style={styles.step}>
          <StepIcon><GlobeHemisphereWest color={theme.accent} size={38} weight="duotone" /></StepIcon>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            {fr.onboarding.countryTitle}
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>{fr.onboarding.countryBody}</Text>
          <View accessibilityRole="radiogroup" style={styles.choices}>
            {countries.map((option) => {
              const selected = country === option.code;
              return (
                <Pressable
                  accessibilityLabel={option.label}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  key={option.code}
                  onPress={() => setCountry(option.code)}
                  style={({ pressed }) => [styles.choice, {
                    backgroundColor: selected ? theme.accentSoft : theme.surface,
                    borderColor: selected ? theme.accent : theme.border,
                    borderRadius: theme.radii.control,
                    opacity: pressed ? 0.82 : 1,
                  }]}>
                  <View style={[styles.radio, { borderColor: selected ? theme.accent : theme.border }]}>
                    {selected ? <View style={[styles.radioCenter, { backgroundColor: theme.accent }]} /> : null}
                  </View>
                  <Text style={[styles.choiceText, { color: theme.text }]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.actions}>
            <AppButton label={fr.common.continue} onPress={() => setStep(2)} />
            <AppButton label={fr.onboarding.back} onPress={() => setStep(0)} variant="quiet" />
          </View>
        </View>
      ) : null}

      {step === 2 ? (
        <View style={styles.step}>
          <StepIcon><AddressBook color={theme.accent} size={38} weight="duotone" /></StepIcon>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            {fr.onboarding.contactsStepTitle}
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>{fr.onboarding.contactsStepBody}</Text>
          {contactState === 'granted' ? (
            <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: theme.success }]}>
              {fr.onboarding.contactsGranted}
            </Text>
          ) : null}
          {contactState === 'denied' ? (
            <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: theme.textMuted }]}>
              {fr.onboarding.contactsDenied}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {contactState === 'idle' || contactState === 'requesting' ? (
              <>
                <AppButton
                  disabled={contactState === 'requesting'}
                  label={fr.onboarding.allowContacts}
                  onPress={() => void requestContacts()}
                />
                <AppButton
                  label={fr.onboarding.continueWithoutContacts}
                  onPress={advanceWithoutContacts}
                  variant="quiet"
                />
              </>
            ) : (
              <AppButton label={fr.common.continue} onPress={() => setStep(3)} />
            )}
            <AppButton label={fr.onboarding.back} onPress={() => setStep(1)} variant="quiet" />
          </View>
        </View>
      ) : null}

      {step === 3 ? (
        <View style={styles.step}>
          <StepIcon><CloudCheck color={theme.accent} size={38} weight="duotone" /></StepIcon>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            {fr.onboarding.backupStepTitle}
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>{fr.onboarding.backupStepBody}</Text>
          {error ? (
            <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
              {fr.onboarding.saveError}
            </Text>
          ) : null}
          {recovery?.kind === 'restored' ? (
            <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: theme.success }]}>
              {fr.onboarding.backupRestored}
            </Text>
          ) : null}
          {recovery?.kind === 'local_conflict' ? (
            <Text accessibilityRole="alert" style={[styles.feedback, { color: theme.danger }]}>
              {fr.onboarding.backupConflict}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <AppButton
              disabled={submitting}
              label={fr.onboarding.continueWithGoogle}
              onPress={() => void connectGoogle()}
            />
            <AppButton
              disabled={submitting}
              label={fr.onboarding.configureBackupLater}
              onPress={() => void finish()}
              variant="quiet"
            />
            <AppButton label={fr.onboarding.back} onPress={() => setStep(2)} variant="quiet" />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

function StepIcon({ children }: { children: React.ReactNode }) {
  const theme = useAppTheme();
  return <View style={[styles.icon, { backgroundColor: theme.accentSoft }]}>{children}</View>;
}

const styles = StyleSheet.create({
  actions: { gap: 10, marginTop: 'auto', paddingTop: 28 },
  body: { fontSize: 18, lineHeight: 27, maxWidth: 520 },
  choice: { alignItems: 'center', borderWidth: 2, flexDirection: 'row', gap: 14, minHeight: 64, padding: 14 },
  choiceText: { flex: 1, fontSize: 17, fontWeight: '700' },
  choices: { gap: 10 },
  content: { gap: 30 },
  feedback: { fontSize: 16, fontWeight: '700', lineHeight: 23 },
  icon: { alignItems: 'center', borderRadius: 22, height: 72, justifyContent: 'center', width: 72 },
  radio: { alignItems: 'center', borderRadius: 12, borderWidth: 2, height: 24, justifyContent: 'center', width: 24 },
  radioCenter: { borderRadius: 6, height: 12, width: 12 },
  step: { flex: 1, gap: 18 },
  title: { fontSize: 34, fontWeight: '900', letterSpacing: -0.8, lineHeight: 39, maxWidth: 620 },
});
