import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import type { IconState } from '@/engine/mapTimeline';
import { flashesAt, inhibsAt, pitsAt, towersAt, type MapTimeline } from '@/engine/mapTimeline';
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

// The recall art, scaled down and pulsing above the head of a champion who is recalling.
const RECALL_IMG = require('../../assets/images/recall.png');
function RecallMark({ size }: { size: number }) {
  const pulse = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.6, duration: 450, useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [pulse]);
  const d = Math.round(size * 0.62);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -d * 0.85, alignSelf: 'center', width: d, height: d, borderRadius: d / 2, overflow: 'hidden', borderWidth: 1, borderColor: '#9FDcff', opacity: pulse }}>
      <Image source={RECALL_IMG} style={{ width: d, height: d }} resizeMode="cover" />
    </Animated.View>
  );
}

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
        {icon.recall === 'channel' ? <RecallMark size={size} /> : null}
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
  showFlashes = true,
}: {
  icons: IconState[];
  timeline: MapTimeline;
  match: MatchResult;
  t: number;
  labels: Record<string, MapLabel>;
  px: number;
  durationMs?: number;
  showFlashes?: boolean;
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
      {inhibsAt(timeline, t).map((ib, i) => {
        const sz = Math.round(tower * 0.8);
        return (
          <View
            key={`inhib-${i}`}
            style={[
              styles.tower,
              { width: sz, height: sz, left: ib.at.x * px - sz / 2, top: ib.at.y * px - sz / 2, borderRadius: sz / 2, transform: [{ rotate: '45deg' }], borderWidth: 1.5, borderColor: '#FFF', backgroundColor: ib.down ? 'transparent' : SIDE_COLOR[ib.side as Side], opacity: ib.down ? 0.55 : 0.95 },
              ib.down && { borderColor: SIDE_COLOR[ib.side as Side], borderStyle: 'dashed' },
            ]}
          />
        );
      })}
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
      {showFlashes
        ? flashesAt(timeline, match, t).map((f, n) => {
            const base = f.kind === 'kill' ? size * 0.9 : f.kind === 'objective' ? pit * 1.1 : tower * 2.2;
            const d = base * (1 + f.age * (f.kind === 'kill' ? 0.9 : 1.6));
            return (
              <View
                key={`${f.key}-${n}`}
                pointerEvents="none"
                style={[styles.flash, { width: d, height: d, borderRadius: d / 2, left: f.x * px - d / 2, top: f.y * px - d / 2, borderColor: SIDE_COLOR[f.side], opacity: 1 - f.age * 0.9, borderWidth: f.kind === 'objective' ? 4 : 3 }]}
              >
                {f.kind === 'kill' ? <Text style={[styles.flashX, { fontSize: d * 0.55, color: SIDE_COLOR[f.side] }]}>✕</Text> : null}
              </View>
            );
          })
        : null}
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
  flash: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF18' },
  flashX: { fontWeight: 'bold' },
  pit: { position: 'absolute', borderWidth: 2.5, backgroundColor: '#000C', alignItems: 'center', justifyContent: 'center' },
  tower: { position: 'absolute', borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  x: { color: '#fff', fontWeight: 'bold' },
});
