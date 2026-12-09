import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { REGIONS } from '@/data/regions';
import { rosterOverall } from '@/engine/ratings';
import { describeRun, listSavedRuns, openRun, runRecap, type CurrentRun } from '@/state/currentRun';
import { colors } from '@/theme/colors';

// Continue Run: one card per saved run (one per region), with a short recap.
export default function ContinueScreen() {
  const router = useRouter();
  const [runs, setRuns] = useState<CurrentRun[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void listSavedRuns().then((all) => {
        if (active) setRuns(all);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {runs && runs.length === 0 ? <Text style={styles.muted}>No saved runs. Start one from Home.</Text> : null}
      {runs?.map((run) => {
        const region = REGIONS.find((r) => r.id === run.region);
        return (
          <View key={run.region} style={styles.card}>
            <Text style={styles.title}>
              {region?.league} · {region?.name}
            </Text>
            <Text style={styles.status}>{describeRun(run).split(' · ').slice(1).join(' · ')}</Text>
            {runRecap(run).map((line) => (
              <Text key={line} style={styles.muted}>
                {line}
              </Text>
            ))}
            <Text style={styles.roster} numberOfLines={2}>
              {run.roster.map((p) => `${p.handle} '${String(p.year).slice(2)}`).join(' · ')} · rating {rosterOverall(run.roster)}
            </Text>
            <AppButton
              label={`CONTINUE ${region?.league ?? run.region}`}
              onPress={() => {
                openRun(run);
                router.push(run.worlds ? '/play/worlds' : '/play/season');
              }}
            />
          </View>
        );
      })}
      <Pressable onPress={() => router.replace('/play/map')}>
        <Text style={styles.link}>Start a run in another region</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6 },
  title: { fontSize: 24, fontWeight: 'bold' },
  status: { fontSize: 17, fontWeight: 'bold', color: colors.accent },
  muted: { fontSize: 16, color: colors.textMuted },
  roster: { fontSize: 14, color: colors.textMuted, marginBottom: 4 },
  link: { textAlign: 'center', color: colors.accent, fontSize: 16, paddingVertical: 10 },
});
