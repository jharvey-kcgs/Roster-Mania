import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

import { Text } from '@/components/AppText';
import { REGIONS } from '@/data/regions';
import { colors } from '@/theme/colors';

// Placeholder. The real screen is a world map (react-native-svg) with a slow
// zoom into the chosen region. For now it lists the regions and their rules;
// tapping one starts the roster draft.
export default function MapScreen() {
  const router = useRouter();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>World map coming soon. Tap a region to start your draft.</Text>
      {REGIONS.map((region) => (
        <Pressable
          key={region.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/play/roster', params: { region: region.id } })}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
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
        </Pressable>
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
  pressed: { opacity: 0.8 },
  title: { fontSize: 22, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
});
