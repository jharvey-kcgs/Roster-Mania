import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { REGIONS } from '@/data/regions';
import { colors } from '@/theme/colors';

// Placeholder. The real screen is a world map (react-native-svg) with a slow
// zoom into the chosen region. For now it lists the regions and their rules
// so the config in src/data/regions.ts can be checked on a device.
export default function MapScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>World map coming soon. Regions and season rules:</Text>
      {REGIONS.map((region) => (
        <View key={region.id} style={styles.card}>
          <Text style={styles.title}>
            {region.league} · {region.name}
          </Text>
          <Text style={styles.muted}>
            {region.leagueSize} teams · {region.seriesPerSeason} series · top {region.playoffTeams} make
            playoffs
          </Text>
          <Text style={styles.muted}>
            {region.worldsSlots} Worlds slots: {region.directToSwiss} to Swiss, {region.toPlayIns} to
            Play-Ins
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 4,
  },
  title: { fontSize: 22, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
});
