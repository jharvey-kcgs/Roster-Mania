import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { CHAMPION_ICONS } from '@/data/championIcons';
import { colors } from '@/theme/colors';

// Champion portrait (bundled Data Dragon square icon), or a monogram when the
// icon hasn't been downloaded yet.
export function ChampionIcon({ champion, size = 40 }: { champion?: string; size?: number }) {
  const source = champion ? CHAMPION_ICONS[champion] : undefined;
  const radius = Math.round(size * 0.18);
  if (source) {
    return <Image source={source} accessibilityLabel={champion} style={{ width: size, height: size, borderRadius: radius }} />;
  }
  return (
    <View style={[styles.mono, { width: size, height: size, borderRadius: radius }]}>
      <Text style={[styles.monoText, { fontSize: size * 0.4 }]}>{champion ? champion.slice(0, 2) : '?'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mono: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  monoText: { color: colors.textMuted, fontWeight: 'bold' },
});
