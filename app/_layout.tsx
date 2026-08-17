import { usePathname, useRouter } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useEffect } from 'react';

import { AppButton } from '@/components/AppButton';
import { HomeSkeleton } from '@/components/HomeSkeleton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import { AppServicesProvider, useAppServices } from '@/state/appServices';

export function RootNavigator() {
  const services = useAppServices();
  const pathname = usePathname();
  const router = useRouter();
  const needsOnboarding = services.status === 'ready' && !services.onboardingComplete;
  const isOnboardingRoute = pathname === '/onboarding';

  useEffect(() => {
    if (needsOnboarding && !isOnboardingRoute) {
      router.replace('/onboarding');
    }
  }, [isOnboardingRoute, needsOnboarding, router]);

  if (services.status === 'loading') {
    return <HomeSkeleton />;
  }
  if (services.status === 'error') {
    return (
      <Screen>
        <StatePanel title={fr.initialization.errorTitle}>
          <AppButton label={fr.common.retry} onPress={services.retryInitialization} />
        </StatePanel>
      </Screen>
    );
  }

  if (needsOnboarding && !isOnboardingRoute) {
    return <HomeSkeleton />;
  }

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: fr.navigation.events }} />
      <Stack.Screen name="onboarding" options={{ title: fr.navigation.onboarding }} />
      <Stack.Screen name="events/new" options={{ title: fr.navigation.newEvent }} />
    </Stack>
  );
}

export default function RootLayout() {
  return <AppServicesProvider><RootNavigator /></AppServicesProvider>;
}
