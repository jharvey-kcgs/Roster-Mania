import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Text } from '@/components/AppText';
import { BracketView } from '@/components/BracketView';
import { TeamLogo } from '@/components/TeamLogo';
import type { MatchDef, MatchResultRecord } from '@/engine/playoffs';
import type { SwissMatch } from '@/engine/swiss';
import type { WorldsMatchRow, WorldsStage } from '@/engine/worlds';
import { useCurrentRun, worldsSeriesRecap, type CurrentRun } from '@/state/currentRun';
import { showRecap } from '@/state/recapView';
import { startSpectate } from '@/state/spectate';
import { colors } from '@/theme/colors';

type Tab = 'play-ins' | 'swiss' | 'knockout';
const TAB_LABEL: Record<Tab, string> = { 'play-ins': 'PLAY-INS', swiss: 'SWISS', knockout: 'KNOCKOUT' };

// Swiss records in reading order; the last three of each group are where teams advance (3 wins) or go out (3 losses).
const SWISS_ORDER = ['0-0', '1-0', '0-1', '2-0', '1-1', '0-2', '3-0', '2-1', '1-2', '0-3', '3-1', '2-2', '1-3', '3-2', '2-3'];

// Worlds results: the Play-Ins and Knockout as brackets, the Swiss stage as a table by record.
// Tap a finished series for its Series Recap (a best-of-1 opens its game recap).
export default function StandingsScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const w = run?.worlds;
  const [tab, setTab] = useState<Tab | null>(null);
  if (!w || !run) return <View style={styles.screen} />;
  const active: Tab = tab ?? (w.stage === 'done' ? 'knockout' : (w.stage as Exclude<WorldsStage, 'done'>));
  const name = (i: number) => w.teams[i].name;

  const openRow = (row: WorldsMatchRow) => {
    const mine = row.a === 0 || row.b === 0;
    const games = row.winsA + row.winsB;
    const r = run as CurrentRun;
    if (games <= 1 && !mine) {
      // A best-of-1 is just a game: show its game recap.
      startSpectate(w, row, 0);
      router.push({ pathname: '/play/match', params: { recap: '1' } });
      return;
    }
    const recap = worldsSeriesRecap(r, row) ?? undefined;
    const fallback = recap ?? (mine ? r.recaps?.[`${row.stage}:${row.id}:${Math.min(row.a, row.b)}-${Math.max(row.a, row.b)}`] : undefined);
    if (!fallback) return;
    showRecap(fallback, '/play/standings', mine ? undefined : (i) => {
      startSpectate(w, row, i);
      router.push('/play/specdraft');
    });
    router.push('/play/series-recap');
  };

  const openBracket = (stage: 'play-ins' | 'knockout') => (def: MatchDef, rec: MatchResultRecord) =>
    openRow({ stage, id: def.id, label: def.label, a: rec.a, b: rec.b, winsA: rec.winsA, winsB: rec.winsB, games: rec.games });

  // Swiss: replay the rounds to see which record each match was played at.
  const sw = w.swiss;
  const sections: Record<string, { round: number; m: SwissMatch }[]> = {};
  const final: Record<string, number[]> = {};
  if (sw) {
    const wins: Record<number, number> = {};
    const losses: Record<number, number> = {};
    sw.rounds.forEach((round, ri) => {
      round.forEach((m) => {
        const key = `${wins[m.a] ?? 0}-${losses[m.a] ?? 0}`;
        (sections[key] ??= []).push({ round: ri + 1, m });
      });
      round.forEach((m) => {
        if (m.winsA === undefined || m.winsB === undefined) return;
        const aWon = m.winsA > m.winsB;
        wins[aWon ? m.a : m.b] = (wins[aWon ? m.a : m.b] ?? 0) + 1;
        losses[aWon ? m.b : m.a] = (losses[aWon ? m.b : m.a] ?? 0) + 1;
      });
    });
    for (const t of sw.teams) {
      const k = `${sw.wins[t] ?? 0}-${sw.losses[t] ?? 0}`;
      (final[k] ??= []).push(t);
    }
  }
  const swissRow = (round: number, m: SwissMatch, i: number) => {
    const done = m.winsA !== undefined && m.winsB !== undefined;
    const aWon = done && (m.winsA as number) > (m.winsB as number);
    const content = (
      <>
        <Text style={[styles.matchName, aWon && styles.win, m.a === 0 && styles.me]} numberOfLines={1}>
          {name(m.a)}
        </Text>
        <Text style={styles.score}>{done ? `${m.winsA}-${m.winsB}` : 'vs'}</Text>
        <Text style={[styles.matchName, styles.right, done && !aWon && styles.win, m.b === 0 && styles.me]} numberOfLines={1}>
          {name(m.b)}
        </Text>
        <Text style={styles.boTag}>BO{m.bestOf}</Text>
      </>
    );
    return done ? (
      <Pressable
        key={`${round}-${i}`}
        style={styles.matchRow}
        onPress={() => openRow({ stage: 'swiss', id: 'swiss', label: `Swiss round ${round}`, a: m.a, b: m.b, winsA: m.winsA as number, winsB: m.winsB as number, games: m.games })}
      >
        {content}
      </Pressable>
    ) : (
      <View key={`${round}-${i}`} style={styles.matchRow}>
        {content}
      </View>
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.tabs}>
        {(['play-ins', 'swiss', 'knockout'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, active === t && styles.tabOn]}>
            <Text style={[styles.tabText, active === t && { color: colors.accentText }]}>{TAB_LABEL[t]}</Text>
          </Pressable>
        ))}
      </View>

      {active === 'play-ins' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>PLAY-INS · BO3 DOUBLE ELIMINATION</Text>
          <Text style={styles.muted}>Tap a finished series for its recap. Scroll sideways.</Text>
          <BracketView state={w.playIns} name={name} onOpen={openBracket('play-ins')} />
        </View>
      ) : null}

      {active === 'swiss' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>SWISS · 3 WINS ADVANCE · 3 LOSSES OUT</Text>
          {!sw ? <Text style={styles.muted}>The Swiss stage starts once the Play-Ins are done.</Text> : null}
          {SWISS_ORDER.map((rec) => {
            const [wn, ls] = rec.split('-').map(Number);
            const terminal = wn === 3 || ls === 3;
            const list = terminal ? final[rec] ?? [] : [];
            const matches = sections[rec] ?? [];
            if (!list.length && !matches.length) return null;
            return (
              <View key={rec} style={styles.group}>
                <View style={styles.groupHead}>
                  <Text style={[styles.groupRec, wn === 3 && styles.win, ls === 3 && styles.dim]}>{rec}</Text>
                  {terminal ? <Text style={[styles.tag, wn === 3 && styles.win]}>{wn === 3 ? 'ADVANCED' : 'ELIMINATED'}</Text> : null}
                </View>
                {list.map((t) => (
                  <View key={t} style={styles.tableRow}>
                    <TeamLogo team={w.teams[t]} size={22} />
                    <Text style={[styles.rowName, ls === 3 && styles.dim, t === 0 && styles.me]} numberOfLines={1}>
                      {name(t)}
                    </Text>
                  </View>
                ))}
                {matches.map((x, i) => swissRow(x.round, x.m, i))}
              </View>
            );
          })}
        </View>
      ) : null}

      {active === 'knockout' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>KNOCKOUT · BO5 DOUBLE ELIMINATION</Text>
          {!w.knockout ? <Text style={styles.muted}>The 8 teams that win 3 Swiss games meet here.</Text> : null}
          {w.knockout ? (
            <>
              <Text style={styles.muted}>Tap a finished series for its recap. Scroll sideways.</Text>
              <BracketView state={w.knockout} name={name} onOpen={openBracket('knockout')} />
            </>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  muted: { fontSize: 14, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardLabel: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1, color: colors.text },
  group: { gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  groupRec: { fontSize: 20, fontWeight: 'bold' },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  rowName: { flex: 1, fontSize: 15 },
  tag: { fontSize: 12, fontWeight: 'bold', letterSpacing: 1, color: colors.textMuted },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5 },
  matchName: { flex: 1, fontSize: 15 },
  right: { textAlign: 'right' },
  score: { fontSize: 15, fontWeight: 'bold', width: 40, textAlign: 'center' },
  boTag: { fontSize: 10, letterSpacing: 1, color: colors.textMuted, width: 28, textAlign: 'right' },
  win: { fontWeight: 'bold', color: colors.accent },
  me: { textDecorationLine: 'underline' },
  dim: { color: colors.textMuted },
});
