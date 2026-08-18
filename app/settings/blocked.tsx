import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppTextField } from '@/components/AppTextField';
import { LoadingSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { createExpoContactDirectory } from '@/contacts/contactDirectory';
import { normalizePhone, type CountryCode } from '@/domain/phone';
import type { BlockedPhoneRecord } from '@/domain/types';
import { fr } from '@/copy/fr';
import { refreshAppData, useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

function displayPhone(phone: string, country: CountryCode): string {
  const normalized = normalizePhone(phone, country);
  return normalized.kind === 'valid' ? normalized.display : phone;
}

export default function BlockedPhonesScreen() {
  const services = useAppServices();
  const theme = useAppTheme();
  const requestRef = useRef(0);
  const [blocks, setBlocks] = useState<BlockedPhoneRecord[]>([]);
  const [contactNames, setContactNames] = useState<Record<string, string | null>>({});
  const [editingPhone, setEditingPhone] = useState<string | null>(null);
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'load' | 'update' | null>(null);
  const [saving, setSaving] = useState(false);
  const defaultCountry = (services.settings?.defaultCountry ?? 'FR') as CountryCode;
  const contactsEnabled = services.settings?.contactLookupEnabled ?? false;
  const directory = useMemo(
    () => createExpoContactDirectory(defaultCountry),
    [defaultCountry],
  );

  const load = useCallback(async () => {
    if (!services.repository) return;
    const request = ++requestRef.current;
    const repository = services.repository;
    try {
      directory.refresh();
      const loadedBlocks = await repository.listBlocks();
      const names = contactsEnabled
        ? await Promise.all(loadedBlocks.map((block) => directory.resolveByPhone(block.phoneE164)))
        : loadedBlocks.map(() => null);
      if (request !== requestRef.current) return;
      setBlocks(loadedBlocks);
      setContactNames(Object.fromEntries(
        loadedBlocks.map((block, index) => [block.phoneE164, names[index]]),
      ));
      setError(null);
    } catch {
      if (request === requestRef.current) setError('load');
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [contactsEnabled, directory, services.repository]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]));

  const startEditing = (block: BlockedPhoneRecord) => {
    setEditingPhone(block.phoneE164);
    setExplanation(block.explanation ?? '');
  };

  const save = async () => {
    const block = blocks.find((entry) => entry.phoneE164 === editingPhone);
    if (!block || !services.repository || saving) return;
    setSaving(true);
    try {
      const updated = await services.repository.updateBlockExplanation(
        block.phoneE164,
        explanation.trim() || null,
      );
      setBlocks((current) => current.map((entry) => (
        entry.phoneE164 === block.phoneE164 ? updated : entry
      )));
      setError(null);
      setEditingPhone(null);
      refreshAppData();
    } catch {
      setError('update');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (phoneE164: string) => {
    if (!services.repository) return;
    try {
      await services.repository.removeBlock(phoneE164);
      setBlocks((current) => current.filter((block) => block.phoneE164 !== phoneE164));
      setError(null);
      refreshAppData();
    } catch {
      setError('update');
    }
  };

  const confirmRemove = (phoneE164: string) => {
    Alert.alert(
      'Débloquer ce numéro ?',
      'Ce numéro pourra de nouveau être inscrit sans autorisation spéciale.',
      [
        { text: 'Garder le blocage', style: 'cancel' },
        { text: 'Débloquer', style: 'destructive', onPress: () => void remove(phoneE164) },
      ],
    );
  };

  if (services.status === 'loading' || loading) {
    return <LoadingSkeleton label={fr.common.loadingBlockedPhones} variant="list" />;
  }

  if (error === 'load') {
    return (
      <Screen style={styles.centered}>
        <StatePanel role="alert" title="Impossible de charger les numéros bloqués.">
          <AppButton label={fr.common.retry} onPress={() => void load()} />
        </StatePanel>
      </Screen>
    );
  }

  return (
    <Screen scroll style={styles.content}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Numéros bloqués</Text>
      {error === 'update' ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Impossible de mettre à jour la liste.</Text> : null}
      {blocks.length === 0 ? (
        <Text style={{ color: theme.textMuted }}>Aucun numéro bloqué.</Text>
      ) : blocks.map((block) => {
        const phone = displayPhone(block.phoneE164, defaultCountry);
        const contactName = contactNames[block.phoneE164];
        const editLabel = contactName ?? phone;
        const isEditing = editingPhone === block.phoneE164;
        return (
          <View key={block.phoneE164} style={[styles.card, {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: theme.radii.panel,
          }]}>
            {contactName ? <Text style={[styles.name, { color: theme.text }]}>{contactName}</Text> : null}
            <Text selectable style={{ color: contactName ? theme.textMuted : theme.text }}>{phone}</Text>
            {isEditing ? (
              <>
                <AppTextField
                  label={`Explication pour ${phone}`}
                  multiline
                  onChangeText={setExplanation}
                  style={styles.multiline}
                  textAlignVertical="top"
                  value={explanation}
                />
                <AppButton
                  disabled={saving}
                  label="Enregistrer les modifications"
                  onPress={() => void save()}
                />
              </>
            ) : (
              <>
                <Text style={{ color: theme.textMuted }}>
                  {block.explanation ?? 'Aucune explication'}
                </Text>
                <AppButton
                  accessibilityLabel={`Modifier l'explication de ${editLabel}`}
                  label="Modifier l'explication"
                  onPress={() => startEditing(block)}
                />
              </>
            )}
            <AppButton
              accessibilityLabel={`Débloquer ${phone}`}
              label="Débloquer"
              onPress={() => confirmRemove(block.phoneE164)}
            />
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, gap: 10, padding: 16 },
  centered: { justifyContent: 'center' },
  content: { gap: 16 },
  multiline: { minHeight: 96, paddingTop: 14 },
  name: { fontSize: 17, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '800' },
});
