import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

export function HomeSkeleton() {
  const theme = useAppTheme();

  return (
    <Screen style={styles.list}>
      <Text style={{ color: theme.text }}>{fr.home.loading}</Text>
      <View
        accessibilityLabel={fr.home.loading}
        style={[styles.skeleton, { backgroundColor: theme.surfaceMuted }]}
      />
      <View
        accessibilityLabel={fr.home.loading}
        style={[styles.skeleton, { backgroundColor: theme.surfaceMuted }]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  skeleton: { borderRadius: 16, height: 132 },
});
