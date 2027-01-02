import {
  cornerOf,
  type CropCorner,
  cropCornerLabels,
  cropCorners,
  type CropShape,
  cropShapeLabels,
  cropShapes,
  describeLevel,
  describeProblem,
  editPhoto,
  editProblems,
  isUntouched,
  type Media,
  mediaSchema,
  moveCrop,
  photoColorMatrix,
  type PhotoCrop,
  type PhotoEdit,
  photoEditStateSchema,
  photoLevelMax,
  photoLevels,
  resizeCrop,
  shapeCrop,
  shapeOf,
  turnedSize,
  turnEdit,
  turnShape,
  untouchedPhoto,
} from '@fgos/contracts';
import {
  colors,
  cropCornerSvg,
  cropShapeSvg,
  darkroomColors,
  dryingLineSvg,
  turnSvg,
} from '@fgos/design';
import { Canvas, ColorMatrix, Image, useImage } from '@shopify/react-native-skia';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { enlarge, fitInside, shownPart } from '../lib/enlarge';
import { useSession } from '../lib/session';
import { useDrag } from '../lib/use-drag';
import { Action } from './action';
import { lineText, Peg } from './line';

const hidden = { accessible: false, importantForAccessibility: 'no-hide-descendants' } as const;
const PAPER = { side: 11, bottom: 24 };
/** Wall to the left and right of the paper, enough for the corners that stick out. */
const ROOM = 18;
const again = 'Dat lukte niet. Probeer het opnieuw.';

interface Props {
  media: Media;
  close: () => void;
  /** Gets the photo that takes the place of this one. */
  done: (media: Media) => void;
}

/** The darkroom, over the message that is being written, so nothing of that message gets lost. */
export const Darkroom = (props: Props) => (
  <Modal visible animationType="slide" onRequestClose={props.close}>
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Room {...props} />
    </SafeAreaProvider>
  </Modal>
);

