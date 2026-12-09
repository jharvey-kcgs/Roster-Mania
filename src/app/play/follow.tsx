import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamLogo } from '@/components/TeamLogo';
import { allMatchesInOrder, gamesViewed, matchKey, totalGames, unseenMatches, type WorldsMatchRow, type WorldsState } from '@/engine/worlds';
import { setWorldsViewed, skipAllWorlds, useCurrentRun } from '@/state/currentRun';
import { gamesOf, startSpectate } from '@/state/spectate';
import { colors } from '@/theme/colors';
import { ROLES } from '@/types/run';

const STAGE_NAME = { 'play-ins': 'Play-Ins', swiss: 'Swiss Stage', knockout: 'Knockout' } as const;

function bestOfOf(w: WorldsState, row: WorldsMatchRow): number {
  if (row.stage === 'play-ins') return 3;
  if (row.stage === 'knockout') return 5;
  const round = w.swiss?.rounds[Number(row.id.split('-')[1])];
  return round?.find((m) => m.a === row.a && m.b === row.b)?.bestOf ?? 1;
}

// Follow Worlds: walk through every other match in order. Watch each game (draft and
// match), skip a game, or skip the whole series.
export default function FollowScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const w = run?.worlds;
  const [showKey, setShowKey] = useState<string | null>(null);

  if (!w) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Worlds hasn't started.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }

  const next = unseenMatches(w)[0];
  const row = showKey ? allMatchesInOrder(w).find((r) => matchKey(r) === showKey) : next;
  const remaining = unseenMatches(w).length;

  if (!row) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>You're all caught up</Text>
        <Text style={styles.muted}>Every match played so far has been seen.</Text>
        <AppButton label="BACK TO WORLDS" onPress={() => router.back()} />
      </View>
    );
  }

  const key = matchKey(row);
  const order = gamesOf(row);
  const total = totalGames(row);
  const viewed = Math.min(gamesViewed(w, row), total);
  const finished = viewed >= total;
  const upto = order.slice(0, viewed);
  const scoreA = upto.filter((x) => x === 'a').length;
  const scoreB = upto.filter((x) => x === 'b').length;
  const a = w.teams[row.a];
  const b = w.teams[row.b];
  const nameOf = (s: 'a' | 'b') => (s === 'a' ? a.name : b.name);

  const watchGame = () => {
    setShowKey(key);
    startSpectate(w, row, viewed, true);
    router.push('/play/specdraft');
  };
  const skipGame = () => {
    setShowKey(key);
    setWorldsViewed(key, viewed + 1);
  };
  const skipSeries = () => {
    setShowKey(key);
    setWorldsViewed(key, total);
  };

  const teamCol = (t: typeof a, wins: number) => (
    <View style={styles.col}>
      <View style={styles.teamHead}>
        <TeamLogo team={t} size={34} />
        <Text style={styles.teamName} numberOfLines={2} adjustsFontSizeToFit>
          {t.name}
        </Text>
      </View>
      <Text style={styles.bigScore}>{wins}</Text>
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

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>{STAGE_NAME[row.stage]}</Text>
        <Text style={styles.muted}>
          {row.label} · Best of {bestOfOf(w, row)} · {remaining} {remaining === 1 ? 'match' : 'matches'} to catch up on
        </Text>
      </View>

      <View style={styles.teams}>
        {teamCol(a, scoreA)}
        {teamCol(b, scoreB)}
      </View>

      {upto.length > 0 ? (
        <View style={styles.card}>
          {upto.map((g, i) => (
            <Text key={i} style={styles.muted}>
              Game {i + 1}: {nameOf(g)} won
            </Text>
          ))}
        </View>
      ) : null}

      {finished ? (
        <View style={styles.card}>
          <Text style={styles.title}>
            {nameOf(row.winsA > row.winsB ? 'a' : 'b')} wins {Math.max(row.winsA, row.winsB)}-{Math.min(row.winsA, row.winsB)}
          </Text>
          <AppButton
            label={remaining > 0 ? 'NEXT MATCH' : 'BACK TO WORLDS'}
            onPress={() => {
              setShowKey(null);
              if (remaining === 0) router.back();
            }}
          />
        </View>
      ) : (
        <View style={styles.card}>
          <AppButton label={`WATCH GAME ${viewed + 1}`} onPress={watchGame} />
          <AppButton variant="secondary" label="SKIP GAME" onPress={skipGame} />
          {total - viewed > 1 ? <AppButton variant="secondary" label="SKIP SERIES" onPress={skipSeries} /> : null}
        </View>
      )}

      <View style={styles.row}>
        <AppButton
          variant="secondary"
          label={'SKIP ALL\nMATCHES'}
          style={styles.flex}
          onPress={() => {
            skipAllWorlds();
            router.back();
          }}
        />
        <AppButton variant="secondary" label={'BACK TO\nWORLDS'} style={styles.flex} onPress={() => router.back()} />
      </View>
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
  teams: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 6 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teamName: { flex: 1, fontSize: 17, fontWeight: 'bold' },
  bigScore: { fontSize: 36, fontWeight: 'bold', color: colors.accent, textAlign: 'center' },
  player: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playerName: { flexShrink: 1, fontSize: 15 },
  yr: { fontSize: 12, color: colors.textMuted },
});
