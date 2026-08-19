import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/tokens';

interface ProgressDotsProps {
  current: number;
  total: number;
}

export function ProgressDots({ current, total }: ProgressDotsProps) {
  const theme = useAppTheme();
  return (
    <View
      accessibilityLabel={`Étape ${current + 1} sur ${total}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current + 1 }}
      style={styles.container}>
      <View style={styles.dots}>
        {Array.from({ length: total }, (_, index) => (
          <View
            key={index}
            style={[styles.dot, {
              backgroundColor: index <= current ? theme.accent : theme.surfaceMuted,
              width: index === current ? 28 : 8,
            }]}
          />
        ))}
      </View>
      <Text style={[styles.text, { color: theme.textMuted }]}>
        {current + 1} sur {total}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  dot: { borderRadius: 4, height: 8 },
  dots: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  text: { fontSize: 14, fontWeight: '700' },
});
