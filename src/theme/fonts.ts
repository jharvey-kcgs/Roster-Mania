// Rajdhani (Google Fonts, SIL Open Font License) — the same family League
// Base uses. Headers/titles use Bold, body text uses Regular.
//
// Native headers (React Navigation / Expo Router) don't go through AppText,
// so `headerTitleStyle` must be applied in every navigator's screenOptions
// or its headers silently stay on the system font.
export const fontFiles = {
  'Rajdhani-Regular': require('../../assets/fonts/Rajdhani-Regular.ttf'),
  'Rajdhani-Bold': require('../../assets/fonts/Rajdhani-Bold.ttf'),
};

export const fonts = {
  regular: 'Rajdhani-Regular',
  bold: 'Rajdhani-Bold',
} as const;

export const headerTitleStyle = { fontFamily: fonts.bold };
