import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Text } from '@/components/AppText';
import { TeamLogo } from '@/components/TeamLogo';
import { finishedMatches, type WorldsMatchRow } from '@/engine/worlds';
import { useCurrentRun } from '@/state/currentRun';
import { startSpectate } from '@/state/spectate';
import { colors } from '@/theme/colors';

type Tab = 'play-ins' | 'swiss' | 'knockout';
const TAB_LABEL: Record<Tab, string> = { 'play-ins': 'PLAY-INS', swiss: 'SWISS', knockout: 'KNOCKOUT' };

// Results so far: Play-Ins, the Swiss table and the Knockout. Tap WATCH to replay a finished match.
export default function StandingsScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const w = run?.worlds;
  const [tab, setTab] = useState<Tab | null>(null);
  if (!w) return <View style={styles.screen} />;
  const active: Tab = tab ?? (w.stage === 'done' ? 'knockout' : w.stage);
  const name = (i: number) => w.teams[i].name;

  const rowView = (row: WorldsMatchRow, key: string) => {
    const aWon = row.winsA > row.winsB;
    const mine = row.a === 0 || row.b === 0;
    return (
      <View key={key} style={styles.matchRow}>
        <Text style={styles.matchLabel}>{row.label}</Text>
        <View style={styles.matchTeams}>
          <Text style={[styles.matchName, aWon && styles.win, row.a === 0 && styles.me]} numberOfLines={1}>
            {name(row.a)}
          </Text>
          <Text style={styles.score}>
            {row.winsA}-{row.winsB}
          </Text>
          <Text style={[styles.matchName, styles.right, !aWon && styles.win, row.b === 0 && styles.me]} numberOfLines={1}>
            {name(row.b)}
          </Text>
          {mine ? (
            <View style={styles.watchSlot} />
          ) : (
            <Pressable
              onPress={() => {
                startSpectate(w, row, 0);
                router.push('/play/specdraft');
              }}
              style={styles.watch}
            >
              <Text style={styles.watchText}>WATCH</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const sw = w.swiss;
  const swissTeams = sw ? sw.teams : w.direct;
  const rec = (t: number) => ({ w: sw?.wins[t] ?? 0, l: sw?.losses[t] ?? 0 });
  const order = [...swissTeams].sort((x, y) => {
    const rank = (t: number) => (rec(t).w >= 3 ? 0 : rec(t).l >= 3 ? 2 : 1);
    return rank(x) - rank(y) || rec(x).l - rec(y).l || rec(y).w - rec(x).w;
  });
  const swissRows = finishedMatches(w, 'swiss');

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
          <Text style={styles.muted}>{w.playIns.seeds.map((i) => name(i)).join(' · ')}</Text>
          {finishedMatches(w, 'play-ins').map((row, i) => rowView(row, `p${i}`))}
        </View>
      ) : null}

      {active === 'swiss' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>SWISS · 3 WINS ADVANCE · 3 LOSSES OUT</Text>
          {order.map((t) => {
            const r = rec(t);
            const adv = r.w >= 3;
            const out = r.l >= 3;
            return (
              <View key={t} style={[styles.tableRow, t === 0 && styles.rowMe]}>
                <TeamLogo team={w.teams[t]} size={22} />
                <Text style={[styles.rowName, out && styles.dim]} numberOfLines={1}>
                  {name(t)}
                </Text>
                <Text style={[styles.rowStat, adv && styles.win, out && styles.dim]}>
                  {r.w}-{r.l}
                </Text>
                <Text style={[styles.tag, adv && styles.win, out && styles.dim]}>{adv ? 'ADV' : out ? 'OUT' : ''}</Text>
              </View>
            );
          })}
          {!sw ? <Text style={styles.muted}>+ the Play-In winner</Text> : null}
          {Array.from(new Set(swissRows.map((r) => r.id)))
            .reverse()
            .map((id) => (
              <View key={id} style={{ gap: 6 }}>
                <Text style={styles.cardLabel}>ROUND {Number(id.split('-')[1]) + 1}</Text>
                {swissRows
                  .filter((r) => r.id === id)
                  .map((row, i) => rowView({ ...row, label: row.winsA + row.winsB > 1 ? 'Bo3' : 'Bo1' }, `${id}-${i}`))}
              </View>
            ))}
        </View>
      ) : null}

      {active === 'knockout' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>KNOCKOUT · BO5 DOUBLE ELIMINATION</Text>
          {!w.knockout ? <Text style={styles.muted}>The 8 teams that win 3 Swiss games meet here.</Text> : null}
          {w.knockout ? <Text style={styles.muted}>{w.knockout.seeds.map((i, k) => `${k + 1}. ${name(i)}`).join('\n')}</Text> : null}
          {finishedMatches(w, 'knockout').map((row, i) => rowView(row, `k${i}`))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  muted: { fontSize: 16, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  cardLabel: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { fontSize: 14, fontWeight: 'bold', letterSpacing: 1, color: colors.text },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 8 },
  rowMe: { backgroundColor: colors.surfaceAlt },
  rowName: { flex: 1, fontSize: 16 },
  rowStat: { width: 44, fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  tag: { width: 34, fontSize: 12, fontWeight: 'bold', textAlign: 'right', color: colors.textMuted },
  matchRow: { gap: 2, paddingVertical: 4 },
  matchLabel: { fontSize: 12, color: colors.textMuted, letterSpacing: 1 },
  matchTeams: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  matchName: { flex: 1, fontSize: 15 },
  right: { textAlign: 'right' },
  score: { fontSize: 15, fontWeight: 'bold', width: 40, textAlign: 'center' },
  win: { fontWeight: 'bold', color: colors.accent },
  me: { textDecorationLine: 'underline' },
  dim: { color: colors.textMuted },
  watch: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1, borderColor: colors.accent },
  watchSlot: { width: 58 },
  watchText: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1, color: colors.accent },
});
