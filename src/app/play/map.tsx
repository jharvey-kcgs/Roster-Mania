import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { REGIONS } from '@/data/regions';
import { colors } from '@/theme/colors';
import { ROLES, ROLE_LABELS } from '@/types/run';

// Placeholder. The real screen is a world map (react-native-svg) with a slow
// zoom into the chosen region. For now it lists the regions and their rules
// so the config in src/data/regions.ts can be checked on a device.
export default function MapScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Your five</Text>
        <View style={styles.slots}>
          {ROLES.map((role) => (
            <View key={role} style={styles.slot}>
              <LaneIcon role={role} size={44} dimmed />
              <Text style={styles.muted}>{ROLE_LABELS[role]}</Text>
            </View>
          ))}
        </View>
      </View>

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
  slots: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  slot: { alignItems: 'center', gap: 2 },
  muted: { fontSize: 16, color: colors.textMuted },
});
