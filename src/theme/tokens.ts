import { useColorScheme } from 'react-native';

export type AppTheme = {
  background: string;
  surface: string;
  surfaceMuted: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  success: string;
  warning: string;
  danger: string;
  border: string;
  radii: { control: 12; panel: 16 };
  controlHeight: 48;
};

const lightTheme: AppTheme = {
  background: '#F7F7FB', surface: '#FFFFFF', surfaceMuted: '#EFEFF5', text: '#17171C', textMuted: '#6B6B76',
  accent: '#5B3FD1', onAccent: '#FFFFFF', success: '#1B8A5A', warning: '#A86000', danger: '#C52C3D', border: '#D8D8E0',
  radii: { control: 12, panel: 16 }, controlHeight: 48,
};

const darkTheme: AppTheme = {
  background: '#121217', surface: '#1E1E26', surfaceMuted: '#292933', text: '#F6F6FA', textMuted: '#B7B7C2',
  accent: '#B6A5FF', onAccent: '#26156E', success: '#67D6A5', warning: '#F5B971', danger: '#FF8996', border: '#3A3A46',
  radii: { control: 12, panel: 16 }, controlHeight: 48,
};

export function useAppTheme(): AppTheme {
  const colorScheme = useColorScheme();
  return colorScheme === 'dark' ? darkTheme : lightTheme;
}
