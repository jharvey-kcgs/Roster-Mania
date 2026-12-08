// Dark-only for v1 (userInterfaceStyle is 'dark' in app.config.js).
// Original palette — nothing here is taken from Riot's UI.
export const colors = {
  bg: '#0B0F1A',
  surface: '#141B2D',
  surfaceAlt: '#1C2540',
  border: '#2A3556',
  text: '#EAF0FF',
  textMuted: '#8C97B2',
  accent: '#E0B04A',
  accentText: '#0B0F1A',
  danger: '#E5604D',

  // Team card (dark teal panel with a muted gold frame)
  card: {
    bg: '#0A1D2B',
    border: '#9B8447',
    divider: '#27414F',
    text: '#CBD8DF',
    muted: '#4E6B7A',
  },
} as const;
