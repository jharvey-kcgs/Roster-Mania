import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamLogo } from '@/components/TeamLogo';
import { REGIONS } from '@/data/regions';
import { isSeasonOver, standings, userPair } from '@/engine/season';
import { addRun } from '@/state/runHistory';
import { getSettings } from '@/state/settings';
import { clearRun, getCurrentRun, simNextSeries, simRestOfSeason, startSeries, useCurrentRun } from '@/state/currentRun';
import { colors } from '@/theme/colors';
import { ROLES } from '@/types/run';
import { rosterOverall } from '@/engine/ratings';

// Season hub: your record, the next opponent, and the standings.
export default function SeasonScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const saved = useRef(false);

  const season = run?.season;
  const over = season ? isSeasonOver(season) : false;
  const table = season ? standings(season) : [];
  const region = REGIONS.find((r) => r.id === run?.region);
  const myIndex = table.findIndex((r) => r.team === 0);
  const madePlayoffs = !!region && myIndex >= 0 && myIndex < region.playoffTeams;

  // A run that missed the playoffs is over: record it once.
  useEffect(() => {
    if (!run || !over || madePlayoffs || saved.current) return;
    saved.current = true;
    const me = table[myIndex];
    void addRun({
      id: String(Date.now()),
      date: new Date().toISOString(),
      region: run.region,
      players: run.roster,
      seasonWins: me.seriesWins,
      seasonLosses: me.seriesLosses,
      endStage: 'missed-playoffs',
    });
  }, [run, over, madePlayoffs, table, myIndex]);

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
          Series {Math.min(season.round + 1, season.rounds.length)} of {season.rounds.length} · Record{' '}
          {me.seriesWins}-{me.seriesLosses} · Team rating {rosterOverall(run.roster)}
        </Text>
      </View>

      {!over && opp ? (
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
              <AppButton label="SIM THIS SERIES" variant="secondary" style={styles.flex} onPress={simNextSeries} />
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

      {over ? (
        <View style={styles.card}>
          <Text style={styles.title}>Regular season complete</Text>
          <Text style={styles.muted}>
            You finished {myIndex + 1}
            {['st', 'nd', 'rd'][myIndex] ?? 'th'} at {me.seriesWins}-{me.seriesLosses}.{' '}
            {madePlayoffs
              ? `Top ${region.playoffTeams} make the playoffs, so you're in. The playoffs and Worlds aren't built yet.`
              : `Only the top ${region.playoffTeams} make the playoffs, so your run ends here.`}
          </Text>
          <AppButton
            label="HOME"
            onPress={() => {
              clearRun();
              router.replace('/');
            }}
          />
        </View>
      ) : null}

      {!over ? (
        <AppButton
          label="ABANDON RUN"
          variant="secondary"
          onPress={() => {
            clearRun();
            router.replace('/');
          }}
        />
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
  cutoff: { height: 1, backgroundColor: colors.accent, marginVertical: 3 },
});
