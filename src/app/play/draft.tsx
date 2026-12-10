import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import { LaneIcon } from '@/components/LaneIcon';
import { CHAMPIONS, championRole, signatureChampions } from '@/data/champions';
import { comfort, comfortLabel } from '@/engine/champComfort';
import { currentStep, openRoles } from '@/engine/draft';
import { fonts } from '@/theme/fonts';
import { getSettings } from '@/state/settings';
import { hasSeriesRecap, showRecap } from '@/state/recapView';
import { hubFor, oppTeam, pickChampion, simRestOfSeries, useCurrentRun } from '@/state/currentRun';
import { colors } from '@/theme/colors';
import { SIDE_COLOR } from '@/theme/sides';
import { ROLES, ROLE_LABELS, type Role } from '@/types/run';
import type { Side } from '@/types/season';

// Champion draft: bans are automatic, the opponent's picks are automatic, and
// you pick champions on your turns. Tap a champion, then the player who plays it.
export default function DraftScreen() {
  const router = useRouter();
  const run = useCurrentRun();
  const game = run?.series?.game;
  const [hints, setHints] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  // null = every champion; tap a role button to narrow to it, tap it again (or lock in a pick) to go back.
  const [filter, setFilter] = useState<Role | null>(null);
  const [query, setQuery] = useState('');
  // Roles you have already picked a champion for can't be filtered on any more.
  const openNow = game ? openRoles(game.draft, game.side) : [...ROLES];
  const openKey = openNow.join(',');
  useEffect(() => {
    if (filter && !openKey.split(',').includes(filter)) setFilter(null);
  }, [openKey, filter]);

  useEffect(() => {
    void getSettings().then((s) => setHints(s.draftHints));
  }, []);

  // When the last pick lands the match is ready: go watch it.
  useEffect(() => {
    if (game?.match) router.replace('/play/match');
  }, [game?.match, router]);

  const champions = useMemo(() => {
    const taken = new Set([...(game?.draft.taken ?? []), ...(game?.draft.locked ?? [])]);
    // Search and the role button work together. It ignores case, spaces and punctuation, so "kaisa", "Kai'Sa" and "kai sa" all find Kai'Sa.
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
    const q = norm(query);
    return CHAMPIONS.filter((c) => !taken.has(c) && (!filter || championRole(c) === filter) && (!q || norm(c).includes(q)));
  }, [game?.draft.taken, game?.draft.locked, filter, query]);

  if (!run || !game || !run.series) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>No game in progress.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }

  const { draft, side } = game;
  const foeSide: Side = side === 'blue' ? 'red' : 'blue';
  const step = currentStep(draft);
  const myTurn = !!step && step.kind === 'pick' && step.side === side;
  const mine = openRoles(draft, side);
  const opp = oppTeam(run, run.series);
  const gameNumber = run.series.history.length + 1;
  const pickNo = draft.picks[side].length + 1;

  const lock = (role: Role) => {
    if (!selected) return;
    pickChampion(role, selected);
    setSelected(null);
    setFilter(null);
    setQuery('');
  };

  const rosterColumn = (s: Side, label: string) => (
    <View style={styles.col}>
      <Text style={[styles.colTitle, { color: SIDE_COLOR[s] }]} numberOfLines={1}>
        {label}
      </Text>
      {ROLES.map((r) => {
        const p = draft.players[s].find((x) => x.role === r);
        const pick = draft.picks[s].find((x) => x.role === r);
        return (
          <View key={r} style={styles.slot}>
            <ChampionIcon champion={pick?.champion} size={30} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.slotName}>
                {p?.handle}
              </Text>
              <Text numberOfLines={1} style={[styles.slotChamp, !pick && styles.muted]}>
                {pick?.champion ?? '—'}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.muted}>
        Game {gameNumber} vs {opp.name} {opp.subtitle} · You are{' '}
        <Text style={{ color: SIDE_COLOR[side], fontWeight: 'bold' }}>{side.toUpperCase()}</Text> side
      </Text>
      <AppButton
        variant="secondary"
        label={gameNumber > 1 ? 'SIM REST OF SERIES' : 'SIM THIS SERIES'}
        onPress={() => {
          const hub = hubFor(run.series!.context);
          const recap = simRestOfSeries();
          if (hasSeriesRecap(recap)) {
            showRecap(recap, hub);
            router.replace('/play/series-recap');
          } else router.dismissTo(hub);
        }}
      />

      {draft.locked.length > 0 ? (
        <View style={styles.fearless}>
          <View style={styles.fearlessHead}>
            <Text style={styles.fearlessTitle}>FEARLESS BANS</Text>
          </View>
          <View style={styles.fearlessGrid}>
            <View style={styles.fearlessGameCol} />
            <Text style={[styles.fearlessWho, { color: SIDE_COLOR[side] }]}>YOU</Text>
            <Text style={[styles.fearlessWho, { color: SIDE_COLOR[foeSide] }]}>THEM</Text>
          </View>
          {(run.series.lockedGames?.length ? run.series.lockedGames : [{ game: 0, you: draft.locked, them: [] }]).map((g) => (
            <View key={g.game} style={styles.fearlessGrid}>
              <Text style={[styles.fearlessGameCol, styles.fearlessLabel]}>{g.game ? `G${g.game}` : '…'}</Text>
              {([g.you, g.them] as string[][]).map((champs, k) => (
                <View key={k} style={styles.fearlessIcons}>
                  {champs.map((c) => (
                    <View key={c} style={styles.fearlessChip}>
                      <ChampionIcon champion={c} size={25} />
                      <Text style={styles.fearlessName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                        {c}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.bans}>
        {([side, foeSide] as Side[]).map((s) => (
          <View key={s} style={styles.banRow}>
            <Text style={[styles.banLabel, { color: SIDE_COLOR[s] }]}>{s === side ? 'Your bans' : 'Their bans'}</Text>
            <View style={styles.banIcons}>
              {draft.bans[s].length === 0 ? <Text style={styles.muted}>—</Text> : null}
              {draft.bans[s].map((c) => (
                <View key={c} style={styles.banChip}>
                  <ChampionIcon champion={c} size={26} />
                  <Text style={styles.banName} numberOfLines={1}>{c}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.cols}>
        {rosterColumn(side, 'YOU')}
        {rosterColumn(foeSide, opp.name.toUpperCase())}
      </View>

      {myTurn ? (
        <>
          <Text style={styles.title}>Your pick ({pickNo} of 5)</Text>
          <Text style={styles.muted}>Tap a champion, then choose which player takes it.</Text>

          {selected ? (
            <View style={styles.assign}>
              <View style={styles.assignHead}>
                <ChampionIcon champion={selected} size={44} />
                <Text style={styles.assignTitle}>{selected}</Text>
              </View>
              {mine.map((role) => {
                const p = draft.players[side].find((x) => x.role === role);
                if (!p) return null;
                const c = comfort(p.year, p.playerId, role, selected);
                return (
                  <Pressable key={role} onPress={() => lock(role)} style={({ pressed }) => [styles.assignRow, pressed && { opacity: 0.8 }]}>
                    <LaneIcon role={role} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.assignName}>
                        {p.handle} · {ROLE_LABELS[role]}
                      </Text>
                      {hints ? (
                        <Text style={styles.muted}>
                          {comfortLabel(c)}
                          {signatureChampions(p.year, p.playerId, 2).length
                            ? ` · plays ${signatureChampions(p.year, p.playerId, 2).join(', ')}`
                            : ''}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.lockText}>LOCK IN</Text>
                  </Pressable>
                );
              })}
              <AppButton label="CANCEL" variant="secondary" onPress={() => setSelected(null)} />
            </View>
          ) : null}

          <View style={styles.searchRow}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search champions"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.search}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} style={styles.searchClear} hitSlop={8}>
                <Text style={styles.searchClearText}>✕</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filters}>
            {ROLES.map((f) => {
              const done = !openNow.includes(f);
              return (
                <Pressable
                  key={f}
                  disabled={done}
                  onPress={() => setFilter(filter === f ? null : f)}
                  style={[styles.filter, filter === f && styles.filterOn, done && styles.filterDone]}
                >
                  <Text style={[styles.filterText, filter === f && { color: colors.accentText }, done && styles.filterTextDone]}>
                    {ROLE_LABELS[f]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {champions.length === 0 ? <Text style={styles.muted}>No champions match.</Text> : null}
          <View style={styles.grid}>
            {champions.map((c) => (
              <Pressable
                key={c}
                onPress={() => setSelected(c)}
                style={[styles.champ, selected === c && styles.champOn]}
              >
                <ChampionIcon champion={c} size={48} />
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.champText}>
                  {c}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <Text style={styles.muted}>Waiting…</Text>
      )}

      <View>
        <Text style={styles.logTitle}>DRAFT LOG</Text>
        {draft.log.slice(-8).map((l, i) => (
          <Text key={`${draft.log.length}-${i}`} style={styles.log}>
            {l}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 },
  content: { padding: 16, gap: 12 },
  muted: { fontSize: 15, color: colors.textMuted },
  title: { fontSize: 24, fontWeight: 'bold' },
  bans: { backgroundColor: colors.surface, borderRadius: 10, padding: 10, gap: 4, borderWidth: 1, borderColor: colors.border },
  banRow: { gap: 4 },
  banLabel: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1 },
  banIcons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  banChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.surfaceAlt, borderRadius: 6, paddingRight: 6 },
  banName: { fontSize: 13, maxWidth: 80 },
  fearless: { backgroundColor: colors.surface, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 8, gap: 4, borderWidth: 1, borderColor: colors.accent },
  fearlessHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fearlessTitle: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent },
  fearlessHint: { fontSize: 12, color: colors.textMuted },
  fearlessGrid: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fearlessGameCol: { width: 22 },
  fearlessLabel: { fontSize: 13, fontWeight: 'bold', color: colors.accent },
  fearlessWho: { flex: 1, fontSize: 11, fontWeight: 'bold', letterSpacing: 1 },
  fearlessIcons: { flex: 1, flexDirection: 'row', gap: 2, justifyContent: 'flex-start' },
  fearlessChip: { width: 26, alignItems: 'center' },
  fearlessName: { fontSize: 8, maxWidth: 26, textAlign: 'center', color: colors.textMuted },
  assignHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cols: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, backgroundColor: colors.surface, borderRadius: 10, padding: 10, gap: 6, borderWidth: 1, borderColor: colors.border },
  colTitle: { fontSize: 15, fontWeight: 'bold', letterSpacing: 1 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slotName: { fontSize: 15, fontWeight: 'bold' },
  slotChamp: { fontSize: 14 },
  assign: { backgroundColor: colors.surfaceAlt, borderRadius: 12, borderWidth: 1, borderColor: colors.accent, padding: 12, gap: 8 },
  assignTitle: { fontSize: 24, fontWeight: 'bold', color: colors.accent },
  assignRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: 10, padding: 10 },
  assignName: { fontSize: 18, fontWeight: 'bold' },
  lockText: { fontSize: 14, fontWeight: 'bold', color: colors.accent },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filter: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  filterOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterDone: { opacity: 0.45 },
  filterTextDone: { textDecorationLine: 'line-through' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: { flex: 1, height: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 17, fontFamily: fonts.regular },
  searchClear: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  searchClearText: { fontSize: 16, color: colors.textMuted },
  filterText: { fontSize: 15, fontWeight: 'bold' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  champ: { width: '31.5%', paddingVertical: 10, paddingHorizontal: 6, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', gap: 4 },
  champOn: { borderColor: colors.accent },
  champText: { fontSize: 15 },
  logTitle: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5, color: colors.accent, marginBottom: 4 },
  log: { fontSize: 14, color: colors.textMuted },
});
