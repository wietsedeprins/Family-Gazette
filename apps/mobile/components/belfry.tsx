import {
  belfryColors,
  belfrySceneAspectRatio,
  belfrySceneSvg,
  bellArchAspectRatio,
  bellArchSvgs,
  colors,
} from '@fgos/design';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

const ARCH = 104;

/** One floor of the belfry: a bell in its arch, and the switch that lets it ring. */
export function BellFloor(props: {
  title: string;
  text: string;
  rings: boolean;
  onChange: (rings: boolean) => void;
}) {
  const { title, text, rings, onChange } = props;
  return (
    <View style={styles.floor}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <SvgXml
          xml={rings ? bellArchSvgs.on : bellArchSvgs.off}
          width={ARCH * bellArchAspectRatio}
          height={ARCH}
        />
      </View>
      <View style={styles.words}>
        <Text style={belfryText.heading}>{title}</Text>
        <Text style={belfryText.body}>{text}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        accessibilityHint={text}
        value={rings}
        onValueChange={onChange}
        trackColor={{ true: colors.night, false: belfryColors.off }}
        ios_backgroundColor={belfryColors.off}
        thumbColor={colors.paper}
      />
    </View>
  );
}

/** The tower above the roofs, never so high that the question below it is off the screen. */
export function BelfryScene({ width }: { width: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <SvgXml xml={belfrySceneSvg} width={width} height={width / belfrySceneAspectRatio} />
    </View>
  );
}

const body = {
  color: colors.night,
  fontFamily: 'NunitoSans_500Medium',
  fontSize: 17,
  lineHeight: 23,
} as const;
export const belfryText = StyleSheet.create({
  body,
  strong: { ...body, fontFamily: 'NunitoSans_800ExtraBold' },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 21,
    lineHeight: 25,
  },
  title: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 33,
    lineHeight: 38,
  },
  problem: {
    ...body,
    padding: 14,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
  },
});

const styles = StyleSheet.create({
  floor: {
    minHeight: 124,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingTop: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 10,
    borderBottomColor: belfryColors.ledge,
  },
  words: { flex: 1, gap: 2, paddingBottom: 10 },
});
