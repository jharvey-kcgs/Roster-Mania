import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';
import type { SeasonTeam } from '@/types/season';

// Small team logo (or gold monogram) for lists and tables.
export function TeamLogo({ team, size = 28 }: { team: Pick<SeasonTeam, 'name' | 'logo' | 'logoOnLight' | 'isUser'>; size?: number }) {
  if (team.isUser) {
    return (
      <View style={[styles.mono, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.monoText, { fontSize: size * 0.45 }]}>YOU</Text>
      </View>
    );
  }
  if (team.logo) {
    return (
      <View
        style={[
          { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
          team.logoOnLight && { borderRadius: size / 2, backgroundColor: '#EAF0FF' },
        ]}
      >
        <Image
          source={team.logo}
          resizeMode="contain"
          style={team.logoOnLight ? { width: size * 0.75, height: size * 0.75 } : { width: size, height: size }}
        />
      </View>
    );
  }
  const letters = team.name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const initials = (letters.length > 1 ? letters[0][0] + letters[1][0] : (letters[0] ?? '?').slice(0, 2)).toUpperCase();
  return (
    <View style={[styles.mono, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.monoText, { fontSize: size * 0.45 }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mono: { borderWidth: 1.5, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  monoText: { color: colors.accent, fontWeight: 'bold' },
});
