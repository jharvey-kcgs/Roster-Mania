import { Image, View, type StyleProp, type ViewStyle } from 'react-native';

import { ROLE_LABELS, type Role } from '@/types/run';

// Lane icons: 256 px transparent PNGs (gold / brown) in assets/images/lanes/,
// cropped to their artwork and centered; the framed squares (Top, Mid, ADC) are
// drawn a little smaller than the slim Jungle and Support so all five look the same size. They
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

const VISUAL_SCALE: Record<Role, number> = { top: 1, jungle: 1, mid: 1, adc: 1, support: 1 };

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
