import { Stack } from 'expo-router/stack';

import { AppButton } from '@/components/AppButton';
import { Screen } from '@/components/Screen';
import { StatePanel } from '@/components/StatePanel';
import { fr } from '@/copy/fr';
import { AppServicesProvider, useAppServices } from '@/state/appServices';

function RootNavigator() {
  const services = useAppServices();

  if (services.status === 'loading') {
    return <Screen><StatePanel title={fr.common.loading} /></Screen>;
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
