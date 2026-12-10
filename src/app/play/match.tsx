import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import { DrakeRow } from '@/components/DrakeIcon';
import { BUFF_SEC, type DrakeKind, formatClock, formatGold, goldBreakdown, teamGold, type MatchEvent, type PlayerLine } from '@/engine/matchSim';
import { finishGame, getCurrentRun, hubFor, oppTeam, useCurrentRun, worldsGameWatched } from '@/state/currentRun';
import { clearSpectate, startSpectate, useSpectate } from '@/state/spectate';
import { MatchMap, type MapLabel } from '@/components/MatchMap';
import { beatsUpTo, buildMapTimeline, iconsAt } from '@/engine/mapTimeline';
import { getSettings, type ViewerSpeed } from '@/state/settings';
import { colors } from '@/theme/colors';
import { SIDE_COLOR } from '@/theme/sides';
import { ROLES } from '@/types/run';
import type { Side } from '@/types/season';

const NEUTRAL_DOT = '#8A93A6';

/** The moment shown for a tapped event: just after it, so its flash is visible and its turret is down. */
const mapT = (t: number, match: { durationSec: number }) => Math.min(match.durationSec, t + 0.3 * (match.durationSec / 90));

const OBJECTIVE_ROWS: [keyof ReturnType<typeof zeroCounts>, string][] = [
  ['towers', 'TOWERS'],
  ['inhibs', 'INHIBITORS'],
  ['grubs', 'VOID GRUBS'],
  ['dragons', 'DRAKES'],
  ['heralds', 'HERALD'],
  ['barons', 'BARON'],
  ['elders', 'ELDER'],
];
const zeroCounts = () => ({ kills: 0, towers: 0, inhibs: 0, dragons: 0, grubs: 0, heralds: 0, barons: 0, elders: 0 });
const foe = (s: Side): Side => (s === 'blue' ? 'red' : 'blue');

const TICK_MS = 200; // real time per tick
// Every game plays out in the same real time, whatever its length: 90 seconds at 1x, 45 at 2x.
const VIEW_SECONDS: Record<ViewerSpeed, number> = { 1: 90, 2: 45 };