function Room({ media, close, done }: Props) {
  const { client } = useSession();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [original, setOriginal] = useState<Media>();
  const [edit, setEdit] = useState<PhotoEdit>(untouchedPhoto);
  const [shape, setShape] = useState<CropShape>('free');
  const [cutting, setCutting] = useState(true);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const left = useRef(false);
  const path = `/media/${encodeURIComponent(media.id)}`;

  useEffect(() => {
    left.current = false;
    void client.request(`${path}/edit`, { schema: photoEditStateSchema }).then((result) => {
      if (left.current) return;
      if (!result.ok) return setProblem(describeProblem(result.status, editProblems));
      const { original, edit } = result.data;
      setOriginal(original);
      if (!edit || !original.width || !original.height) return;
      setEdit(edit);
      setShape(shapeOf(edit, { width: original.width, height: original.height }));
    });
    return () => {
      left.current = true;
    };
  }, [client, path]);

  const save = async () => {
    setBusy(true);
    setProblem(undefined);
    const result = await editPhoto(
      () => client.request(`${path}/edits`, { method: 'POST', body: edit, schema: mediaSchema }),
      (id) => client.request(`/media/${encodeURIComponent(id)}`, { schema: mediaSchema }),
    ).catch(() => undefined);
    if (left.current) return;
    setBusy(false);
    if (result?.ok) done(result.media);
    else setProblem(result?.problem ?? again);
  };

  const size =
    original?.width && original.height
      ? { width: original.width, height: original.height }
      : undefined;
  const still = !size || busy;
  const choose = (next: CropShape) => {
    setShape(next);
    if (!size) return;
    setEdit((now) => ({
      ...now,
      crop: shapeCrop(now.crop, next, turnedSize(size, now.turn)),
    }));
  };
  const turn = (to: 'left' | 'right') => {
    setEdit((now) => turnEdit(now, to));
    setShape(turnShape);
  };
  const reset = () => {
    setEdit(untouchedPhoto);
    setShape('free');
  };

  return (
    <View style={[styles.wall, { paddingTop: insets.top + 6 }]}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Terug naar je bericht"
          onPress={close}
          style={styles.back}
        >
          <SvgXml xml={backSvg} width={44} height={44} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          In de donkere kamer
        </Text>
      </View>
      <View style={styles.line} {...hidden}>
        <SvgXml xml={dryingLineSvg} width={window.width} height={26} />
      </View>
      <View
        style={styles.room}
        onLayout={({ nativeEvent: { layout } }) =>
          setRoom({
            width: layout.width - 2 * (ROOM + PAPER.side),
            height: layout.height - PAPER.side - PAPER.bottom,
          })
        }
      >
        {original && size && room.height > 0 ? (
          <Enlargement
            original={original}
            size={size}
            edit={edit}
            shape={shape}
            room={room}
            cutting={cutting}
            still={still}
            change={(crop) => setEdit((now) => ({ ...now, crop }))}
            fail={() => setProblem(again)}
          />
        ) : (
          !problem && <ActivityIndicator color={colors.paper} size="large" />
        )}
      </View>
      <ScrollView
        style={styles.panel}
        contentContainerStyle={[styles.panelInner, { paddingBottom: insets.bottom + 8 }]}
        bounces={false}
      >
        <View style={styles.tabs} accessibilityRole="tablist">
          {[true, false].map((tab) => (
            <Pressable
              key={String(tab)}
              accessibilityRole="tab"
              accessibilityState={{ selected: cutting === tab }}
              onPress={() => setCutting(tab)}
              style={[styles.tab, cutting === tab && styles.chosen]}
            >
              <Text style={[styles.tabText, cutting === tab && styles.light]}>
                {tab ? 'Uitsnede' : 'Licht en kleur'}
              </Text>
            </Pressable>
          ))}
        </View>
        {cutting ? (
          <>
            <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Uitsnede">
              {cropShapes.map((option) => {
                const checked = option === shape;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ checked, disabled: still }}
                    disabled={still}
                    onPress={() => choose(option)}
                    style={[styles.choice, checked && styles.chosen]}
                  >
                    <SvgXml
                      xml={cropShapeSvg(option, checked ? colors.paper : colors.night)}
                      width={30}
                      height={22}
                    />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.choiceText, checked && styles.light]}
                    >
                      {cropShapeLabels[option]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.row}>
              {(['left', 'right'] as const).map((to) => (
                <Pressable
                  key={to}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: still }}
                  disabled={still}
                  onPress={() => turn(to)}
                  style={({ pressed }) => [styles.turn, pressed && styles.pressed]}
                >
                  <SvgXml xml={turnSvg(to, colors.night)} width={26} height={26} />
                  <Text style={lineText.strong}>
                    {to === 'left' ? 'Draai links' : 'Draai rechts'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          photoLevels.map(([level, label]) => (
            <Level
              key={level}
              label={label}
              value={edit[level]}
              still={still}
              change={(value) => setEdit((now) => ({ ...now, [level]: value }))}
            />
          ))
        )}
        {problem && (
          <Text accessibilityRole="alert" style={lineText.problem}>
            {problem}
          </Text>
        )}
        <View>
          {size && (
            <Action
              label="Bewaar deze foto"
              tone="primary"
              busy={busy}
              onPress={() => void save()}
            />
          )}
          {size && !isUntouched(edit) && !busy ? (
            <Action label="Zet alles terug" tone="link" onPress={reset} />
          ) : (
            <View style={styles.noReset} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/** The photo on its paper, drawn with the same step of colour as in print. */
function Enlargement(props: {
  original: Media;
  size: { width: number; height: number };
  edit: PhotoEdit;
  shape: CropShape;
  room: { width: number; height: number };
  cutting: boolean;
  still: boolean;
  change: (crop: PhotoCrop) => void;
  fail: () => void;
}) {
  const { original, size, edit, shape, room, cutting, still, change, fail } = props;
  const image = useImage(original.displayUrl, useLatest(fail));
  const turned = turnedSize(size, edit.turn);
  const part = shownPart(edit, cutting);
  const shown = { width: part.width * turned.width, height: part.height * turned.height };
  const paper = fitInside(shown, room);
  const { x, y, width, height, middle } = enlarge(size, edit.turn, part, paper);
  const crop = {
    left: edit.crop.x * paper.width,
    top: edit.crop.y * paper.height,
    width: edit.crop.width * paper.width,
    height: edit.crop.height * paper.height,
  };
  return (
    <View style={styles.paper}>
      <Peg style={{ left: '18%' }} />
      <Peg style={{ right: '18%' }} />
      <View style={[styles.photo, paper]}>
        <View style={[styles.clip, paper]}>
          <Canvas
            style={paper}
            accessible
            accessibilityRole="image"
            accessibilityLabel="De foto die je bewerkt"
          >
            {image && (
              <Image
                image={image}
                x={x}
                y={y}
                width={width}
                height={height}
                fit="fill"
                origin={middle}
                transform={[{ rotate: (edit.turn * Math.PI) / 180 }]}
              >
                <ColorMatrix matrix={photoColorMatrix(edit)} />
              </Image>
            )}
          </Canvas>
          {cutting && (
            <View style={styles.cover} pointerEvents="none">
              <View style={[styles.shade, { height: crop.top, width: '100%' }]} />
              <View style={[styles.shade, { top: crop.top + crop.height, bottom: 0, right: 0 }]} />
              <View
                style={[styles.shade, { top: crop.top, height: crop.height, width: crop.left }]}
              />
              <View
                style={[
                  styles.shade,
                  { top: crop.top, height: crop.height, left: crop.left + crop.width, right: 0 },
                ]}
              />
            </View>
          )}
        </View>
        {cutting && !still && (
          <View style={[styles.crop, crop]}>
            <Frame crop={edit.crop} paper={paper} change={change} />
            {cropCorners.map((corner) => (
              <Corner
                key={corner}
                corner={corner}
                crop={edit.crop}
                paper={paper}
                change={(from, right, down) => {
                  const at = cornerOf(from, corner);
                  const to = { x: at.x + right, y: at.y + down };
                  change(resizeCrop(from, corner, to, shape, turned));
                }}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** A function that stays the same and does what the newest version says. */
function useLatest(act: () => void): () => void {
  const latest = useRef(act);
  useEffect(() => {
    latest.current = act;
  });
  return useCallback(() => latest.current(), []);
}

interface DragProps {
  crop: PhotoCrop;
  paper: { width: number; height: number };
}

/** The inside of the crop, with thirds to put a face on. Dragging it moves the whole crop. */
function Frame(props: DragProps & { change: (crop: PhotoCrop) => void }) {
  const { crop, paper, change } = props;
  const from = useRef(crop);
  const drag = useDrag({
    start: () => (from.current = crop),
    move: (right, down) => change(moveCrop(from.current, right / paper.width, down / paper.height)),
  });
  const steps = {
    left: ['Naar links', -0.05, 0],
    right: ['Naar rechts', 0.05, 0],
    up: ['Naar boven', 0, -0.05],
    down: ['Naar onder', 0, 0.05],
  } as const;
  return (
    <View
      {...drag}
      style={styles.frame}
      accessible
      accessibilityLabel="Uitsnede verschuiven"
      accessibilityActions={Object.entries(steps).map(([name, [label]]) => ({ name, label }))}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        const step = steps[actionName as keyof typeof steps];
        if (step) change(moveCrop(crop, step[1], step[2]));
      }}
    >
      {(['33.33%', '66.66%'] as const).map((at) => (
        <View key={at} style={[styles.third, { left: at, top: 0, bottom: 0, width: 1.5 }]} />
      ))}
      {(['33.33%', '66.66%'] as const).map((at) => (
        <View key={at} style={[styles.third, { top: at, left: 0, right: 0, height: 1.5 }]} />
      ))}
    </View>
  );
}

const cornerPlaces = {
  topLeft: { top: -18, left: -18, transform: [{ rotate: '0deg' }] },
  topRight: { top: -18, right: -18, transform: [{ rotate: '90deg' }] },
  bottomRight: { bottom: -18, right: -18, transform: [{ rotate: '180deg' }] },
  bottomLeft: { bottom: -18, left: -18, transform: [{ rotate: '270deg' }] },
} as const;

function Corner(
  props: DragProps & {
    corner: CropCorner;
    change: (from: PhotoCrop, right: number, down: number) => void;
  },
) {
  const { corner, crop, paper, change } = props;
  const from = useRef(crop);
  const drag = useDrag({
    start: () => (from.current = crop),
    move: (right, down) => change(from.current, right / paper.width, down / paper.height),
  });
  // Out of the crop for the corners on the right is to the right, and so on.
  const out = {
    x: corner === 'topLeft' || corner === 'bottomLeft' ? -0.05 : 0.05,
    y: corner === 'topLeft' || corner === 'topRight' ? -0.05 : 0.05,
  };
  return (
    <View
      {...drag}
      style={[styles.corner, cornerPlaces[corner]]}
      accessible
      accessibilityLabel={`${cropCornerLabels[corner]} verzetten`}
      accessibilityActions={[
        { name: 'larger', label: 'Uitsnede groter' },
        { name: 'smaller', label: 'Uitsnede kleiner' },
      ]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        const way = actionName === 'larger' ? 1 : -1;
        change(crop, way * out.x, way * out.y);
      }}
    >
      <View pointerEvents="none">
        <SvgXml xml={cropCornerSvg} width={44} height={44} />
      </View>
    </View>
  );
}

const THUMB = 32;
const inRange = (value: number) =>
  Math.round(Math.min(photoLevelMax, Math.max(-photoLevelMax, value)));

function Level(props: {
  label: string;
  value: number;
  still: boolean;
  change: (value: number) => void;
}) {
  const { label, value, still, change } = props;
  const [width, setWidth] = useState(0);
  const from = useRef(value);
  const track = Math.max(1, width - THUMB);
  const perPoint = (2 * photoLevelMax) / track;
  const drag = useDrag({
    start: ({ nativeEvent }) => {
      const touched = inRange((nativeEvent.locationX - THUMB / 2) * perPoint - photoLevelMax);
      // A finger on the knob takes it along from where it is.
      const onKnob = Math.abs(touched - value) * (track / (2 * photoLevelMax)) <= THUMB;
      from.current = onKnob ? value : touched;
      if (!onKnob && !still) change(touched);
    },
    move: (right) => {
      if (!still) change(inRange(from.current + right * perPoint));
    },
    letGo: (right, down) => Math.abs(down) > Math.abs(right),
  });
  const step = (by: number) => {
    if (!still) change(inRange(value + by));
  };
  return (
    <View>
      <View style={styles.levelTop} {...hidden}>
        <Text style={lineText.strong}>{label}</Text>
        <Text style={lineText.strong}>{describeLevel(value)}</Text>
      </View>
      <View
        {...drag}
        style={styles.level}
        onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityState={{ disabled: still }}
        accessibilityValue={{
          min: -photoLevelMax,
          max: photoLevelMax,
          now: value,
          text: describeLevel(value),
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) =>
          step(actionName === 'increment' ? 5 : -5)
        }
      >
        <View style={styles.track} pointerEvents="none" />
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: ((value + photoLevelMax) / (2 * photoLevelMax)) * track }]}
        />
      </View>
    </View>
  );
}

const backSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path d="M26 12L15 22l11 10" fill="none" stroke="${colors.paper}" stroke-width="5"/></svg>`;
const column = { width: '100%', maxWidth: 600, alignSelf: 'center' } as const;

const styles = StyleSheet.create({
  wall: { flex: 1, backgroundColor: darkroomColors.wall },
  top: {
    ...column,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 20,
    paddingLeft: 6,
  },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    color: colors.paper,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 28,
    lineHeight: 33,
  },
  line: { height: 20, marginTop: 8 },
  room: { ...column, flex: 1, alignItems: 'center', paddingHorizontal: ROOM, marginBottom: 18 },
  paper: {
    paddingTop: PAPER.side,
    paddingHorizontal: PAPER.side,
    paddingBottom: PAPER.bottom,
    backgroundColor: colors.paper,
  },
  photo: { backgroundColor: colors.noon },
  clip: { overflow: 'hidden' },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  shade: { position: 'absolute', left: 0, backgroundColor: darkroomColors.shade },
  crop: { position: 'absolute' },
  frame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 3,
    borderColor: colors.lamp,
  },
  third: { position: 'absolute', backgroundColor: 'rgba(255, 255, 255, 0.72)' },
  corner: { position: 'absolute', width: 44, height: 44 },
  panel: { flexGrow: 0, flexShrink: 0, maxHeight: '58%', backgroundColor: darkroomColors.panel },
  panelInner: { ...column, gap: 14, paddingTop: 16, paddingHorizontal: 20 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 12, backgroundColor: colors.paper },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  tabText: { ...lineText.strong, fontSize: 17, textAlign: 'center' },
  chosen: { backgroundColor: colors.night },
  light: { color: colors.paper },
  row: { flexDirection: 'row', gap: 8 },
  choice: {
    flex: 1,
    minHeight: 66,
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  choiceText: { ...lineText.strong, fontSize: 15 },
  turn: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.paper,
  },
  pressed: { opacity: 0.8 },
  noReset: { height: 48 },
  levelTop: { flexDirection: 'row', justifyContent: 'space-between' },
  level: { height: 44, justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.night },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderWidth: 4,
    borderColor: colors.night,
    borderRadius: THUMB / 2,
    backgroundColor: colors.lamp,
  },
});
