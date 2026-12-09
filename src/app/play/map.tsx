import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { REGIONS, type RegionId } from '@/data/regions';
import { MAP_ANCHORS, MAP_HEIGHT, MAP_OTHER_PATH, MAP_REGION_PATHS, MAP_WIDTH } from '@/data/worldMap';
import { listSavedRuns } from '@/state/currentRun';
import { colors } from '@/theme/colors';

// Navy / white / grey palette for the map only.
const MAP = {
  ocean: '#0B1F4B',
  land: '#2E3A5C', // countries that are not playable
  region: '#AEB6C8', // playable region
  selected: '#FFFFFF',
  outline: '#0B1F4B',
} as const;

// World map (bundled SVG paths, src/data/worldMap.ts). Tap a region on the map
// or use the buttons under it, then start the draft.
export default function MapScreen() {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<RegionId | null>(null);
  const selected = REGIONS.find((r) => r.id === selectedId);
  const [savedRegions, setSavedRegions] = useState<RegionId[]>([]);
  useEffect(() => {
    void listSavedRuns().then((all) => setSavedRegions(all.map((r) => r.region)));
  }, []);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>
        Tap a region to see its season, then start your draft. You can have one run going in each region at the same
        time{savedRegions.length ? ' (● = run in progress)' : ''}.
      </Text>

      <View style={styles.mapWrap}>
        <Svg width="100%" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} style={{ aspectRatio: MAP_WIDTH / MAP_HEIGHT }}>
          <Path d={MAP_OTHER_PATH} fill={MAP.land} stroke={MAP.outline} strokeWidth={0.6} />
          {REGIONS.map((r) => (
            <Path
              key={r.id}
              d={MAP_REGION_PATHS[r.id]}
              fill={r.id === selectedId ? MAP.selected : MAP.region}
              stroke={MAP.outline}
              strokeWidth={0.6}
              onPress={() => setSelectedId(r.id)}
            />
          ))}
          {REGIONS.map((r) => {
            const [x, y] = MAP_ANCHORS[r.id];
            const on = r.id === selectedId;
            return (
              <G key={`${r.id}-pin`} onPress={() => setSelectedId(r.id)}>
                <Circle cx={x} cy={y} r={on ? 30 : 26} fill={on ? MAP.ocean : MAP.selected} stroke={MAP.ocean} strokeWidth={3} />
                <SvgText
                  x={x}
                  y={y + 7}
                  fontSize={on ? 19 : 17}
                  fontWeight="bold"
                  textAnchor="middle"
                  fill={on ? MAP.selected : MAP.ocean}
                >
                  {r.league}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      </View>

      <View style={styles.chips}>
        {REGIONS.map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            onPress={() => setSelectedId(r.id)}
            style={[styles.chip, r.id === selectedId && styles.chipOn]}
          >
            <Text style={[styles.chipText, r.id === selectedId && styles.chipTextOn]}>
              {r.league}
              {savedRegions.includes(r.id) ? ' ●' : ''}
            </Text>
          </Pressable>
        ))}
      </View>

      {selected ? (
        <View style={styles.card}>
          <Text style={styles.title}>
            {selected.league} · {selected.name}
          </Text>
          <Text style={styles.muted}>
            {selected.leagueSize} teams · {selected.seriesPerSeason} series · top {selected.playoffTeams} make
            playoffs
          </Text>
          <Text style={styles.muted}>
            {selected.worldsSlots} Worlds slots
            {selected.toPlayIns > 0
              ? `: ${selected.directToSwiss} to Swiss, ${selected.toPlayIns} to Play-Ins`
              : `, all straight to Swiss`}
          </Text>
        </View>
      ) : null}

      <AppButton
        label={selected ? `DRAFT FROM ${selected.league}` : 'PICK A REGION'}
        style={!selected ? styles.disabled : undefined}
        onPress={() => {
          if (!selected) return;
          const go = () => router.push({ pathname: '/play/roster', params: { region: selected.id } });
          if (!savedRegions.includes(selected.id)) return go();
          Alert.alert(
            `Replace your ${selected.league} run?`,
            `You already have a ${selected.league} run in progress. Drafting a new roster here replaces it. Your runs in other regions are not affected.`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Replace', style: 'destructive', onPress: go },
            ],
          );
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  mapWrap: {
    backgroundColor: MAP.ocean,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  chipText: { fontSize: 16, fontWeight: 'bold' },
  chipTextOn: { color: MAP.ocean },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 4,
  },
  disabled: { opacity: 0.4 },
  title: { fontSize: 22, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
});
