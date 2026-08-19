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
  accentSoft: string;
  successSoft: string;
  dangerSoft: string;
  shadow: string;
  radii: { control: 14; panel: 22 };
  controlHeight: 56;
};

const lightTheme: AppTheme = {
  background: '#F4F7F5', surface: '#FFFFFF', surfaceMuted: '#E9EFEC', text: '#17201C', textMuted: '#58645E',
  accent: '#087A55', onAccent: '#FFFFFF', success: '#087A55', warning: '#9A5B00', danger: '#B42335', border: '#D5DED9',
  accentSoft: '#DDF3E9', successSoft: '#DDF3E9', dangerSoft: '#FBE5E8', shadow: '#173D2D',
  radii: { control: 14, panel: 22 }, controlHeight: 56,
};

const darkTheme: AppTheme = {
  background: '#111714', surface: '#1A231F', surfaceMuted: '#26312C', text: '#F1F6F3', textMuted: '#AAB8B0',
  accent: '#69D6AA', onAccent: '#092C1E', success: '#69D6AA', warning: '#F1B765', danger: '#FF91A0', border: '#35443D',
  accentSoft: '#203F33', successSoft: '#203F33', dangerSoft: '#48252C', shadow: '#000000',
  radii: { control: 14, panel: 22 }, controlHeight: 56,
};

export function useAppTheme(): AppTheme {
  const colorScheme = useColorScheme();
  return colorScheme === 'dark' ? darkTheme : lightTheme;
}
