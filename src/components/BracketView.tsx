import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import type { MatchDef, MatchResultRecord, PlayoffState, Source } from '@/engine/playoffs';
import { colors } from '@/theme/colors';

const CELL_W = 158;
const CELL_H = 62;
const GAP = 10;

type Props = {
  state: PlayoffState;
  name: (team: number) => string;
  /** Tapped a finished series. */
  onOpen: (def: MatchDef, rec: MatchResultRecord) => void;
  /** Team index of the player, to highlight. */
  me?: number;
};

const slot = (state: PlayoffState, src: Source): number | undefined => {
  if ('seed' in src) return state.seeds[src.seed - 1];
  const id = 'winner' in src ? src.winner : src.loser;
  const r = state.results[id];
  if (!r) return undefined;
  const aWon = r.winsA > r.winsB;
  return 'winner' in src ? (aWon ? r.a : r.b) : aWon ? r.b : r.a;
};

/** Column of a match: one after the latest match it depends on (seeds are column 0). */
function columns(defs: MatchDef[]): Record<string, number> {
  const col: Record<string, number> = {};
  const dep = (s: Source) => ('seed' in s ? 0 : col[('winner' in s ? s.winner : s.loser) as string] ?? 0);
  for (const d of defs) col[d.id] = Math.max(dep(d.a), dep(d.b)) + 1;
  return col;
}

// A double-elimination bracket: upper bracket on top, lower bracket below, the grand final at the right.
// Scroll sideways to follow it through. Tap a finished series for its Series Recap.
export function BracketView({ state, name, onOpen, me = 0 }: Props) {
  const defs = state.defs.filter((d) => !(d.id === 'GF2' && !state.results.GF2));
  const col = columns(defs);
  const maxCol = Math.max(...defs.map((d) => col[d.id]));
  const cols = Array.from({ length: maxCol }, (_, i) => i + 1);
  const inCol = (c: number, b: 'upper' | 'lower' | 'final') => defs.filter((d) => col[d.id] === c && d.bracket === b);
  const upperRows = Math.max(1, ...cols.map((c) => inCol(c, 'upper').length));
  const lowerRows = Math.max(1, ...cols.map((c) => inCol(c, 'lower').length));
  const upperH = upperRows * (CELL_H + GAP);
  const lowerH = lowerRows * (CELL_H + GAP);

  const cell = (d: MatchDef) => {
    const rec = state.results[d.id];
    const a = slot(state, d.a);
    const b = slot(state, d.b);
    const aWon = rec ? rec.winsA > rec.winsB : false;
    const row = (t: number | undefined, wins: number | undefined, won: boolean) => (
      <View style={styles.teamRow}>
        <Text style={[styles.teamName, t === undefined && styles.tbd, won && styles.win, t === me && styles.me]} numberOfLines={1}>
          {t === undefined ? 'TBD' : name(t)}
        </Text>
        <Text style={[styles.teamScore, won && styles.win]}>{rec ? wins : ''}</Text>
      </View>
    );
    const body = (
      <>
        <Text style={styles.cellLabel} numberOfLines={1}>
          {d.label.toUpperCase()}
        </Text>
        {row(rec ? rec.a : a, rec?.winsA, !!rec && aWon)}
        {row(rec ? rec.b : b, rec?.winsB, !!rec && !aWon)}
      </>
    );
    return rec ? (
      <Pressable key={d.id} onPress={() => onOpen(d, rec)} style={[styles.cell, styles.cellDone]}>
        {body}
      </Pressable>
    ) : (
      <View key={d.id} style={styles.cell}>
        {body}
      </View>
    );
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.wrap}>
      {cols.map((c) => (
        <View key={c} style={styles.col}>
          <View style={[styles.block, { height: upperH }]}>{inCol(c, 'upper').map(cell)}</View>
          <View style={[styles.block, { height: lowerH }]}>{inCol(c, 'lower').map(cell)}</View>
          {inCol(c, 'final').length ? <View style={[styles.block, { position: 'absolute', top: 0, left: 0, right: 0, height: upperH + lowerH }]}>{inCol(c, 'final').map(cell)}</View> : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: GAP, paddingVertical: 4, paddingRight: 8 },
  col: { width: CELL_W },
  block: { justifyContent: 'space-around', gap: GAP },
  cell: { height: CELL_H, backgroundColor: colors.surface, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 8, paddingVertical: 4, justifyContent: 'center' },
  cellDone: { borderColor: colors.accent },
  cellLabel: { fontSize: 10, letterSpacing: 1, color: colors.textMuted },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teamName: { flex: 1, fontSize: 14 },
  teamScore: { width: 16, fontSize: 14, fontWeight: 'bold', textAlign: 'right' },
  tbd: { color: colors.textMuted },
  win: { fontWeight: 'bold', color: colors.accent },
  me: { textDecorationLine: 'underline' },
});
