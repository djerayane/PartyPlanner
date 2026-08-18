import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

const INVITATION_TOKENS = ['{eventName}', '{entryNumber}', '{partySize}'] as const;

interface MessageEditorProps {
  initialBlockExplanation: string;
  initialInvitation: string;
}

function MessageEditor({ initialBlockExplanation, initialInvitation }: MessageEditorProps) {
  const services = useAppServices();
  const theme = useAppTheme();
  const [invitation, setInvitation] = useState(initialInvitation);
  const [blockExplanation, setBlockExplanation] = useState(initialBlockExplanation);
  const [missingTokens, setMissingTokens] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    if (!services.repository || saving) return;
    const missing = INVITATION_TOKENS.filter((token) => !invitation.includes(token));
    setMissingTokens([...missing]);
    setSaved(false);
    setSaveError(false);
    if (missing.length > 0) return;

    setSaving(true);
    try {
      await services.updateSettings({
        invitationMessageTemplate: invitation,
        blockExplanationMessageTemplate: blockExplanation,
      });
      setSaved(true);
      refreshAppData();
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll style={styles.content}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Messages</Text>
      <View style={styles.section}>
        <AppTextField
          label="Message d'invitation"
          multiline
          onChangeText={(value) => {
            setInvitation(value);
            setSaved(false);
          }}
          style={styles.multiline}
          textAlignVertical="top"
          value={invitation}
        />
        <Text style={{ color: theme.textMuted }}>
          Jetons requis : {'{eventName}'}, {'{entryNumber}'} et {'{partySize}'}.
        </Text>
        {missingTokens.map((token) => (
          <Text accessibilityRole="alert" key={token} style={{ color: theme.danger }}>Ajoutez le jeton {token}.</Text>
        ))}
        <AppButton
          label="Rétablir le texte par défaut"
          onPress={() => {
            setInvitation(fr.onboarding.defaultInvitationTemplate);
            setMissingTokens([]);
            setSaved(false);
          }}
        />
      </View>
      <View style={styles.section}>
        <AppTextField
          label="Explication facultative de blocage"
          multiline
          onChangeText={(value) => {
            setBlockExplanation(value);
            setSaved(false);
          }}
          style={styles.multiline}
          textAlignVertical="top"
          value={blockExplanation}
        />
        <AppButton
          label="Rétablir le texte par défaut"
          onPress={() => {
            setBlockExplanation(fr.onboarding.defaultBlockExplanationTemplate);
            setSaved(false);
          }}
        />
      </View>
      {saved ? <Text accessibilityLiveRegion="polite" style={{ color: theme.success }}>Messages enregistrés.</Text> : null}
      {saveError ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Impossible d’enregistrer les messages.</Text> : null}
      <AppButton disabled={saving} label="Enregistrer les messages" onPress={() => void save()} />
    </Screen>
  );
}

export default function MessageSettingsScreen() {
  const services = useAppServices();
  const theme = useAppTheme();

  if (services.status === 'loading' || !services.settings) {
    return <Screen><Text style={{ color: theme.text }}>Chargement en cours</Text></Screen>;
  }

  return (
    <MessageEditor
      initialBlockExplanation={services.settings.blockExplanationMessageTemplate}
      initialInvitation={services.settings.invitationMessageTemplate}
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: 22 },
  multiline: { minHeight: 128, paddingTop: 14 },
  section: { gap: 10 },
  title: { fontSize: 26, fontWeight: '800' },
});
