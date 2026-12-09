import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamLogo } from '@/components/TeamLogo';
import { REGIONS } from '@/data/regions';
import { standings } from '@/engine/season';
import { finishedMatches, isSeen, unseenMatches, type WorldsMatchRow, type WorldsStage } from '@/engine/worlds';
import { addRun } from '@/state/runHistory';
import { getSettings } from '@/state/settings';
import { startSpectate } from '@/state/spectate';
import {
  getCurrentRun,
  markRecorded,
  simRestOfWorldsNow,
  skipAllWorlds,
  simWorldsSeries,
  startWorlds,
  startWorldsSeries,
  useCurrentRun,
} from '@/state/currentRun';
import { colors } from '@/theme/colors';
import { ROLES, STAGE_LABELS } from '@/types/run';

type Tab = 'play-ins' | 'swiss' | 'knockout';
const TAB_LABEL: Record<Tab, string> = { 'play-ins': 'PLAY-INS', swiss: 'SWISS', knockout: 'KNOCKOUT' };
const STAGE_TITLE: Record<WorldsStage, string> = {
  'play-ins': 'Play-Ins',
  swiss: 'Swiss Stage',
  knockout: 'Knockout Stage',
  done: 'Worlds complete',
};

// Worlds hub: your next series, the Swiss table, and every other match (tap WATCH to see one).
export default function WorldsScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const recorded = useRef(false);
  const [tab, setTab] = useState<Tab | null>(null);

  // Opening this screen right after the playoffs enters the tournament.
  useEffect(() => {
    if (run && !run.worlds) startWorlds();
  }, [run]);

  const w = run?.worlds;
  const finish = w?.finish;

  // The run ends here: it is written to history once.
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
        <AppButton label="HOME" onPress={() => router.replace('/')} />
      </View>
    );
  }

  const region = REGIONS.find((r) => r.id === run.region);
  const inSeries = !!run.series;
  const m = w.userMatch;
  const oppIdx = m ? (m.teams[0] === 0 ? m.teams[1] : m.teams[0]) : -1;
  const opp = oppIdx >= 0 ? w.teams[oppIdx] : undefined;
  const activeTab: Tab = tab ?? (w.stage === 'done' ? 'knockout' : w.stage);
  const name = (i: number) => w.teams[i].name;
  const unseen = unseenMatches(w);
  const seenRows = (stage: Tab) => finishedMatches(w, stage).filter((r) => isSeen(w, r));
  const swissSeen = seenRows('swiss');
  const playInsSeen = finishedMatches(w, 'play-ins').every((r) => isSeen(w, r));
  const swissAllSeen = finishedMatches(w, 'swiss').every((r) => isSeen(w, r));
  // Swiss records from the matches you have caught up on.
  const rec: Record<number, { w: number; l: number }> = {};
  const swissTeams = [...w.direct, ...(playInsSeen && w.swiss ? w.swiss.teams.filter((t) => !w.direct.includes(t)) : [])];
  for (const t of swissTeams) rec[t] = { w: 0, l: 0 };
  for (const r of swissSeen) {
    if (!rec[r.a] || !rec[r.b]) continue;
    if (r.winsA > r.winsB) {
      rec[r.a].w++;
      rec[r.b].l++;
    } else {
      rec[r.b].w++;
      rec[r.a].l++;
    }
  }
  const swissOrder = [...swissTeams].sort((x, y) => {
    const rank = (t: number) => (rec[t].w >= 3 ? 0 : rec[t].l >= 3 ? 2 : 1);
    return rank(x) - rank(y) || rec[x].l - rec[y].l || rec[y].w - rec[x].w;
  });

  const play = async () => {
    if (!getCurrentRun()?.series) startWorldsSeries((await getSettings()).fearless);
    const game = getCurrentRun()?.series?.game;
    router.push(game?.match ? '/play/match' : '/play/draft');
  };

  const watch = (row: WorldsMatchRow) => {
    startSpectate(w, row, 0);
    router.push('/play/specdraft');
  };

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
            <Pressable onPress={() => watch(row)} style={styles.watch}>
              <Text style={styles.watchText}>WATCH</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>World Championship</Text>
        <Text style={styles.muted}>
          {STAGE_TITLE[w.stage]} · {region?.league} representative
        </Text>
      </View>

      {unseen.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>FOLLOW WORLDS</Text>
          <Text style={styles.muted}>
            {unseen.length} {unseen.length === 1 ? 'match has' : 'matches have'} been played. Watch the drafts and games, skip a
            game or a series, or skip ahead.
          </Text>
          <AppButton label="FOLLOW WORLDS" onPress={() => router.push('/play/follow')} />
          <AppButton variant="secondary" label="SKIP ALL MATCHES" onPress={skipAllWorlds} />
          {finish ? <Text style={styles.muted}>Your run is over. Catch up to see the final result.</Text> : null}
        </View>
      ) : null}

      {finish && unseen.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>YOUR RESULT</Text>
          <Text style={styles.title}>{STAGE_LABELS[finish]}</Text>
          <Text style={styles.muted}>
            {w.champion === 0 ? 'Your roster lifted the trophy.' : `${w.champion !== undefined ? name(w.champion) : 'Someone'} won Worlds.`}
          </Text>
          <AppButton label="HOME" onPress={() => router.replace('/')} />
        </View>
      ) : null}

      {m && opp ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>
            {inSeries ? 'SERIES IN PROGRESS' : `NEXT: ${m.label.toUpperCase()} · BEST OF ${m.bestOf}`}
          </Text>
          <View style={styles.oppRow}>
            <TeamLogo team={opp} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={styles.oppName} numberOfLines={1} adjustsFontSizeToFit>
                {opp.name}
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
              <AppButton label="SIM THIS SERIES" variant="secondary" style={styles.flex} onPress={simWorldsSeries} />
              <AppButton label="SIM REST OF WORLDS" variant="secondary" style={styles.flex} onPress={simRestOfWorldsNow} />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.tabs}>
        {(['play-ins', 'swiss', 'knockout'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, activeTab === t && styles.tabOn]}>
            <Text style={[styles.tabText, activeTab === t && { color: colors.accentText }]}>{TAB_LABEL[t]}</Text>
          </Pressable>
        ))}
      </View>

      {activeTab === 'play-ins' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>PLAY-INS · BO3 DOUBLE ELIMINATION · 1 ADVANCES</Text>
          <Text style={styles.muted}>{w.playIns.seeds.map((i) => name(i)).join(' · ')}</Text>
          {seenRows('play-ins').map((row, i) => rowView(row, `p${i}`))}
        </View>
      ) : null}

      {activeTab === 'swiss' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>SWISS · 3 WINS ADVANCE · 3 LOSSES OUT</Text>
          {swissOrder.map((t) => {
            const adv = rec[t].w >= 3;
            const out = rec[t].l >= 3;
            return (
              <View key={t} style={[styles.tableRow, t === 0 && styles.rowMe]}>
                <TeamLogo team={w.teams[t]} size={22} />
                <Text style={[styles.rowName, out && styles.dim]} numberOfLines={1}>
                  {name(t)}
                </Text>
                <Text style={[styles.rowStat, adv && styles.win, out && styles.dim]}>
                  {rec[t].w}-{rec[t].l}
                </Text>
                <Text style={[styles.tag, adv && styles.win, out && styles.dim]}>{adv ? 'ADV' : out ? 'OUT' : ''}</Text>
              </View>
            );
          })}
          {!playInsSeen ? <Text style={styles.muted}>+ the Play-In winner, once you catch up on the Play-Ins.</Text> : null}
          {Array.from(new Set(swissSeen.map((r) => r.id)))
            .reverse()
            .map((id) => (
              <View key={id} style={{ gap: 6 }}>
                <Text style={styles.cardLabel}>ROUND {Number(id.split('-')[1]) + 1}</Text>
                {swissSeen
                  .filter((r) => r.id === id)
                  .map((row, i) => rowView({ ...row, label: row.winsA + row.winsB > 1 ? 'Bo3' : 'Bo1' }, `${id}-${i}`))}
              </View>
            ))}
        </View>
      ) : null}

      {activeTab === 'knockout' ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>KNOCKOUT · BO5 DOUBLE ELIMINATION</Text>
          {!w.knockout || !swissAllSeen ? <Text style={styles.muted}>The 8 teams that win 3 Swiss games meet here.</Text> : null}
          {w.knockout && swissAllSeen ? <Text style={styles.muted}>{w.knockout.seeds.map((i, k) => `${k + 1}. ${name(i)}`).join('\n')}</Text> : null}
          {seenRows('knockout').map((row, i) => rowView(row, `k${i}`))}
        </View>
      ) : null}

      {!finish ? <AppButton label={'SAVE\nRUN'} onPress={() => router.replace('/')} /> : null}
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
