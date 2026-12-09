import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { REGIONS } from '@/data/regions';
import { Text } from '@/components/AppText';
import { describeRun, listSavedRuns, openRun, type CurrentRun } from '@/state/currentRun';
import { getRuns } from '@/state/runHistory';
import { colors } from '@/theme/colors';
import { STAGE_LABELS, type RunRecord } from '@/types/run';

export default function HomeScreen() {
  const router = useRouter();
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [saved, setSaved] = useState<CurrentRun[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void listSavedRuns().then((all) => {
        if (active) setSaved(all);
      });
      getRuns().then((all) => {
        if (active) setRuns(all.slice(0, 3));
      });
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <SafeAreaView style={styles.screen}>
      {/* Placeholder background: abstract lanes. Replace with original art. */}
      <View pointerEvents="none" style={styles.lane} />
      <View pointerEvents="none" style={[styles.lane, styles.laneAlt]} />

      <View style={styles.hero}>
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>ROSTER MANIA</Text>
        <Text style={styles.tagline}>Draft a roster. Win Worlds.</Text>
      </View>

      <View style={styles.buttons}>
        {saved.map((run, i) => (
          <View key={run.region} style={styles.savedBlock}>
            <AppButton
              label={`CONTINUE ${REGIONS.find((r) => r.id === run.region)?.league ?? run.region}`}
              variant={i === 0 ? 'primary' : 'secondary'}
              onPress={() => {
                openRun(run);
                router.push('/play/season');
              }}
            />
            <Text style={styles.savedLine}>{describeRun(run)}</Text>
          </View>
        ))}
        <AppButton
          label={saved.length ? 'START ANOTHER RUN' : 'PLAY'}
          variant={saved.length ? 'secondary' : 'primary'}
          onPress={() => router.push('/play/map')}
        />
      </View>

      <View style={styles.history}>
        <Text style={styles.sectionTitle}>RECENT RUNS</Text>
        {runs.length === 0 ? (
          <Text style={styles.muted}>No runs yet. Pick a region and start one.</Text>
        ) : (
          runs.map((run) => (
            <View key={run.id} style={styles.runRow}>
              <Text style={styles.runStage}>{STAGE_LABELS[run.endStage]}</Text>
              <Text style={styles.muted}>
                {run.region} · {run.seasonWins}-{run.seasonLosses}
              </Text>
            </View>
          ))
        )}
      </View>

      <Text style={styles.footer} onPress={() => router.push('/about')}>
        About & FAQ
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, justifyContent: 'space-between' },
  lane: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    left: '48%',
    width: 2,
    backgroundColor: colors.border,
    transform: [{ rotate: '35deg' }],
    opacity: 0.6,
  },
  savedBlock: { gap: 4 },
  savedLine: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: -4 },
  laneAlt: { left: '30%', transform: [{ rotate: '-20deg' }], opacity: 0.35 },
  hero: { alignItems: 'center', marginTop: 56 },
  title: { fontSize: 44, fontWeight: 'bold', letterSpacing: 3, color: colors.accent, textAlign: 'center' },
  tagline: { fontSize: 20, color: colors.textMuted, marginTop: 4 },
  buttons: { gap: 12 },
  history: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', letterSpacing: 2, color: colors.textMuted },
  runRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  runStage: { fontSize: 18, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
  footer: { textAlign: 'center', color: colors.textMuted, fontSize: 16, paddingVertical: 12 },
});
