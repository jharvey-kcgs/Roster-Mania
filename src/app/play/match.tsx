import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import { formatClock, formatGold, teamGold, type MatchEvent, type PlayerLine } from '@/engine/matchSim';
import { finishGame, useCurrentRun } from '@/state/currentRun';
import { getSettings, type ViewerSpeed } from '@/state/settings';
import { colors } from '@/theme/colors';
import { SIDE_COLOR } from '@/theme/sides';
import { ROLES } from '@/types/run';
import type { Side } from '@/types/season';

const NEUTRAL_DOT = '#8A93A6';
const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

const TICK_MS = 400; // real time per tick at 1x
const TICK_GAME_SECONDS = 30; // game time per tick

// Match viewer, then recap. The result was decided when the draft ended; the
// viewer replays a timeline built to agree with it.
export default function MatchScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const game = run?.series?.game;
  const match = game?.match;

  const [speed, setSpeed] = useState<ViewerSpeed>(1);
  const [t, setT] = useState(0);
  const [phase, setPhase] = useState<'show' | 'recap'>('show');
  const [paused, setPaused] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void getSettings().then((s) => {
      setSpeed(s.viewerSpeed);
      if (s.alwaysSkipViewer) setPhase('recap');
    });
  }, []);

  useEffect(() => {
    if (phase !== 'show' || !match || paused) return;
    const id = setInterval(() => {
      setT((prev) => {
        const next = prev + TICK_GAME_SECONDS;
        if (next >= match.durationSec) {
          clearInterval(id);
          return match.durationSec;
        }
        return next;
      });
    }, TICK_MS / speed);
    return () => clearInterval(id);
  }, [phase, speed, match, paused]);

  const finished = !!match && t >= match.durationSec;
  const shown: MatchEvent[] = useMemo(() => (match ? match.events.filter((e) => e.t <= t) : []), [match, t]);
  const score = useMemo(() => {
    const s = {
      blue: { kills: 0, towers: 0, dragons: 0, barons: 0 },
      red: { kills: 0, towers: 0, dragons: 0, barons: 0 },
    };
    for (const e of shown) {
      if (!e.side) continue;
      if (e.kind === 'kill' || e.kind === 'firstblood') s[e.side].kills++;
      else if (e.kind === 'tower') s[e.side].towers++;
      else if (e.kind === 'dragon') s[e.side].dragons++;
      else if (e.kind === 'baron') s[e.side].barons++;
    }
    return s;
  }, [shown]);

  if (!run || !game || !match || !run.series) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>No game to show.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }

  const opp = run.season.teams[run.series.opponent];
  const side = game.side;
  const userWon = match.winner === side;
  const need = Math.ceil(run.series.bestOf / 2);
  const afterUser = run.series.userWins + (userWon ? 1 : 0);
  const afterOpp = run.series.oppWins + (userWon ? 0 : 1);
  const seriesOver = afterUser >= need || afterOpp >= need;
  const names: Record<Side, string> = {
    blue: side === 'blue' ? 'YOU' : opp.name.toUpperCase(),
    red: side === 'red' ? 'YOU' : opp.name.toUpperCase(),
  };

  const next = () => {
    const result = finishGame();
    if (result === 'next-game') router.replace('/play/draft');
    else router.dismissTo('/play/season');
  };

  if (phase === 'show') {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.board}>
          <Text style={styles.clock}>{formatClock(Math.min(t, match.durationSec))}</Text>
          <View style={styles.boardRow}>
            {(['blue', 'red'] as Side[]).map((s) => (
              <View key={s} style={styles.boardSide}>
                <Text style={[styles.boardName, { color: SIDE_COLOR[s] }]} numberOfLines={1} adjustsFontSizeToFit>
                  {names[s]}
                </Text>
                <Text style={styles.boardKills}>{score[s].kills}</Text>
                <Text style={styles.muted}>
                  Towers {score[s].towers} · Drakes {score[s].dragons} · Baron {score[s].barons}
                </Text>
                <Text style={styles.gold}>
                  {formatGold(teamGold(match, s, t))}
                  {teamGold(match, s, t) > teamGold(match, foe(s), t)
                    ? `  +${formatGold(teamGold(match, s, t) - teamGold(match, foe(s), t))}`
                    : ''}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.controls}>
          {([1, 2, 4] as ViewerSpeed[]).map((v) => (
            <Pressable key={v} onPress={() => setSpeed(v)} style={[styles.speed, speed === v && styles.speedOn]}>
              <Text style={[styles.speedText, speed === v && { color: colors.accentText }]}>{v}x</Text>
            </Pressable>
          ))}
          {!finished ? (
            <Pressable onPress={() => setPaused((p) => !p)} style={[styles.speed, paused && styles.speedOn]}>
              <Text style={[styles.speedText, paused && { color: colors.accentText }]}>{paused ? 'PLAY' : 'PAUSE'}</Text>
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => setPhase('recap')} style={styles.skip}>
            <Text style={styles.skipText}>{finished ? 'VIEW RECAP' : 'SKIP TO RECAP'}</Text>
          </Pressable>
        </View>

        {finished ? (
          <AppButton label="VIEW RECAP" onPress={() => setPhase('recap')} />
        ) : null}

        <View style={styles.feed}>
          {shown.length === 0 ? <Text style={styles.muted}>Laning phase…</Text> : null}
          {[...shown].reverse().map((e, i) => (
            <View key={`${e.t}-${e.kind}-${i}`} style={styles.event}>
              <Text style={styles.eventTime}>{formatClock(e.t)}</Text>
              <View style={[styles.dot, { backgroundColor: e.side ? SIDE_COLOR[e.side] : NEUTRAL_DOT }]} />
              <Text style={[styles.eventText, e.kind === 'nexus' && { fontWeight: 'bold' }]}>{e.text}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  const table = (s: Side) => (
    <View style={styles.tableBox}>
      <Text style={[styles.boardName, { color: SIDE_COLOR[s] }]} numberOfLines={1}>
        {names[s]} {match.winner === s ? '· WIN' : ''}
      </Text>
      {ROLES.map((r) => {
        const l = match.lines.find((x) => x.side === s && x.role === r) as PlayerLine;
        return (
          <View key={r} style={styles.lineRow}>
            <ChampionIcon champion={l.champion} size={34} />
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
          </View>
        );
      })}
    </View>
  );

  const mvp = match.lines
    .filter((l) => l.side === match.winner)
    .sort((a, b) => (b.kills + b.assists) / (b.deaths + 1) - (a.kills + a.assists) / (a.deaths + 1))[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={[styles.result, { color: userWon ? colors.accent : colors.danger }]}>{userWon ? 'VICTORY' : 'DEFEAT'}</Text>
      <Text style={styles.muted}>
        {formatClock(match.durationSec)} · Kills {match.totals.blue.kills}-{match.totals.red.kills} · Towers{' '}
        {match.totals.blue.towers}-{match.totals.red.towers} · Gold{' '}
        {formatGold(teamGold(match, 'blue', match.durationSec))}-{formatGold(teamGold(match, 'red', match.durationSec))}
      </Text>
      <Text style={styles.muted}>
        Your draft gave you a {Math.round((game.winChance ?? 0.5) * 100)}% chance to win this game.
        {mvp ? ` Player of the game: ${mvp.handle} (${mvp.champion}).` : ''}
      </Text>

      {table(side)}
      {table(side === 'blue' ? 'red' : 'blue')}

      <Text style={styles.sectionTitle}>GAME TIMELINE</Text>
      <View style={styles.feed}>
        {match.events.map((e, i) => (
          <View key={`${e.t}-${e.kind}-${i}`} style={styles.event}>
            <Text style={styles.eventTime}>{formatClock(e.t)}</Text>
            <View style={[styles.dot, { backgroundColor: e.side ? SIDE_COLOR[e.side] : NEUTRAL_DOT }]} />
            <Text style={[styles.eventText, e.kind === 'nexus' && { fontWeight: 'bold' }]}>{e.text}</Text>
          </View>
        ))}
        <Pressable onPress={() => { setT(0); setPaused(false); setPhase('show'); }} style={styles.skip}>
          <Text style={styles.skipText}>WATCH AGAIN</Text>
        </Pressable>
      </View>

      <Text style={styles.series}>
        Series: You {afterUser} - {afterOpp} {opp.name}
      </Text>
      <AppButton label={seriesOver ? 'FINISH SERIES' : `NEXT GAME (GAME ${run.series.history.length + 2})`} onPress={next} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { padding: 16, gap: 12 },
  muted: { fontSize: 15, color: colors.textMuted },
  board: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6, alignItems: 'center' },
  clock: { fontSize: 34, fontWeight: 'bold' },
  boardRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  boardSide: { flex: 1, alignItems: 'center', gap: 2 },
  boardName: { fontSize: 16, fontWeight: 'bold', letterSpacing: 1 },
  gold: { fontSize: 18, fontWeight: 'bold', color: colors.accent },
  boardKills: { fontSize: 44, fontWeight: 'bold' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  speed: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  speedOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  speedText: { fontSize: 16, fontWeight: 'bold' },
  skip: { paddingVertical: 8, paddingHorizontal: 14 },
  skipText: { fontSize: 15, fontWeight: 'bold', color: colors.accent },
  feed: { gap: 8 },
  event: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eventTime: { width: 44, fontSize: 15, color: colors.textMuted },
  dot: { width: 10, height: 10, borderRadius: 5 },
  eventText: { flex: 1, fontSize: 16 },
  result: { fontSize: 40, fontWeight: 'bold', letterSpacing: 3 },
  tableBox: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineName: { fontSize: 17, fontWeight: 'bold' },
  kda: { fontSize: 17, fontWeight: 'bold' },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  series: { fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
});