// Match viewer, then recap. The result was decided when the draft ended; the
// viewer replays a timeline built to agree with it.
export default function MatchScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const spec = useSpectate();
  const game = run?.series?.game;
  const match = spec ? spec.match : game?.match;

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

  // Watching the next game of a spectated series starts the viewer over.
  const specToken = spec?.token;
  useEffect(() => {
    if (!specToken) return;
    setT(0);
    setPaused(false);
    setPhase('show');
  }, [specToken]);

  useEffect(() => {
    if (phase !== 'show' || !match || paused) return;
    const id = setInterval(() => {
      setT((prev) => {
        const next = prev + match.durationSec / ((VIEW_SECONDS[speed] * 1000) / TICK_MS);
        if (next >= match.durationSec) {
          clearInterval(id);
          return match.durationSec;
        }
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [phase, speed, match, paused]);

  const { width: winWidth } = useWindowDimensions();
  const mapPx = Math.min(winWidth - 32, 560);
  const [fullTimeline, setFullTimeline] = useState(false);
  // Recap: tapping a timeline row shows that moment on the map.
  const [focusT, setFocusT] = useState<number | null>(null);
  const recapScroll = useRef<ScrollViewInstance>(null);
  const recapMapY = useRef(0);
  const mapTimeline = useMemo(() => (match ? buildMapTimeline(match) : undefined), [match]);
  const mapLabels = useMemo(() => {
    const out: Record<string, MapLabel> = {};
    if (!match) return out;
    for (const l of match.lines) {
      out[`${l.side}-${l.role}`] = { champion: l.champion };
    }
    return out;
  }, [match]);
  const mapIcons = useMemo(() => (match && mapTimeline ? iconsAt(mapTimeline, match, Math.min(t, match.durationSec)) : []), [match, mapTimeline, t]);

  const finished = !!match && t >= match.durationSec;
  const shown: MatchEvent[] = useMemo(() => (match ? match.events.filter((e) => e.t <= t) : []), [match, t]);
  const score = useMemo(() => {
    const zero = () => ({ kills: 0, towers: 0, inhibs: 0, dragons: 0, grubs: 0, heralds: 0, barons: 0, elders: 0 });
    const s = { blue: zero(), red: zero() };
    for (const e of shown) {
      if (!e.side) continue;
      const c = s[e.side];
      if (e.kind === 'kill' || e.kind === 'firstblood') c.kills++;
      else if (e.kind === 'tower') c.towers++;
      else if (e.kind === 'inhibitor') c.inhibs++;
      else if (e.kind === 'dragon') c.dragons++;
      else if (e.kind === 'grubs') c.grubs++;
      else if (e.kind === 'herald') c.heralds++;
      else if (e.kind === 'baron') c.barons++;
      else if (e.kind === 'elder') c.elders++;
    }
    return s;
  }, [shown]);

  // Drakes taken so far per side, in order (older saved games have no kind, so they fall back to a number).
  const drakesOf = (events: MatchEvent[], s: Side): DrakeKind[] =>
    events.filter((e) => e.kind === 'dragon' && e.side === s && e.drake).map((e) => e.drake as DrakeKind);
  const hasDrakeKinds = !match || match.events.every((e) => e.kind !== 'dragon' || !!e.drake);

  const activeBuffs = (s: Side) => {
    const out: string[] = [];
    for (const e of shown) {
      if (e.side !== s) continue;
      const len = e.kind === 'baron' ? BUFF_SEC.baron : e.kind === 'elder' ? BUFF_SEC.elder : e.kind === 'herald' ? BUFF_SEC.herald : 0;
      const left = Math.ceil(e.t + len - t);
      if (len && left > 0) out.push(`${e.kind === 'baron' ? 'BARON' : e.kind === 'elder' ? 'ELDER' : 'HERALD'} ${formatClock(left)}`);
    }
    return out;
  };

  if (!match || (!spec && (!run || !game || !run.series))) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>No game to show.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }

  const live = spec ? undefined : { game: game!, series: run!.series! };
  const opp = live ? oppTeam(run!, live.series) : undefined;
  const side: Side = spec ? spec.aSide : (live as NonNullable<typeof live>).game.side;
  const userWon = match.winner === side;
  const need = live ? Math.ceil(live.series.bestOf / 2) : 1;
  const afterUser = live ? live.series.userWins + (userWon ? 1 : 0) : (spec as NonNullable<typeof spec>).scoreA;
  const afterOpp = live ? live.series.oppWins + (userWon ? 0 : 1) : (spec as NonNullable<typeof spec>).scoreB;
  const seriesOver = live ? afterUser >= need || afterOpp >= need : (spec as NonNullable<typeof spec>).gameNumber >= (spec as NonNullable<typeof spec>).gameCount;
  const oppName = opp?.name ?? '';
  const names: Record<Side, string> = spec
    ? { blue: spec.names.blue.toUpperCase(), red: spec.names.red.toUpperCase() }
    : {
        blue: side === 'blue' ? 'YOU' : oppName.toUpperCase(),
        red: side === 'red' ? 'YOU' : oppName.toUpperCase(),
      };

  const hub = live ? hubFor(live.series.context) : '/play/worlds';
  const leaveSpectate = () => {
    clearSpectate();
    router.back();
  };
  const watchNext = () => {
    const w = getCurrentRun()?.worlds;
    if (spec && w) {
      startSpectate(w, spec.row, spec.gameIndex + 1);
      router.replace('/play/specdraft');
    }
  };
  const continueFollow = () => {
    if (!spec) return;
    worldsGameWatched(spec.gameNumber);
    clearSpectate();
    router.dismissTo('/play/worlds');
  };
  const next = (simRest = false) => {
    const result = finishGame(simRest);
    if (result === 'next-game') router.replace('/play/draft');
    else router.dismissTo(hub);
  };

  const goldDiff = teamGold(match, 'blue', t) - teamGold(match, 'red', t);
  const leadSide: Side | null = Math.abs(goldDiff) < 100 ? null : goldDiff > 0 ? 'blue' : 'red';
  const leadAmount = Math.abs(goldDiff);

  const sideCol = (s: Side) => (
    <View key={s} style={styles.boardSide}>
      <Text style={[styles.boardName, { color: SIDE_COLOR[s] }]} numberOfLines={1} adjustsFontSizeToFit>
        {names[s]}
      </Text>
      <Text style={[styles.boardKills, { color: SIDE_COLOR[s] }]}>{score[s].kills}</Text>
      <Text style={styles.gold}>{formatGold(teamGold(match, s, t))}</Text>
      {activeBuffs(s).map((b) => (
        <Text key={b} style={styles.buff}>
          {b}
        </Text>
      ))}
    </View>
  );

  if (phase === 'show') {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.board}>
          <Text style={styles.clock}>{formatClock(Math.min(t, match.durationSec))}</Text>
          <View style={styles.boardRow}>
            {sideCol('blue')}
            <View style={styles.leadBox}>
              <Text style={styles.leadLabel}>GOLD</Text>
              {leadSide ? (
                <Text style={[styles.leadVal, { color: SIDE_COLOR[leadSide] }]}>
                  {leadSide === 'blue' ? '◀ ' : ''}
                  {formatGold(leadAmount)}
                  {leadSide === 'red' ? ' ▶' : ''}
                </Text>
              ) : (
                <Text style={[styles.leadVal, { color: colors.textMuted }]}>EVEN</Text>
              )}
            </View>
            {sideCol('red')}
          </View>
          <View style={styles.objGrid}>
            {OBJECTIVE_ROWS.map(([key, label]) => (
              <View key={key} style={styles.objRow}>
                {key === 'dragons' && hasDrakeKinds ? (
                  <DrakeRow kinds={drakesOf(shown, 'blue')} align="left" />
                ) : (
                  <Text style={[styles.objVal, { color: score.blue[key] ? SIDE_COLOR.blue : colors.textMuted }]}>{score.blue[key]}</Text>
                )}
                <Text style={styles.objLabel}>{label}</Text>
                {key === 'dragons' && hasDrakeKinds ? (
                  <DrakeRow kinds={drakesOf(shown, 'red')} align="right" />
                ) : (
                  <Text style={[styles.objVal, { color: score.red[key] ? SIDE_COLOR.red : colors.textMuted, textAlign: 'right' }]}>
                    {score.red[key]}
                  </Text>
                )}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.controls}>
          {([1, 2] as ViewerSpeed[]).map((v) => (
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
          {!finished ? (
            <Pressable onPress={() => setPhase('recap')} style={styles.skip}>
              <Text style={styles.skipText}>SKIP TO RECAP</Text>
            </Pressable>
          ) : null}
        </View>

        {finished ? (
          <AppButton label="VIEW RECAP" onPress={() => setPhase('recap')} />
        ) : null}

        {mapTimeline ? (
          <MatchMap icons={mapIcons} timeline={mapTimeline} match={match} t={t} labels={mapLabels} px={mapPx} durationMs={TICK_MS * 1.1} />
        ) : null}

        <View style={styles.feed}>
          {beatsUpTo(mapTimeline as NonNullable<typeof mapTimeline>, t).length === 0 ? <Text style={styles.muted}>Laning phase…</Text> : null}
          {beatsUpTo(mapTimeline as NonNullable<typeof mapTimeline>, t)
            .slice(-3)
            .reverse()
            .map((b, i) => (
              <View key={`${b.t}-${b.kind}-${i}`} style={[styles.event, i > 0 && { opacity: 0.6 }]}>
                <Text style={styles.eventTime}>{formatClock(b.t)}</Text>
                <View style={[styles.dot, { backgroundColor: b.side ? SIDE_COLOR[b.side] : NEUTRAL_DOT }]} />
                <Text style={[styles.eventText, b.kind === 'nexus' && { fontWeight: 'bold' }]}>{b.text}</Text>
              </View>
            ))}
        </View>
      </ScrollView>
    );
  }

  const lineOf = (s: Side, r: (typeof ROLES)[number]) => match.lines.find((x) => x.side === s && x.role === r) as PlayerLine;
  const foeSide: Side = side === 'blue' ? 'red' : 'blue';
  const order: Side[] = [side, foeSide]; // YOU first, then the other squad
  const goldOf = (s: Side) => teamGold(match, s, match.durationSec);
  const elders = (s: Side) => match.events.filter((e) => e.kind === 'elder' && e.side === s).length;
  const hasPlayerGold = match.lines.every((l) => l.gold !== undefined);

  const statRows: { label: string; you: ReactNode; them: ReactNode }[] = [
    { label: 'KILLS', you: `${match.totals[side].kills}`, them: `${match.totals[foeSide].kills}` },
    { label: 'GOLD', you: formatGold(goldOf(side)), them: formatGold(goldOf(foeSide)) },
    { label: 'TOWERS', you: `${match.totals[side].towers}`, them: `${match.totals[foeSide].towers}` },
    {
      label: 'DRAKES',
      you: hasDrakeKinds ? <DrakeRow kinds={drakesOf(match.events, side)} align="left" /> : `${match.totals[side].dragons}`,
      them: hasDrakeKinds ? <DrakeRow kinds={drakesOf(match.events, foeSide)} align="right" /> : `${match.totals[foeSide].dragons}`,
    },
    { label: 'BARON', you: `${match.totals[side].barons}`, them: `${match.totals[foeSide].barons}` },
    { label: 'ELDER', you: `${elders(side)}`, them: `${elders(foeSide)}` },
  ];

  const table = (s: Side) => {
    const lines = ROLES.map((r) => lineOf(s, r));
    const sum = (f: (l: PlayerLine) => number) => lines.reduce((a, l) => a + f(l), 0);
    const g = goldBreakdown(match, s);
    return (
      <View style={styles.tableBox}>
        <Text style={[styles.boardName, { color: SIDE_COLOR[s] }]} numberOfLines={1}>
          {names[s]} · {s.toUpperCase()} SIDE · {match.winner === s ? 'WIN' : 'LOSS'}
        </Text>
        <View style={styles.lineRow}>
          <View style={{ width: 34 }} />
          <View style={{ flex: 1 }} />
          <Text style={[styles.colHead, styles.colKda]}>K/D/A</Text>
          {hasPlayerGold ? <Text style={[styles.colHead, styles.colCs]}>CS</Text> : null}
          {hasPlayerGold ? <Text style={[styles.colHead, styles.colGold]}>GOLD</Text> : null}
        </View>
        {lines.map((l) => (
          <View key={l.role} style={styles.lineRow}>
            <ChampionIcon champion={l.champion} size={34} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.lineName}>
                {l.handle}
              </Text>
              <Text numberOfLines={1} style={styles.muted}>
                {l.champion}
              </Text>
            </View>
            <Text style={[styles.kda, styles.colKda]}>
              {l.kills}/{l.deaths}/{l.assists}
            </Text>
            {hasPlayerGold ? <Text style={[styles.kda, styles.colCs]}>{l.cs}</Text> : null}
            {hasPlayerGold ? <Text style={[styles.kda, styles.colGold]}>{formatGold(l.gold as number)}</Text> : null}
          </View>
        ))}
        <View style={[styles.lineRow, styles.totalRow]}>
          <Text style={[styles.lineName, { flex: 1 }]}>TEAM</Text>
          <Text style={[styles.kda, styles.colKda]}>
            {sum((l) => l.kills)}/{sum((l) => l.deaths)}/{sum((l) => l.assists)}
          </Text>
          {hasPlayerGold ? <Text style={[styles.kda, styles.colCs]}>{sum((l) => l.cs ?? 0)}</Text> : null}
          <Text style={[styles.kda, styles.colGold, { color: colors.accent }]}>{formatGold(g.total)}</Text>
        </View>
        <Text style={styles.muted}>
          Gold: start and passive {formatGold(g.start)} · farm {formatGold(g.farm)} · kills {formatGold(g.kills)} · towers and
          inhibitors {formatGold(g.structures)} · objectives {formatGold(g.objectives)}
        </Text>
      </View>
    );
  };

  const mvp = match.lines
    .filter((l) => l.side === match.winner)
    .sort((a, b) => (b.kills + b.assists) / (b.deaths + 1) - (a.kills + a.assists) / (a.deaths + 1))[0];

  return (
    <ScrollView ref={recapScroll} style={styles.screen} contentContainerStyle={styles.content}>
      {spec ? (
        <>
          <Text style={[styles.result, { color: SIDE_COLOR[match.winner] }]} numberOfLines={2} adjustsFontSizeToFit>
            {names[match.winner]} WIN
          </Text>
          <Text style={styles.muted}>
            {spec.label} · Game {spec.gameNumber} of {spec.gameCount}
          </Text>
        </>
      ) : (
        <>
          <Text style={[styles.result, { color: userWon ? colors.accent : colors.danger }]}>{userWon ? 'VICTORY' : 'DEFEAT'}</Text>
          <Text style={styles.muted}>
            Your draft gave you a {Math.round(((live as NonNullable<typeof live>).game.winChance ?? 0.5) * 100)}% chance to win this game.
          </Text>
        </>
      )}

      <View style={styles.statBox}>
        <Text style={styles.statTime}>GAME TIME {formatClock(match.durationSec)}</Text>
        <View style={styles.statRow}>
          <Text style={[styles.statWho, { color: SIDE_COLOR[side] }]} numberOfLines={1}>
            {spec ? (side === 'blue' ? 'BLUE SIDE' : 'RED SIDE') : 'YOU'}
          </Text>
          <View style={{ flex: 1 }} />
          <Text style={[styles.statWho, { color: SIDE_COLOR[foeSide], textAlign: 'right' }]} numberOfLines={1}>
            {spec ? (foeSide === 'blue' ? 'BLUE SIDE' : 'RED SIDE') : 'OPPONENT'}
          </Text>
        </View>
        {statRows.map((r) => (
          <View key={r.label} style={styles.statRow}>
            {typeof r.you === 'string' ? <Text style={styles.statVal}>{r.you}</Text> : r.you}
            <Text style={styles.statLabel}>{r.label}</Text>
            {typeof r.them === 'string' ? <Text style={[styles.statVal, { textAlign: 'right' }]}>{r.them}</Text> : r.them}
          </View>
        ))}
      </View>

      {mvp ? (
        <View style={styles.mvpBox}>
          <ChampionIcon champion={mvp.champion} size={46} />
          <View style={{ flex: 1 }}>
            <Text style={styles.mvpTitle}>PLAYER OF THE GAME</Text>
            <Text style={styles.lineName} numberOfLines={1}>
              {mvp.handle} · {mvp.champion}
            </Text>
            <Text style={styles.muted}>
              {mvp.kills}/{mvp.deaths}/{mvp.assists}
              {mvp.cs !== undefined ? ` · ${mvp.cs} CS · ${formatGold(mvp.gold ?? 0)} gold` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {order.map((s) => (
        <View key={s}>{table(s)}</View>
      ))}

      {mapTimeline ? (
        <>
          <View onLayout={(ev) => (recapMapY.current = ev.nativeEvent.layout.y)}>
            <Text style={styles.sectionTitle}>{focusT === null ? 'END OF GAME' : `MAP AT ${formatClock(focusT)}`}</Text>
            {focusT !== null ? (
              <Pressable onPress={() => setFocusT(null)} style={styles.skip}>
                <Text style={styles.skipText}>BACK TO END OF GAME</Text>
              </Pressable>
            ) : null}
            <MatchMap
              icons={iconsAt(mapTimeline, match, focusT === null ? Math.max(0, match.durationSec - 4) : mapT(focusT, match))}
              timeline={mapTimeline}
              match={match}
              t={focusT === null ? match.durationSec : mapT(focusT, match)}
              labels={mapLabels}
              px={mapPx}
              durationMs={1}
              showFlashes={focusT !== null}
            />
          </View>
        </>
      ) : null}

      <Text style={styles.sectionTitle}>GAME TIMELINE</Text>
      <View style={styles.feed}>
        {!fullTimeline ? (
          <Pressable onPress={() => setFullTimeline(true)} style={styles.skip}>
            <Text style={styles.skipText}>SHOW FULL TIMELINE ({match.events.length} EVENTS)</Text>
          </Pressable>
        ) : null}
        {(fullTimeline ? match.events : []).map((e, i) => (
          <Pressable
            key={`${e.t}-${e.kind}-${i}`}
            onPress={() => {
              setFocusT(e.t);
              recapScroll.current?.scrollTo({ y: Math.max(0, recapMapY.current - 8), animated: true });
            }}
            style={[styles.event, focusT === e.t && { backgroundColor: '#FFFFFF14', borderRadius: 6 }]}
          >
            <Text style={styles.eventTime}>{formatClock(e.t)}</Text>
            <View style={[styles.dot, { backgroundColor: e.side ? SIDE_COLOR[e.side] : NEUTRAL_DOT }]} />
            <Text style={[styles.eventText, e.kind === 'nexus' && { fontWeight: 'bold' }]}>{e.text}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => { setT(0); setPaused(false); setPhase('show'); }} style={styles.skip}>
          <Text style={styles.skipText}>WATCH AGAIN</Text>
        </Pressable>
      </View>

      {spec ? (
        <>
          <Text style={styles.series} numberOfLines={2}>
            {spec.nameA} {spec.scoreA} - {spec.scoreB} {spec.nameB}
          </Text>
          {spec.follow ? (
            <AppButton label="CONTINUE" onPress={continueFollow} />
          ) : (
            <>
              {!seriesOver ? <AppButton label={`WATCH GAME ${spec.gameNumber + 1}`} onPress={watchNext} /> : null}
              <AppButton variant={seriesOver ? 'primary' : 'secondary'} label="BACK TO WORLDS" onPress={leaveSpectate} />
            </>
          )}
        </>
      ) : (
        <>
          <Text style={styles.series}>
            Series: You {afterUser} - {afterOpp} {oppName}
          </Text>
          <AppButton label={seriesOver ? 'FINISH SERIES' : `NEXT GAME (GAME ${(live as NonNullable<typeof live>).series.history.length + 2})`} onPress={() => next(false)} />
          {!seriesOver ? <AppButton variant="secondary" label="SIM REST OF SERIES" onPress={() => next(true)} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { padding: 16, gap: 12 },
  muted: { fontSize: 15, color: colors.textMuted },
  board: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6, alignItems: 'center' },
  clock: { fontSize: 34, fontWeight: 'bold', fontVariant: ['tabular-nums'], textAlign: 'center' },
  boardRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  boardSide: { flex: 1, alignItems: 'center', gap: 2 },
  leadBox: { width: 92, alignItems: 'center', justifyContent: 'center', gap: 2 },
  leadLabel: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1.5, color: colors.textMuted },
  leadVal: { fontSize: 18, fontWeight: 'bold' },
  boardName: { fontSize: 16, fontWeight: 'bold', letterSpacing: 1 },
  gold: { fontSize: 18, fontWeight: 'bold', color: colors.accent },
  buff: { fontSize: 12, fontWeight: 'bold', letterSpacing: 1, color: colors.accent },
  boardKills: { fontSize: 44, fontWeight: 'bold' },
  objGrid: { alignSelf: 'stretch', gap: 2, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  objRow: { flexDirection: 'row', alignItems: 'center' },
  objVal: { flex: 1, fontSize: 17, fontWeight: 'bold' },
  objLabel: { flex: 1, fontSize: 12, letterSpacing: 1.5, color: colors.textMuted, textAlign: 'center' },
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
  kda: { fontSize: 16, fontWeight: 'bold' },
  colHead: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1, color: colors.textMuted },
  colKda: { width: 64, textAlign: 'right' },
  colCs: { width: 38, textAlign: 'right' },
  colGold: { width: 56, textAlign: 'right' },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  statBox: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 4 },
  statTime: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.textMuted, textAlign: 'center' },
  statRow: { flexDirection: 'row', alignItems: 'center' },
  statWho: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1, flex: 1 },
  statVal: { flex: 1, fontSize: 18, fontWeight: 'bold' },
  statLabel: { flex: 1, fontSize: 12, letterSpacing: 1.5, color: colors.textMuted, textAlign: 'center' },
  mvpBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, padding: 10 },
  mvpTitle: { fontSize: 12, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  series: { fontSize: 20, fontWeight: 'bold', textAlign: 'center' },
});
