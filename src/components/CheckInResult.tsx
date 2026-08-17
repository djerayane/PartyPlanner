import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { resolveGuestLabel } from '@/contacts/contactDirectory';
import type { CheckInResult as DomainCheckInResult } from '@/domain/checkIn';
import { useAppTheme } from '@/theme/tokens';

export type PresentedCheckInResult = DomainCheckInResult | {
  kind: 'camera-denied' | 'failure';
};

interface CheckInResultProps {
  actionDisabled?: boolean;
  actionLabel?: string;
  onAction?(): void;
  result: PresentedCheckInResult;
  unknownKind?: 'number' | 'qr';
}

interface ResultPresentation {
  body: string;
  icon: string;
  tone: 'danger' | 'success' | 'warning';
  title: string;
}

function presentation(
  result: PresentedCheckInResult,
  unknownKind: 'number' | 'qr',
): ResultPresentation {
  switch (result.kind) {
    case 'checked-in':
      return {
        body: 'L’arrivée a bien été enregistrée.',
        icon: '✓',
        tone: 'success',
        title: 'Arrivée enregistrée',
      };
    case 'already-checked-in':
      return {
        body: 'Cette invitation a déjà été utilisée. Aucune seconde arrivée n’a été ajoutée.',
        icon: '!',
        tone: 'warning',
        title: 'Déjà arrivé',
      };
    case 'blocked':
      return {
        body: result.explanation
          ? result.explanation
          : 'Ce numéro figure dans la liste des numéros bloqués.',
        icon: '!',
        tone: 'danger',
        title: 'Entrée bloquée',
      };
    case 'unknown':
      return {
        body: unknownKind === 'number'
          ? 'Aucune inscription ne correspond à ce numéro.'
          : 'Ce QR ne correspond à aucune invitation enregistrée.',
        icon: '✕',
        tone: 'danger',
        title: 'Invitation introuvable',
      };
    case 'invalid-qr':
      return {
        body: 'Ce code ne peut pas être lu comme une invitation PartyPlanner.',
        icon: '✕',
        tone: 'danger',
        title: 'QR illisible',
      };
    case 'camera-denied':
      return {
        body: 'L’accès à la caméra n’a pas été accordé. Utilisez le numéro d’entrée.',
        icon: '▣',
        tone: 'warning',
        title: 'Caméra non disponible',
      };
    case 'failure':
      return {
        body: 'Impossible de vérifier cette invitation. Réessayez ou saisissez son numéro.',
        icon: '✕',
        tone: 'danger',
        title: 'Vérification impossible',
      };
    case 'check-in-undone':
      return {
        body: 'L’arrivée a été annulée.',
        icon: '✓',
        tone: 'success',
        title: 'Annulation enregistrée',
      };
  }
}

export function CheckInResult({
  actionDisabled = false,
  actionLabel,
  onAction,
  result,
  unknownKind = 'qr',
}: CheckInResultProps) {
  const theme = useAppTheme();
  const content = presentation(result, unknownKind);
  const toneColor = theme[content.tone];
  const registration = 'registration' in result ? result.registration : null;
  const guest = registration ? resolveGuestLabel(registration, null) : null;
  const partySize = registration ? registration.additionalGuests + 1 : null;

  return (
    <View
      accessibilityLabel={content.title}
      accessibilityRole="summary"
      testID="check-in-result"
      style={[
        styles.panel,
        {
          backgroundColor: theme.surface,
          borderColor: toneColor,
          borderRadius: theme.radii.panel,
        },
      ]}>
      <Text style={[styles.icon, { color: toneColor }]}>
        {content.icon}
      </Text>
      <Text selectable style={[styles.title, { color: toneColor }]}>
        {content.title}
      </Text>
      <Text selectable style={[styles.body, { color: theme.text }]}>
        {content.body}
      </Text>
      {guest && registration && partySize !== null ? (
        <View style={styles.guest}>
          <Text selectable style={[styles.guestName, { color: theme.text }]}>
            {guest.primary}
          </Text>
          <Text selectable style={{ color: theme.text }}>
            Entrée n° {registration.entryNumber}
          </Text>
          <Text selectable style={{ color: theme.text }}>
            {partySize} {partySize === 1 ? 'personne autorisée' : 'personnes autorisées'}
          </Text>
        </View>
      ) : null}
      {result.kind === 'already-checked-in' ? (
        <Text
          accessibilityLabel={`Première arrivée : ${result.checkedInAt}`}
          selectable
          style={{ color: theme.text }}>
          Première arrivée : {new Intl.DateTimeFormat('fr-FR', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(new Date(result.checkedInAt))}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton disabled={actionDisabled} label={actionLabel} onPress={onAction} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 23, textAlign: 'center' },
  guest: { alignItems: 'center', gap: 5 },
  guestName: { fontSize: 19, fontWeight: '700' },
  icon: { fontSize: 34, fontWeight: '900', textAlign: 'center' },
  panel: { alignItems: 'stretch', borderWidth: 2, gap: 12, padding: 20 },
  title: { fontSize: 23, fontWeight: '800', textAlign: 'center' },
});
