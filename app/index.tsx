import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';

export default function HomeScreen() {
  return <Screen><View style={styles.content}><StatePanel title={fr.home.emptyTitle}><AppButton label={fr.home.createEvent} onPress={() => undefined} /></StatePanel></View></Screen>;
}

const styles = StyleSheet.create({ content: { flex: 1, justifyContent: 'center' } });
