import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamLogo } from '@/components/TeamLogo';
import { standings } from '@/engine/season';
import { addRun } from '@/state/runHistory';
import { getSettings } from '@/state/settings';
import { startSpectate } from '@/state/spectate';
import {
  getCurrentRun,
  markRecorded,
  prepareWorldsWatch,
  simWorldsSeries,
  worldsSimSeries,
  worldsSeriesRecap,
  startWorlds,
  startWorldsSeries,
  useCurrentRun,
  worldsSkipGame,
  worldsSkipStage,
} from '@/state/currentRun';
import type { SeriesRecap } from '@/engine/recap';
import { hasSeriesRecap, showRecap } from '@/state/recapView';
import { colors } from '@/theme/colors';
import { ROLES, STAGE_LABELS } from '@/types/run';

const STAGE_TITLE = { 'play-ins': 'Play-Ins', swiss: 'Swiss Stage', knockout: 'Knockout Stage', done: 'Worlds complete' } as const;

// Worlds hub: always the next match of the tournament, whoever plays it. Nothing is skipped
// unless you skip it.
export default function WorldsScreen() {
  const router = useRouter();
  const openRecap = (r: SeriesRecap | undefined) => {
    if (hasSeriesRecap(r)) {
      showRecap(r, '/play/worlds');
      router.push('/play/series-recap');
    }
  };
  const simOthersSeries = () => {
    const row = worldsSimSeries();
    const now = getCurrentRun();
    if (row && now) openRecap(worldsSeriesRecap(now, row));
  };
  const run = useCurrentRun();
  const recorded = useRef(false);

  useEffect(() => {
    if (run && !run.worlds) startWorlds();
  }, [run]);

  const w = run?.worlds;
  const finish = w?.finish;

  // The run ends with Worlds: it is written to history once.
  useEffect(() => {
    if (!run || !w || !finish || run.recorded || recorded.current) return;
    recorded.current = true;
    const me = standings(run.season).find((r) => r.team === 0);
    markRecorded();
    void addRun({
      id: String(Date.now()),
      date: new Date().toISOString(),
      region: run.region,
      players: run.roster,
      seasonWins: me?.seriesWins ?? 0,
      seasonLosses: me?.seriesLosses ?? 0,
      endStage: finish,
    });
  }, [run, w, finish]);

  if (!run || !w) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Getting Worlds ready…</Text>
      </View>
    );
  }

  const m = w.next;
  const inSeries = !!run.series;
  const footer = (
    <View style={styles.row}>
      <AppButton variant="secondary" label="STANDINGS" style={styles.flex} onPress={() => router.push('/play/standings')} />
      <AppButton variant="secondary" label={'SAVE\nRUN'} style={styles.flex} onPress={() => router.replace('/')} />
    </View>
  );

  if (!m) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.title}>World Championship</Text>
        <View style={styles.card}>
          <Text style={styles.cardLabel}>YOUR RESULT</Text>
          <Text style={styles.title}>{finish ? STAGE_LABELS[finish] : 'Worlds complete'}</Text>
          <Text style={styles.muted}>
            {w.champion === 0 ? 'Your roster lifted the trophy.' : `${w.champion !== undefined ? w.teams[w.champion].name : 'Someone'} won Worlds.`}
          </Text>
          <AppButton label="HOME" onPress={() => router.replace('/')} />
        </View>
        <AppButton variant="secondary" label="STANDINGS" onPress={() => router.push('/play/standings')} />
      </ScrollView>
    );
  }

  // The player's team is always on the left.
  const [ta, tb] = m.user && m.teams[1] === 0 ? [m.teams[1], m.teams[0]] : m.teams;
  const flipped = ta !== m.teams[0];
  const live = w.live;
  const playedOrder = live ? live.order.slice(0, live.played) : [];
  const scoreOf = (side: 'a' | 'b') => playedOrder.filter((x) => x === side).length;
  const [scoreA, scoreB] = m.user
    ? [inSeries ? (flipped ? run.series?.oppWins : run.series?.userWins) ?? 0 : 0, inSeries ? (flipped ? run.series?.userWins : run.series?.oppWins) ?? 0 : 0]
    : [scoreOf('a'), scoreOf('b')];
  const gameNo = m.user ? (run.series ? run.series.history.length + 1 : 1) : (live?.played ?? 0) + 1;

  const playUser = async () => {
    if (!getCurrentRun()?.series) startWorldsSeries((await getSettings()).fearless);
    const game = getCurrentRun()?.series?.game;
    router.push(game?.match ? '/play/match' : '/play/draft');
  };
  const watch = () => {
    const prep = prepareWorldsWatch();
    if (!prep) return;
    startSpectate(prep.worlds, prep.row, prep.gameIndex, true);
    router.push('/play/specdraft');
  };

  const teamCol = (idx: number, score: number) => {
    const t = w.teams[idx];
    return (
      <View key={idx} style={[styles.col, idx === 0 && styles.colMe]}>
        <View style={styles.teamHead}>
          <TeamLogo team={t} size={30} />
          <Text style={styles.teamName} numberOfLines={2} adjustsFontSizeToFit>
            {t.name}
          </Text>
        </View>
        <Text style={styles.bigScore}>{score}</Text>
        {ROLES.map((r) => {
          const p = t.players.find((x) => x.role === r);
          return (
            <View key={r} style={styles.player}>
              <LaneIcon role={r} size={18} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.playerName}>
                {p?.handle} <Text style={styles.yr}>'{String(p?.year).slice(2)}</Text>
              </Text>
            </View>
          );
        })}
      </View>
    );
  };

  const last = w.last;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>{STAGE_TITLE[w.stage]}</Text>
        <Text style={styles.muted}>
          {m.label} · Best of {m.bestOf}
          {m.user || live ? ` · Game ${Math.min(gameNo, m.bestOf)}` : ''}
        </Text>
      </View>

      <View style={styles.teams}>
        {teamCol(ta, scoreA)}
        {teamCol(tb, scoreB)}
      </View>

      {m.user ? (
        <View style={styles.actions}>
          <AppButton label={inSeries ? 'RESUME SERIES' : 'PLAY SERIES'} onPress={() => void playUser()} />
          {!inSeries ? <AppButton variant="secondary" label="SIM SERIES" onPress={() => openRecap(simWorldsSeries())} /> : null}
        </View>
      ) : (
        <View style={styles.actions}>
          <AppButton label="WATCH" onPress={watch} />
          <AppButton variant="secondary" label="SIM SERIES" onPress={simOthersSeries} />
          <AppButton variant="secondary" label="SKIP GAME" onPress={worldsSkipGame} />
          <AppButton variant="secondary" label={`SKIP ${STAGE_TITLE[w.stage].toUpperCase().replace(' STAGE', '')}`} onPress={worldsSkipStage} />
        </View>
      )}

      {last ? (
        <Text style={styles.muted} numberOfLines={2}>
          Last: {w.teams[last.winsA > last.winsB ? last.a : last.b].name} won {Math.max(last.winsA, last.winsB)}-
          {Math.min(last.winsA, last.winsB)}
        </Text>
      ) : null}
      {w.userOut ? <Text style={styles.muted}>You're out. Keep watching, or skip ahead.</Text> : null}

      {footer}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, gap: 14 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  title: { fontSize: 24, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardLabel: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  teams: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 6 },
  colMe: { borderColor: colors.accent },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamName: { flex: 1, fontSize: 17, fontWeight: 'bold' },
  bigScore: { fontSize: 36, fontWeight: 'bold', color: colors.accent, textAlign: 'center' },
  player: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playerName: { flexShrink: 1, fontSize: 15 },
  yr: { fontSize: 12, color: colors.textMuted },
  actions: { gap: 10 },
});
