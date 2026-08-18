import { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import type { EventRecord, RegistrationRecord } from '@/domain/types';
import {
  buildInvitationQrPayload,
  formatInvitationPartySize,
} from '@/sharing/invitation';

interface InvitationCardProps {
  event: EventRecord;
  registration: RegistrationRecord;
}

export const InvitationCard = forwardRef<View, InvitationCardProps>(
  function InvitationCard({ event, registration }, ref) {
    const partySize = formatInvitationPartySize(registration);
    return (
      <View
        accessible
        accessibilityLabel={`Invitation pour ${event.name}. Entrée n° ${registration.entryNumber}. ${partySize}. Code QR.`}
        accessibilityRole="image"
        collapsable={false}
        ref={ref}
        style={styles.card}>
        <Text style={styles.eyebrow}>PARTYPLANNER</Text>
        <Text style={styles.eventName}>{event.name}</Text>
        <View style={styles.qrPanel}>
          <QRCode
            backgroundColor="#FFFFFF"
            color="#17171C"
            quietZone={8}
            size={184}
            value={buildInvitationQrPayload(registration)}
          />
        </View>
        <Text style={styles.entryNumber}>Entrée n° {registration.entryNumber}</Text>
        <Text style={styles.partySize}>{partySize}</Text>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#D8D8E0',
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
    paddingHorizontal: 28,
    paddingVertical: 32,
    maxWidth: 320,
    width: '100%',
  },
  eyebrow: {
    color: '#5B3FD1',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  eventName: {
    color: '#17171C',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  qrPanel: {
    backgroundColor: '#FFFFFF',
    padding: 8,
  },
  entryNumber: {
    color: '#17171C',
    fontSize: 22,
    fontWeight: '800',
  },
  partySize: {
    color: '#6B6B76',
    fontSize: 17,
    fontWeight: '600',
  },
});
