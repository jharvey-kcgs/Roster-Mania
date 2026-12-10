import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import type { IconState } from '@/engine/mapTimeline';
import { pitsAt, towersAt, type MapTimeline } from '@/engine/mapTimeline';
import type { MatchResult } from '@/engine/matchSim';
import { DrakeIcon } from '@/components/DrakeIcon';
import { SIDE_COLOR } from '@/theme/sides';
import type { Side } from '@/types/season';

const MAP = require('../../assets/images/minimap.png');
const AURA = { baron: '#B06BFF', elder: '#FFB347' } as const;

export type MapLabel = { champion: string };
const PIT_STYLE = {
  baron: { c: '#B06BFF', img: require('../../assets/images/objectives/baron.png') },
  herald: { c: '#8E7CFF', img: require('../../assets/images/objectives/herald.png') },
  grubs: { c: '#7A5BD6', img: require('../../assets/images/objectives/grub.png') },
  dragon: { c: '#E8A33D', img: null },
  elder: { c: '#FF7A3D', img: require('../../assets/images/objectives/elder.png') },
} as const;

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
    <Animated.View style={[styles.icon, { width: size, transform: [{ translateX: x }, { translateY: y }] }]}>
      <View style={[styles.ring, { borderColor: icon.dead ? '#666' : ring, width: size, height: size, borderRadius: size * 0.22 }, icon.hot && styles.hot]}>
        <View style={{ opacity: icon.dead ? 0.5 : 1 }}>
          <ChampionIcon champion={label.champion} size={size - 4} />
        </View>
        {icon.dead ? (
          <View style={[styles.deadOverlay, { borderRadius: size * 0.2 }]}>
            <Text style={[styles.deadX, { fontSize: size * 0.6 }]}>✕</Text>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

// The minimap: ten champion icons that run to the fights and objectives, turrets that fade as they fall.
export function MatchMap({
  icons,
  timeline,
  match,
  t,
  labels,
  px,
  durationMs = 400,
}: {
  icons: IconState[];
  timeline: MapTimeline;
  match: MatchResult;
  t: number;
  labels: Record<string, MapLabel>;
  px: number;
  durationMs?: number;
}) {
  const size = Math.round(px * 0.1);
  const tower = Math.round(px * 0.035);
  const pit = Math.round(px * 0.09);
  return (
    <View style={[styles.wrap, { width: px, height: px }]}>
      <Image source={MAP} style={{ width: px, height: px }} resizeMode="cover" />
      {towersAt(timeline, t).map((tw, i) => (
        <View
          key={i}
          style={[
            styles.tower,
            { width: tower, height: tower, left: tw.at.x * px - tower / 2, top: tw.at.y * px - tower / 2, borderWidth: 1.5, borderColor: '#FFF', backgroundColor: tw.down ? 'transparent' : SIDE_COLOR[tw.side as Side], opacity: tw.down ? 0.5 : 0.95 },
            tw.down && { borderColor: SIDE_COLOR[tw.side as Side], borderWidth: 1.5, borderStyle: 'dashed' },
          ]}
        >
          {tw.down ? <Text style={[styles.x, { fontSize: tower * 0.8 }]}>✕</Text> : null}
        </View>
      ))}
      {pitsAt(match, t).map((p) => (
        <View
          key={p.key}
          style={[styles.pit, { width: pit, height: pit, borderRadius: pit / 2, left: p.at.x * px - pit / 2, top: p.at.y * px - pit / 2, borderColor: PIT_STYLE[p.key].c }]}
        >
          {PIT_STYLE[p.key].img ? (
            <Image source={PIT_STYLE[p.key].img} style={{ width: pit - 5, height: pit - 5, borderRadius: (pit - 5) / 2 }} />
          ) : p.drake ? (
            <DrakeIcon kind={p.drake} size={pit - 6} />
          ) : null}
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
  deadOverlay: { ...StyleSheet.absoluteFill, backgroundColor: '#000A', alignItems: 'center', justifyContent: 'center' },
  deadX: { color: '#FF5A5A', fontWeight: 'bold' },
  pit: { position: 'absolute', borderWidth: 2.5, backgroundColor: '#000C', alignItems: 'center', justifyContent: 'center' },
  tower: { position: 'absolute', borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  x: { color: '#fff', fontWeight: 'bold' },
});
