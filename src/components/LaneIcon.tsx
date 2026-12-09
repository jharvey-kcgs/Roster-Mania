import { Image, View, type StyleProp, type ViewStyle } from 'react-native';

import { ROLE_LABELS, type Role } from '@/types/run';

// Lane icons: 256 px transparent PNGs (gold / brown) in assets/images/lanes/,
// cropped and centered so every role renders at the same visual size. They
// are drawn in their original colors on the dark theme, so don't tint them.
const ICONS: Record<Role, number> = {
  top: require('../../assets/images/lanes/top.png'),
  jungle: require('../../assets/images/lanes/jungle.png'),
  mid: require('../../assets/images/lanes/mid.png'),
  adc: require('../../assets/images/lanes/adc.png'),
  support: require('../../assets/images/lanes/support.png'),
};

/** The one size used for lane icons while drafting (team cards, team screen, your roster). */
export const LANE_ICON_SIZE = 28;

/**
 * The five images all fill their 256 px canvas, but Top, Mid and ADC are heavy framed
 * squares while Jungle and Support are slim shapes, so at the same size they look
 * bigger. Scale the heavy ones down a little so they read as the same size.
 * Tweak these numbers if one still looks off.
 */
const VISUAL_SCALE: Record<Role, number> = { top: 0.82, jungle: 1, mid: 0.82, adc: 0.82, support: 1 };

type Props = {
  role: Role;
  size?: number;
  /** Faded, for a roster slot that isn't filled yet. */
  dimmed?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function LaneIcon({ role, size = LANE_ICON_SIZE, dimmed = false, style }: Props) {
  const inner = Math.round(size * VISUAL_SCALE[role]);
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: dimmed ? 0.35 : 1 }, style]}>
      <Image
        source={ICONS[role]}
        accessibilityLabel={ROLE_LABELS[role]}
        resizeMode="contain"
        style={{ width: inner, height: inner }}
      />
    </View>
  );
}
