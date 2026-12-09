import { Image, type ImageStyle, type StyleProp } from 'react-native';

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

type Props = {
  role: Role;
  size?: number;
  /** Faded, for a roster slot that isn't filled yet. */
  dimmed?: boolean;
  style?: StyleProp<ImageStyle>;
};

export function LaneIcon({ role, size = LANE_ICON_SIZE, dimmed = false, style }: Props) {
  return (
    <Image
      source={ICONS[role]}
      accessibilityLabel={ROLE_LABELS[role]}
      resizeMode="contain"
      style={[{ width: size, height: size, opacity: dimmed ? 0.35 : 1 }, style]}
    />
  );
}
