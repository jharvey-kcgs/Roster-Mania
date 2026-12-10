import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import { formatClock, formatGold, type PlayerLine } from '@/engine/matchSim';
import { playerOfGame, playerOfSeries, type GameSummary, type SeriesRecap } from '@/engine/recap';
import { useRecapView } from '@/state/recapView';
import { colors } from '@/theme/colors';
import { SIDE_COLOR } from '@/theme/sides';
import { ROLES } from '@/types/run';
import type { Side } from '@/types/season';

const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');
const ROLE_LABEL = { top: 'TOP', jungle: 'JUNGLE', mid: 'MID', adc: 'ADC', support: 'SUPPORT' } as const;

function GameCard({ g, n, recap, watch }: { g: GameSummary; n: number; recap: SeriesRecap; watch?: (gameIndex: number) => void }) {
  const [open, setOpen] = useState(false);
  const nameOf = (s: Side) => (s === g.aSide ? recap.nameA : recap.nameB);
  const potg = playerOfGame(g);
  const lines = (s: Side) => ROLES.map((r) => g.lines.find((l) => l.side === s && l.role === r) as PlayerLine);
  const table = (s: Side) => (
    <View key={s} style={styles.table}>
      <Text style={[styles.tableTitle, { color: SIDE_COLOR[s] }]} numberOfLines={1}>
        {nameOf(s).toUpperCase()} · {s.toUpperCase()} · {g.winner === s ? 'WIN' : 'LOSS'}
      </Text>
      {lines(s).map((l) => (
        <View key={l.role} style={styles.lineRow}>
          <ChampionIcon champion={l.champion} size={30} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.lineName}>
              {l.handle}
            </Text>
            <Text numberOfLines={1} style={styles.muted}>
              {l.champion}
            </Text>
          </View>
          <Text style={styles.kda}>
            {l.kills}/{l.deaths}/{l.assists}
          </Text>
          {l.cs !== undefined ? <Text style={[styles.kda, { width: 38, textAlign: 'right' }]}>{l.cs}</Text> : null}
          {l.gold !== undefined ? <Text style={[styles.kda, { width: 54, textAlign: 'right', color: colors.accent }]}>{formatGold(l.gold)}</Text> : null}
        </View>
      ))}
    </View>
  );
  return (
    <Pressable onPress={() => setOpen((o) => !o)} style={styles.gameCard}>
      <View style={styles.gameHead}>
        <Text style={styles.gameNo}>GAME {n}</Text>
        <Text style={[styles.gameWin, { color: SIDE_COLOR[g.winner] }]} numberOfLines={1}>
          {nameOf(g.winner)} wins
        </Text>
        <Text style={styles.muted}>{formatClock(g.durationSec)}</Text>
        <Text style={styles.chev}>{open ? '▲' : '▼'}</Text>
      </View>
      <View style={styles.potgRow}>
        <ChampionIcon champion={potg.champion} size={34} />
        <View style={{ flex: 1 }}>
          <Text style={styles.potgLabel}>PLAYER OF THE GAME</Text>
          <Text numberOfLines={1} style={styles.lineName}>
            {potg.handle} · {potg.champion}
          </Text>
        </View>
        <Text style={styles.kda}>
          {potg.kills}/{potg.deaths}/{potg.assists}
        </Text>
      </View>
      <Text style={styles.muted}>
        Kills {g.totals.blue.kills}-{g.totals.red.kills} (blue-red) · Towers {g.totals.blue.towers}-{g.totals.red.towers}
      </Text>
      {watch ? (
        <Pressable onPress={() => watch(n - 1)} style={styles.watchBtn}>
          <Text style={styles.watchText}>WATCH GAME {n}</Text>
        </Pressable>
      ) : null}
      {open ? (
        <View style={{ gap: 10, marginTop: 6 }}>
          {table(g.winner)}
          {table(foe(g.winner))}
        </View>
      ) : null}
    </Pressable>
  );
}

// Series Recap: every game of a series, the Player of each game and the Player of the Series.
export default function SeriesRecapScreen() {
  const router = useRouter();
  const view = useRecapView();
  if (!view) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>No series to show.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }
  const { recap, returnTo, watch } = view;
  const star = playerOfSeries(recap);
  const winner = recap.scoreA > recap.scoreB ? recap.nameA : recap.nameB;
  const done = () => (returnTo ? router.dismissTo(returnTo as never) : router.back());
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.kicker}>
        {recap.label.toUpperCase()} · BEST OF {recap.bestOf ?? recap.games.length}
      </Text>
      <View style={styles.scoreRow}>
        <Text style={[styles.team, recap.scoreA > recap.scoreB && { color: colors.accent }]} numberOfLines={2}>
          {recap.nameA}
        </Text>
        <Text style={styles.score}>
          {recap.scoreA} - {recap.scoreB}
        </Text>
        <Text style={[styles.team, { textAlign: 'right' }, recap.scoreB > recap.scoreA && { color: colors.accent }]} numberOfLines={2}>
          {recap.nameB}
        </Text>
      </View>

      {star ? (
        <View style={styles.starBox}>
          <Text style={styles.starTitle}>PLAYER OF THE SERIES · {winner.toUpperCase()}</Text>
          <Text style={styles.starName}>
            {star.handle} <Text style={styles.muted}>({ROLE_LABEL[star.role]})</Text>
          </Text>
          <Text style={styles.muted}>Judged on the {star.games.length} {star.games.length === 1 ? 'game' : 'games'} {winner} won</Text>
          {star.games.map((x) => (
            <View key={x.game} style={styles.starGame}>
              <Text style={styles.starGameNo}>G{x.game}</Text>
              <ChampionIcon champion={x.line.champion} size={34} />
              <Text style={[styles.lineName, { flex: 1 }]} numberOfLines={1}>
                {x.line.champion}
              </Text>
              {x.potg ? <Text style={styles.potgBadge}>POTG</Text> : null}
              <Text style={styles.kda}>
                {x.line.kills}/{x.line.deaths}/{x.line.assists}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.section}>ALL GAMES · TAP FOR THE FULL BOX SCORE</Text>
      {recap.games.map((g, i) => (
        <GameCard key={i} g={g} n={i + 1} recap={recap} watch={watch} />
      ))}
      <AppButton label="CONTINUE" onPress={done} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { padding: 16, gap: 12 },
  muted: { fontSize: 14, color: colors.textMuted },
  kicker: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.textMuted, textAlign: 'center' },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  team: { flex: 1, fontSize: 18, fontWeight: 'bold' },
  score: { fontSize: 38, fontWeight: 'bold', letterSpacing: 2 },
  starBox: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, padding: 12, gap: 6 },
  starTitle: { fontSize: 12, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  starName: { fontSize: 24, fontWeight: 'bold' },
  starGame: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  starGameNo: { width: 26, fontSize: 14, fontWeight: 'bold', color: colors.textMuted },
  potgBadge: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1, color: colors.accentText, backgroundColor: colors.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  section: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent, marginTop: 4 },
  gameCard: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 },
  gameHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gameNo: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1 },
  gameWin: { flex: 1, fontSize: 15, fontWeight: 'bold' },
  chev: { fontSize: 12, color: colors.textMuted },
  potgRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  potgLabel: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  watchBtn: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: colors.accent },
  watchText: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1, color: colors.accent },
  table: { gap: 6 },
  tableTitle: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineName: { fontSize: 15, fontWeight: 'bold' },
  kda: { fontSize: 14, fontWeight: 'bold', width: 60, textAlign: 'right' },
});
