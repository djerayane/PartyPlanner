import { Stack } from 'expo-router';

import { fr } from '@/copy/fr';

export default function RootLayout() {
  return <Stack screenOptions={{ headerTitle: fr.navigation.events }} />;
}
