import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { deleteAllSavedRuns } from '@/state/currentRun';
import { clearRuns } from '@/state/runHistory';
import { DEFAULT_SETTINGS, getSettings, updateSettings, type Settings, type ViewerSpeed } from '@/state/settings';
import { colors } from '@/theme/colors';

const SPEEDS: ViewerSpeed[] = [1, 2, 4];

export default function SettingsScreen() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useFocusEffect(
    useCallback(() => {
      getSettings().then(setSettings);
    }, []),
  );

  const change = async (patch: Partial<Settings>) => {
    setSettings(await updateSettings(patch));
  };

  const confirmClear = () => {
    Alert.alert('Clear history?', 'This clears the Recent Runs list on Home. Runs you have in progress are not touched. It can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => void clearRuns() },
    ]);
  };

  const confirmDeleteRuns = () => {
    Alert.alert(
      'Delete all saved runs?',
      'This deletes every run in progress, in every region. Your Recent Runs list is not touched. It can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteAllSavedRuns() },
      ],
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.label}>Match viewer speed</Text>
        <View style={styles.speedRow}>
          {SPEEDS.map((speed) => {
            const selected = settings.viewerSpeed === speed;
            return (
              <Pressable
                key={speed}
                onPress={() => change({ viewerSpeed: speed })}
                style={[styles.speed, selected && styles.speedSelected]}
              >
                <Text style={[styles.speedText, selected && { color: colors.accentText }]}>{speed}x</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>Always skip the match viewer</Text>
            <Text style={styles.help}>Go straight to the recap after each draft.</Text>
          </View>
          <Switch
            value={settings.alwaysSkipViewer}
            onValueChange={(value) => change({ alwaysSkipViewer: value })}
          />
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>Draft hints</Text>
            <Text style={styles.help}>Show champion comfort badges for your players during the draft.</Text>
          </View>
          <Switch value={settings.draftHints} onValueChange={(value) => change({ draftHints: value })} />
        </View>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>Fearless draft</Text>
            <Text style={styles.help}>
              A champion played in one game of a series can't be picked again by either side for the rest of that series.
            </Text>
          </View>
          <Switch value={settings.fearless} onValueChange={(value) => change({ fearless: value })} />
        </View>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>Rating hints</Text>
            <Text style={styles.help}>
              Show a tier (S to D) next to each player while you draft your roster. Off by default: ratings
              are revealed when your roster is complete.
            </Text>
          </View>
          <Switch value={settings.ratingHints} onValueChange={(value) => change({ ratingHints: value })} />
        </View>
      </View>

      <AppButton label="About & FAQ" variant="secondary" onPress={() => router.push('/about')} />
      <AppButton label="Clear run history" variant="secondary" onPress={confirmClear} />
      <AppButton label="Delete all saved runs" variant="secondary" onPress={confirmDeleteRuns} />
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
    gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1 },
  label: { fontSize: 20, fontWeight: 'bold' },
  help: { fontSize: 16, color: colors.textMuted },
  speedRow: { flexDirection: 'row', gap: 8 },
  speed: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  speedSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  speedText: { fontSize: 18, fontWeight: 'bold' },
});
