import { colors, postmarkAspectRatio, postmarkSvg, stampAspectRatio, stampSvg } from '@fgos/design';
import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { PostForm, type PostFormProps } from './post-form';

/** A form as a postcard: title and stamp on top, address lines below. */
export function Postcard<T>({ title, ...form }: PostFormProps<T> & { title: string }) {
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View accessible={false}>
          <SvgXml xml={stampSvg} width={80} height={80 / stampAspectRatio} />
        </View>
      </View>
      <View accessible={false} style={styles.postmark}>
        <SvgXml xml={postmarkSvg} width={170} height={170 / postmarkAspectRatio} />
      </View>
      <PostForm {...form} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 22, paddingBottom: 12, backgroundColor: colors.paper },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  title: {
    flex: 1,
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 38,
    lineHeight: 42,
  },
  postmark: { marginTop: -10 },
});
