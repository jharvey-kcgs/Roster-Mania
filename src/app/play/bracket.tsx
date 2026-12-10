import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Text } from '@/components/AppText';
import { BracketView } from '@/components/BracketView';
import type { MatchDef, MatchResultRecord } from '@/engine/playoffs';
import { playoffSeriesRecap, useCurrentRun } from '@/state/currentRun';
import { showRecap } from '@/state/recapView';
import { colors } from '@/theme/colors';

// The regional playoff bracket: upper on top, lower below. Tap a finished series for its Series Recap.
export default function BracketScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  if (!run?.playoffs) return <View style={styles.screen} />;
  const po = run.playoffs;
  const open = (def: MatchDef, rec: MatchResultRecord) => {
    const recap = playoffSeriesRecap(run, def.id, def.label, rec.a, rec.b);
    if (!recap) return;
    showRecap(recap, '/play/bracket');
    router.push('/play/series-recap');
  };
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardLabel}>PLAYOFFS · BEST OF 5 · DOUBLE ELIMINATION</Text>
        <Text style={styles.muted}>Upper bracket on top, lower below. Tap a finished series for its recap. Scroll sideways.</Text>
        <BracketView state={po} name={(i) => run.season.teams[i].name} onOpen={open} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  muted: { fontSize: 14, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardLabel: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
});
