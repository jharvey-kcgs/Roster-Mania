import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';
import type { DrakeKind } from '@/engine/matchSim';

// Simple original drake glyphs, one per element, drawn in each element's color.
const GLYPHS: Record<DrakeKind, { color: string; d: string; stroke?: boolean; extra?: string }> = {
  infernal: { color: '#F26A3D', d: 'M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-4 0-7 1-10z' },
  mountain: { color: '#B08A5A', d: 'M2 20l7-12 4 6 3-4 6 10z' },
  ocean: { color: '#3FA7E8', d: 'M12 2s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12z' },
  cloud: { color: '#CFE3F2', d: 'M7 19a4 4 0 0 1-.5-8A6 6 0 0 1 18 10.5 4.3 4.3 0 0 1 17.5 19z' },
  hextech: { color: '#35D0E6', d: 'M12 2l8.5 5v10L12 22l-8.5-5V7z', stroke: true, extra: 'M13 6l-4 7h3l-1 5 4-7h-3z' },
  chemtech: { color: '#7BD66B', d: 'M9 2h6v2h-1v5l5 9a2 2 0 0 1-2 3H7a2 2 0 0 1-2-3l5-9V4H9z' },
};

export const DRAKE_LABELS: Record<DrakeKind, string> = {
  infernal: 'Infernal',
  mountain: 'Mountain',
  ocean: 'Ocean',
  cloud: 'Cloud',
  hextech: 'Hextech',
  chemtech: 'Chemtech',
};

export function DrakeIcon({ kind, size = 18 }: { kind: DrakeKind; size?: number }) {
  const g = GLYPHS[kind];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel={`${DRAKE_LABELS[kind]} Drake`}>
      <Path d={g.d} fill={g.stroke ? 'none' : g.color} stroke={g.stroke ? g.color : 'none'} strokeWidth={2} strokeLinejoin="round" />
      {g.extra ? <Path d={g.extra} fill={g.color} /> : null}
    </Svg>
  );
}

/** The drakes a team has taken, as icons in the order they were taken (a dash when none). */
export function DrakeRow({ kinds, align }: { kinds: DrakeKind[]; align: 'left' | 'right' | 'center' }) {
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  return (
    <View style={[styles.row, { justifyContent: justify }]}>
      {kinds.length ? (
        kinds.map((k, i) => <DrakeIcon key={`${k}-${i}`} kind={k} />)
      ) : (
        <Text style={styles.none}>0</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 3, minHeight: 22 },
  none: { fontSize: 17, fontWeight: 'bold', color: colors.textMuted },
});
