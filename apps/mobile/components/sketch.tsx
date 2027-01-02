import type { EditionPageArrangements, PageSketch } from '@fgos/contracts';
import Svg, { Image, Rect, Text } from 'react-native-svg';

/** A page before it is made, drawn from the same measures as the printed one. */
export function Sketch(props: {
  sketch: PageSketch;
  page: Pick<EditionPageArrangements, 'widthMm' | 'heightMm' | 'photos'>;
  width: number;
}) {
  const { sketch, page, width } = props;
  const { widthMm, heightMm } = page;
  const urls = new Map(page.photos.map(({ mediaId, url }) => [mediaId, url]));
  return (
    <Svg
      viewBox={`0 0 ${widthMm} ${heightMm}`}
      width={width}
      height={(width * heightMm) / widthMm}
      style={{ backgroundColor: sketch.ground }}
    >
      {sketch.shapes.map(({ x, y, w, h, color }, at) => (
        <Rect key={at} x={x} y={y} width={w} height={h} fill={color} />
      ))}
      {sketch.photos.map(({ mediaId, x, y, w, h }) => (
        <Image key={mediaId} href={urls.get(mediaId) ?? ''} x={x} y={y} width={w} height={h} />
      ))}
      {sketch.texts.map(({ text, x, y, size, color, large }, at) => (
        <Text
          key={at}
          x={x}
          y={y}
          fontSize={size}
          fill={color}
          fontFamily={large ? 'Caprasimo_400Regular' : 'NunitoSans_800ExtraBold'}
        >
          {text}
        </Text>
      ))}
    </Svg>
  );
}
