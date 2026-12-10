import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamLogo } from '@/components/TeamLogo';
import { REGIONS } from '@/data/regions';
import { isSeasonOver, standings, userPair } from '@/engine/season';
import { nextMatch, participants } from '@/engine/playoffs';
import { addRun } from '@/state/runHistory';
import { getSettings } from '@/state/settings';
import {
  clearRun,
  getCurrentRun,
  isRunEnded,
  markRecorded,
  playerPlacement,
  simNextSeries,
  simPlayoffSeries,
  simRestOfSeason,
  startPlayoffs,
  startPlayoffSeries,
  startSeries,
  useCurrentRun,
} from '@/state/currentRun';
import type { SeriesRecap } from '@/engine/recap';
import { hasSeriesRecap, showRecap } from '@/state/recapView';
import { colors } from '@/theme/colors';
import { ROLES } from '@/types/run';
import { rosterOverall } from '@/engine/ratings';

// Season hub: your record, the next opponent, and the standings.
export default function SeasonScreen() {
  const router = useRouter();
  const openRecap = (r: SeriesRecap | undefined) => {
    if (hasSeriesRecap(r)) {
      showRecap(r, '/play/season');
      router.push('/play/series-recap');
    }
  };
  const run = useCurrentRun();
  const saved = useRef(false);

  const season = run?.season;
  const over = season ? isSeasonOver(season) : false;
  const table = season ? standings(season) : [];
  const region = REGIONS.find((r) => r.id === run?.region);
  const myIndex = table.findIndex((r) => r.team === 0);
  const madePlayoffs = !!region && myIndex >= 0 && myIndex < region.playoffTeams;

  const placement = run ? playerPlacement(run) : undefined;

  // A run that ends here (missed the playoffs, or the bracket is done) is recorded once.
  useEffect(() => {
    if (!run || run.recorded || saved.current || myIndex < 0) return;
    const me = table[myIndex];
    // Qualified runs are recorded when Worlds ends instead.
    let endStage: 'missed-playoffs' | 'lost-playoffs' | undefined;
    if (over && !madePlayoffs) endStage = 'missed-playoffs';
    else if (placement !== undefined && region && placement > region.worldsSlots) endStage = 'lost-playoffs';
    if (!endStage) return;
    saved.current = true;
    markRecorded();
    void addRun({
      id: String(Date.now()),
      date: new Date().toISOString(),
      region: run.region,
      players: run.roster,
      seasonWins: me.seriesWins,
      seasonLosses: me.seriesLosses,
      endStage,
    });
  }, [run, over, madePlayoffs, table, myIndex, placement, region]);

  if (!run || !season || !region) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>No run in progress.</Text>
        <AppButton label="HOME" onPress={() => router.replace('/')} />
      </View>
    );
  }

  const up = userPair(season);
  const opp = up ? season.teams[up.opponent] : undefined;
  const me = table[myIndex];
  const lastRound = season.results[season.round - 1];
  const lastUp = lastRound?.find((x) => x && (x.a === 0 || x.b === 0));
  const inSeries = !!run.series;

  const playPlayoff = async () => {
    if (!getCurrentRun()?.series) startPlayoffSeries((await getSettings()).fearless);
    const game = getCurrentRun()?.series?.game;
    router.push(game?.match ? '/play/match' : '/play/draft');
  };

  const play = async () => {
    if (!getCurrentRun()?.series) startSeries((await getSettings()).fearless);
    const game = getCurrentRun()?.series?.game;
    router.push(game?.match ? '/play/match' : '/play/draft');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>
          {region.league} · {region.name}
        </Text>
        <Text style={styles.muted}>
          {run.playoffs
            ? `Playoffs · Regular season ${me.seriesWins}-${me.seriesLosses}`
            : `Series ${Math.min(season.round + 1, season.rounds.length)} of ${season.rounds.length} · Record ${me.seriesWins}-${me.seriesLosses}`}{' '}
          · Team rating {rosterOverall(run.roster)}
        </Text>
      </View>

      {!over && !run.playoffs && opp ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{inSeries ? 'SERIES IN PROGRESS' : 'NEXT SERIES · BEST OF 3'}</Text>
          <View style={styles.oppRow}>
            <TeamLogo team={opp} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={styles.oppName} numberOfLines={1} adjustsFontSizeToFit>
                {opp.name} {opp.subtitle}
              </Text>
              {inSeries ? (
                <Text style={styles.muted}>
                  You {run.series?.userWins} - {run.series?.oppWins} {opp.name}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.roster}>
            {ROLES.map((r) => {
              const p = opp.players.find((x) => x.role === r);
              return (
                <View key={r} style={styles.rosterCell}>
                  <LaneIcon role={r} size={16} />
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.rosterName}>
                    {p?.handle} <Text style={styles.yr}>'{String(p?.year).slice(2)}</Text>
                  </Text>
                </View>
              );
            })}
          </View>
          <AppButton label={inSeries ? 'RESUME SERIES' : 'PLAY SERIES'} onPress={() => void play()} />
          {!inSeries ? (
            <View style={styles.simRow}>
              <AppButton label="SIM THIS SERIES" variant="secondary" style={styles.flex} onPress={() => openRecap(simNextSeries())} />
              <AppButton label="SIM REST OF SEASON" variant="secondary" style={styles.flex} onPress={simRestOfSeason} />
            </View>
          ) : null}
        </View>
      ) : null}

      {!inSeries && lastUp ? (
        <Text style={styles.muted}>
          Last series: {(lastUp.a === 0 ? lastUp.winsA : lastUp.winsB) > (lastUp.a === 0 ? lastUp.winsB : lastUp.winsA) ? 'Won' : 'Lost'}{' '}
          {lastUp.a === 0 ? `${lastUp.winsA}-${lastUp.winsB}` : `${lastUp.winsB}-${lastUp.winsA}`} vs{' '}
          {season.teams[lastUp.a === 0 ? lastUp.b : lastUp.a].name}
        </Text>
      ) : null}

      {over && !run.playoffs ? (
        <View style={styles.card}>
          <Text style={styles.title}>Regular season complete</Text>
          <Text style={styles.muted}>
            You finished {myIndex + 1}
            {['st', 'nd', 'rd'][myIndex] ?? 'th'} at {me.seriesWins}-{me.seriesLosses}.{' '}
            {madePlayoffs
              ? `Top ${region.playoffTeams} make the double-elimination playoffs (best of 5), and the top ${region.worldsSlots} finishers go to Worlds. You're in.`
              : `Only the top ${region.playoffTeams} make the playoffs, so your run ends here.`}
          </Text>
          {madePlayoffs ? (
            <AppButton label="START PLAYOFFS" onPress={startPlayoffs} />
          ) : (
            <AppButton
              label="HOME"
              onPress={() => {
                clearRun();
                router.replace('/');
              }}
            />
          )}
        </View>
      ) : null}

      {run.playoffs ? <AppButton variant="secondary" label="VIEW BRACKET" onPress={() => router.push('/play/bracket')} /> : null}

      {run.playoffs && run.playoffMatch ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>
            {inSeries ? 'SERIES IN PROGRESS' : `NEXT: ${run.playoffMatch.def.label.toUpperCase()} · BEST OF 5`}
          </Text>
          {(() => {
            const oppIdx = run.playoffMatch.teams[0] === 0 ? run.playoffMatch.teams[1] : run.playoffMatch.teams[0];
            const o = season.teams[oppIdx];
            return (
              <>
                <View style={styles.oppRow}>
                  <TeamLogo team={o} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.oppName} numberOfLines={1} adjustsFontSizeToFit>
                      {o.name} {o.subtitle}
                    </Text>
                    {inSeries ? (
                      <Text style={styles.muted}>
                        You {run.series?.userWins} - {run.series?.oppWins} {o.name}
                      </Text>
                    ) : (
                      <Text style={styles.muted}>
                        {run.playoffMatch.def.bracket === 'lower' ? 'Lower bracket: lose and you are out.' : 'Upper bracket: you have a life in reserve.'}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.roster}>
                  {ROLES.map((r) => {
                    const p = o.players.find((x) => x.role === r);
                    return (
                      <View key={r} style={styles.rosterCell}>
                        <LaneIcon role={r} size={16} />
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.rosterName}>
                          {p?.handle} <Text style={styles.yr}>'{String(p?.year).slice(2)}</Text>
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </>
            );
          })()}
          <AppButton label={inSeries ? 'RESUME SERIES' : 'PLAY SERIES'} onPress={() => void playPlayoff()} />
          {!inSeries ? <AppButton label="SIM THIS SERIES" variant="secondary" onPress={() => openRecap(simPlayoffSeries())} /> : null}
        </View>
      ) : null}

      {run.playoffs && !run.playoffMatch && placement !== undefined ? (
        <View style={styles.card}>
          <Text style={styles.title}>
            Playoffs over: you finished {placement}
            {['st', 'nd', 'rd'][placement - 1] ?? 'th'}
          </Text>
          <Text style={styles.muted}>
            {placement <= region.worldsSlots
              ? `You qualified for Worlds, entering the ${placement <= region.directToSwiss ? 'Swiss Stage' : 'Play-Ins'}.`
              : `Only the top ${region.worldsSlots} go to Worlds, so your run ends here.`}
          </Text>
          {placement <= region.worldsSlots ? (
            <AppButton label="GO TO WORLDS" onPress={() => router.push('/play/worlds')} />
          ) : (
            <AppButton
              label="HOME"
              onPress={() => {
                clearRun();
                router.replace('/');
              }}
            />
          )}
        </View>
      ) : null}

      {!isRunEnded(run) ? (
        <View style={styles.simRow}>
          <AppButton label={'SAVE\nRUN'} style={styles.flex} onPress={() => router.replace('/')} />
          <AppButton
            label={'ABANDON\nRUN'}
            variant="secondary"
            style={styles.flex}
            onPress={() => {
              clearRun();
              router.replace('/');
            }}
          />
        </View>
      ) : null}

      {run.playoffs ? (
        <>
          <Text style={styles.cardLabel}>PLAYOFF BRACKET</Text>
          <View style={styles.card}>
            {run.playoffs.defs.map((def) => {
              const po = run.playoffs as NonNullable<typeof run.playoffs>;
              const res = po.results[def.id];
              const nm = nextMatch(po);
              if (def.id === 'GF2' && !res && nm?.def.id !== 'GF2') return null;
              const teams = res ? ([res.a, res.b] as [number, number]) : participants(po, def);
              const name = (i: number | undefined) => (i === undefined ? 'TBD' : season.teams[i].name);
              const mine = teams?.includes(0);
              return (
                <View key={def.id} style={[styles.bracketRow, mine && styles.rowMe]}>
                  <Text style={styles.bracketLabel}>{def.label.toUpperCase()}</Text>
                  <View style={styles.bracketTeams}>
                    <Text numberOfLines={1} style={[styles.bracketName, res && res.winsA > res.winsB && styles.bracketWin]}>
                      {name(teams?.[0])}
                    </Text>
                    <Text style={styles.bracketScore}>{res ? `${res.winsA}-${res.winsB}` : 'vs'}</Text>
                    <Text numberOfLines={1} style={[styles.bracketName, { textAlign: 'right' }, res && res.winsB > res.winsA && styles.bracketWin]}>
                      {name(teams?.[1])}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      <Text style={styles.cardLabel}>STANDINGS</Text>
      <View style={styles.card}>
        {table.map((row, i) => {
          const team = season.teams[row.team];
          const cutoff = i === region.playoffTeams;
          return (
            <View key={row.team}>
              {cutoff ? <View style={styles.cutoff} /> : null}
              <View style={[styles.row, team.isUser && styles.rowMe]}>
                <Text style={styles.rank}>{i + 1}</Text>
                <TeamLogo team={team} size={26} />
                <Text numberOfLines={1} style={[styles.rowName, team.isUser && { color: colors.accent }]}>
                  {team.name} {team.subtitle}
                </Text>
                <Text style={styles.rowStat}>
                  {row.seriesWins}-{row.seriesLosses}
                </Text>
                <Text style={[styles.rowStat, styles.muted]}>
                  {row.gamesWon - row.gamesLost > 0 ? '+' : ''}
                  {row.gamesWon - row.gamesLost}
                </Text>
              </View>
            </View>
          );
        })}
        <Text style={[styles.muted, { fontSize: 13, marginTop: 6 }]}>
          Series record, then game difference. The line marks the playoff cutoff.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, gap: 14 },
  flex: { flex: 1 },
  title: { fontSize: 24, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardLabel: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  oppRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  oppName: { fontSize: 24, fontWeight: 'bold' },
  roster: { flexDirection: 'row', flexWrap: 'wrap' },
  rosterCell: { width: '33.33%', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 3, paddingRight: 4 },
  rosterName: { flexShrink: 1, fontSize: 16 },
  yr: { fontSize: 12, color: colors.textMuted },
  simRow: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 8 },
  rowMe: { backgroundColor: colors.surfaceAlt },
  rank: { width: 22, fontSize: 16, color: colors.textMuted, textAlign: 'right' },
  rowName: { flex: 1, fontSize: 17 },
  rowStat: { width: 44, fontSize: 17, fontWeight: 'bold', textAlign: 'right' },
  bracketRow: { gap: 2, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 8 },
  bracketLabel: { fontSize: 12, color: colors.textMuted, letterSpacing: 1 },
  bracketTeams: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bracketName: { flex: 1, fontSize: 16 },
  bracketWin: { fontWeight: 'bold', color: colors.accent },
  bracketScore: { fontSize: 16, fontWeight: 'bold', width: 44, textAlign: 'center' },
  cutoff: { height: 1, backgroundColor: colors.accent, marginVertical: 3 },
});
