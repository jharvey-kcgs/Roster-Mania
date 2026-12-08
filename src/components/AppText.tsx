import { StyleSheet, Text as RNText, type TextProps } from 'react-native';

import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';

// Drop-in replacement for React Native's <Text>: applies Rajdhani. Every
// screen imports Text from here. Any fontWeight of 600 or more (or 'bold')
// picks the Bold file; everything else uses Regular.
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const weight = flat.fontWeight;
  const isBold = weight === 'bold' || Number(weight) >= 600;

  return (
    <RNText
      {...rest}
      style={[
        { color: colors.text },
        style,
        // fontWeight is reset so Android doesn't synthesize a second bold
        // on top of the bold font file.
        { fontFamily: isBold ? fonts.bold : fonts.regular, fontWeight: 'normal' },
      ]}
    />
  );
}

export const AppText = Text;
