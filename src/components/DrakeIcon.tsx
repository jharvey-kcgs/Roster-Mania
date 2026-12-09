import { Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';
import type { DrakeKind } from '@/engine/matchSim';

// The six drake icons (64 px PNGs in assets/images/drakes/), one per element.
const ICONS: Record<DrakeKind, number> = {
  infernal: require('../../assets/images/drakes/infernal.png'),
  mountain: require('../../assets/images/drakes/mountain.png'),
  ocean: require('../../assets/images/drakes/ocean.png'),
  cloud: require('../../assets/images/drakes/cloud.png'),
  hextech: require('../../assets/images/drakes/hextech.png'),
  chemtech: require('../../assets/images/drakes/chemtech.png'),
};

export const DRAKE_LABELS: Record<DrakeKind, string> = {
  infernal: 'Infernal',
  mountain: 'Mountain',
  ocean: 'Ocean',
  cloud: 'Cloud',
  hextech: 'Hextech',
  chemtech: 'Chemtech',
};

export function DrakeIcon({ kind, size = 22 }: { kind: DrakeKind; size?: number }) {
  return (
    <Image
      source={ICONS[kind]}
      accessibilityLabel={`${DRAKE_LABELS[kind]} Drake`}
      resizeMode="contain"
      style={{ width: size, height: size }}
    />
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
  row: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 3, minHeight: 26 },
  none: { fontSize: 17, fontWeight: 'bold', color: colors.textMuted },
});
