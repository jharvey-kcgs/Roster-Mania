import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import type { IconState } from '@/engine/mapTimeline';
import { towersAt, type MapTimeline } from '@/engine/mapTimeline';
import { SIDE_COLOR } from '@/theme/sides';
import type { Side } from '@/types/season';

const MAP = require('../../assets/images/minimap.png');
const AURA = { baron: '#B06BFF', elder: '#FFB347' } as const;

export type MapLabel = { champion: string; text: string };

function Icon({ icon, label, size, px, durationMs }: { icon: IconState; label: MapLabel; size: number; px: number; durationMs: number }) {
  const x = useRef(new Animated.Value(icon.x * px - size / 2)).current;
  const y = useRef(new Animated.Value(icon.y * px - size / 2)).current;
  useEffect(() => {
    const cfg = { duration: durationMs, easing: Easing.linear, useNativeDriver: true };
    const a = Animated.parallel([
      Animated.timing(x, { toValue: icon.x * px - size / 2, ...cfg }),
      Animated.timing(y, { toValue: icon.y * px - size / 2, ...cfg }),
    ]);
    a.start();
    return () => a.stop();
  }, [icon.x, icon.y, px, size, durationMs, x, y]);

  const ring = icon.aura ? AURA[icon.aura] : SIDE_COLOR[icon.side];
  return (
    <Animated.View style={[styles.icon, { width: size, transform: [{ translateX: x }, { translateY: y }], opacity: icon.dead ? 0.35 : 1 }]}>
      <View style={[styles.ring, { borderColor: ring, width: size, height: size, borderRadius: size * 0.22 }, icon.hot && styles.hot]}>
        <ChampionIcon champion={label.champion} size={size - 4} />
      </View>
      <View style={styles.tag}>
        <Text numberOfLines={1} style={[styles.tagText, { color: SIDE_COLOR[icon.side] }]}>
          {label.text}
        </Text>
      </View>
    </Animated.View>
  );
}

// The minimap: ten champion icons that run to the fights and objectives, turrets that fade as they fall.
export function MatchMap({
  icons,
  timeline,
  t,
  labels,
  px,
  durationMs = 400,
}: {
  icons: IconState[];
  timeline: MapTimeline;
  t: number;
  labels: Record<string, MapLabel>;
  px: number;
  durationMs?: number;
}) {
  const size = Math.round(px * 0.085);
  return (
    <View style={[styles.wrap, { width: px, height: px }]}>
      <Image source={MAP} style={{ width: px, height: px }} resizeMode="cover" />
      {towersAt(timeline, t).map((tw, i) => (
        <View
          key={i}
          style={[
            styles.tower,
            { left: tw.at.x * px - 5, top: tw.at.y * px - 5, backgroundColor: tw.down ? 'transparent' : SIDE_COLOR[tw.side as Side], opacity: tw.down ? 0.5 : 0.95 },
            tw.down && { borderColor: SIDE_COLOR[tw.side as Side], borderWidth: 1 },
          ]}
        >
          {tw.down ? <Text style={styles.x}>x</Text> : null}
        </View>
      ))}
      {icons.map((ic) => (
        <Icon key={`${ic.side}-${ic.role}`} icon={ic} label={labels[`${ic.side}-${ic.role}`]} size={size} px={px} durationMs={durationMs} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 12, overflow: 'hidden', alignSelf: 'center' },
  icon: { position: 'absolute', left: 0, top: 0, alignItems: 'center' },
  ring: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0008' },
  hot: { shadowColor: '#FFD34D', shadowOpacity: 1, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  tag: { marginTop: 1, backgroundColor: '#000B', borderRadius: 4, paddingHorizontal: 3, maxWidth: 74 },
  tagText: { fontSize: 8, fontWeight: 'bold' },
  tower: { position: 'absolute', width: 10, height: 10, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  x: { fontSize: 8, lineHeight: 9, color: '#fff' },
});
