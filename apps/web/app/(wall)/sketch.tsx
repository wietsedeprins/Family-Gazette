import type { EditionPageArrangements, PageSketch } from '@fgos/contracts';
import styles from './wall.module.css';

/** A page before it is made. The words below it are for who cannot see it. */
export function Sketch(props: {
  sketch: PageSketch;
  page: Pick<EditionPageArrangements, 'widthMm' | 'heightMm' | 'photos'>;
  label: string;
}) {
  const { sketch, page, label } = props;
  const { widthMm: width, heightMm: height } = page;
  const urls = new Map(page.photos.map(({ mediaId, url }) => [mediaId, url]));
  return (
    <svg
      className={styles.sketch}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      style={{ background: sketch.ground }}
    >
      {sketch.shapes.map(({ x, y, w, h, color }, at) => (
        <rect key={at} x={x} y={y} width={w} height={h} fill={color} />
      ))}
      {sketch.photos.map(({ mediaId, x, y, w, h }) => (
        <image key={mediaId} href={urls.get(mediaId)} x={x} y={y} width={w} height={h} />
      ))}
      {sketch.texts.map(({ text, x, y, size, color, large }, at) => (
        <text
          key={at}
          className={large ? styles.display : undefined}
          x={x}
          y={y}
          fontSize={size}
          fill={color}
        >
          {text}
        </text>
      ))}
    </svg>
  );
}
