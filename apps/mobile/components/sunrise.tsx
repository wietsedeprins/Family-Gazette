import { colors } from '@fgos/design';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** The sky behind the street, from night at the top to dawn at the rooftops. */
export function Sunrise() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.night} />
          <Stop offset="0.5" stopColor={colors.dusk} />
          <Stop offset="0.85" stopColor={colors.apricot} />
          <Stop offset="1" stopColor={colors.dawn} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sky)" />
    </Svg>
  );
}
