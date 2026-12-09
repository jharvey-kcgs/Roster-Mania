import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { describeRun, restoreRun, useCurrentRun } from '@/state/currentRun';
import { getRuns } from '@/state/runHistory';
import { colors } from '@/theme/colors';
import { STAGE_LABELS, type RunRecord } from '@/types/run';

export default function HomeScreen() {
  const router = useRouter();
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const savedRun = useCurrentRun();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void restoreRun();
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
        {savedRun ? (
          <>
            <AppButton label="CONTINUE RUN" onPress={() => router.push('/play/season')} />
            <Text style={styles.savedLine}>{describeRun(savedRun)}</Text>
          </>
        ) : null}
        <AppButton
          label={savedRun ? 'NEW RUN' : 'PLAY'}
          variant={savedRun ? 'secondary' : 'primary'}
          onPress={() => {
            if (!savedRun) {
              router.push('/play/map');
              return;
            }
            Alert.alert('Start a new run?', 'Your saved run will be replaced once you draft a new roster.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'New run', onPress: () => router.push('/play/map') },
            ]);
          }}
        />
        <AppButton label="HOW TO PLAY" variant="secondary" onPress={() => router.push('/howto')} />
        <AppButton label="SETTINGS" variant="secondary" onPress={() => router.push('/settings')} />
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
