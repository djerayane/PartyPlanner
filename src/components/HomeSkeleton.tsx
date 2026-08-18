import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { fr } from '@/copy/fr';
import { useAppTheme } from '@/theme/tokens';

interface LoadingSkeletonProps {
  label: string;
  variant?: 'detail' | 'form' | 'home' | 'list';
}

const blockHeights = {
  detail: [220, 64, 132],
  form: [72, 72, 72, 52],
  home: [52, 132, 132],
  list: [52, 96, 96],
} as const;

export function LoadingSkeleton({ label, variant = 'list' }: LoadingSkeletonProps) {
  const theme = useAppTheme();

  return (
    <Screen>
      <View
        accessible
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
        accessibilityRole="progressbar"
        style={styles.list}>
        <Text style={{ color: theme.text }}>{label}</Text>
        {blockHeights[variant].map((height, index) => (
          <View
            importantForAccessibility="no-hide-descendants"
            key={`${height}-${index}`}
            style={[styles.skeleton, {
              backgroundColor: theme.surfaceMuted,
              height,
            }]}
            testID="skeleton-block"
          />
        ))}
      </View>
    </Screen>
  );
}

export function HomeSkeleton() {
  return <LoadingSkeleton label={fr.home.loading} variant="home" />;
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  skeleton: { borderRadius: 16 },
});
