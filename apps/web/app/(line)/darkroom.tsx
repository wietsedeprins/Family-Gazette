'use client';

import {
  cornerOf,
  cropCornerLabels,
  cropCorners,
  type CropCorner,
  cropPixels,
  cropShapeLabels,
  cropShapes,
  type CropShape,
  darkroomText,
  describeLevel,
  describeProblem,
  editPhoto,
  editProblems,
  isUntouched,
  type Media,
  moveCrop,
  photoColorMatrix,
  type PhotoCrop,
  type PhotoEdit,
  photoLevelMax,
  photoLevels,
  resizeCrop,
  shapeCrop,
  shapeOf,
  turnedSize,
  turnEdit,
  turnShape,
  untouchedPhoto,
  wholePhoto,
} from '@fgos/contracts';
import { cropShapeSvg, turnSvg } from '@fgos/design';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { checkUpload, developPhoto, openPhoto } from '../../lib/content-actions';
import street from '../(street)/street.module.css';
import styles from './darkroom.module.css';

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** An icon in the colour of the words next to it. */
const Icon = ({ svg }: { svg: string }) => (
  <span className={styles.icon} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
);

/**
 * The darkroom, over the message that is being written, so nothing of that message gets lost.
 * `done` gets the photo that takes the place of this one.
 */
export function Darkroom(props: {
  media: Media;
  /** Small pictures of the other photos of the message, to hang on the line. */
  others: readonly string[];
  close: () => void;
  done: (media: Media) => void;
}) {
  const { media, others, close, done } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [original, setOriginal] = useState<Media>();
  const [edit, setEdit] = useState<PhotoEdit>(untouchedPhoto);
  const [shape, setShape] = useState<CropShape>('free');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const left = useRef(false);

  // A layout effect, because a dialog can only give the focus back while it is on the page.
  useLayoutEffect(() => {
    const opened = dialog.current;
    if (!opened?.open) opened?.showModal();
    left.current = false;
    // The page behind it should not scroll along.
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      left.current = true;
      document.documentElement.style.overflow = overflow;
      // Gives the keyboard back to the button that opened it.
      opened?.close();
    };
  }, []);

  useEffect(() => {
    let gone = false;
    void openPhoto(media.id)
      .catch(() => ({ ok: false, status: undefined }) as const)
      .then((result) => {
        if (gone) return;
        if (!result.ok) return setProblem(describeProblem(result.status, editProblems));
        const { original, edit } = result.data;
        setOriginal(original);
        if (!edit || !original.width || !original.height) return;
        setEdit(edit);
        setShape(shapeOf(edit, { width: original.width, height: original.height }));
      });
    return () => {
      gone = true;
    };
  }, [media.id]);

  async function save() {
    setBusy(true);
    setProblem(undefined);
    const result = await editPhoto(() => developPhoto(media.id, edit), checkUpload).catch(
      () => undefined,
    );
    if (left.current) return;
    setBusy(false);
    if (result?.ok) done(result.media);
    else setProblem(result?.problem ?? 'Dat lukte niet. Probeer het opnieuw.');
  }

  const size =
    original?.width && original.height
      ? turnedSize({ width: original.width, height: original.height }, edit.turn)
      : undefined;
  const choose = (next: CropShape) => {
    setShape(next);
    if (size) setEdit((now) => ({ ...now, crop: shapeCrop(now.crop, next, size) }));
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
    <dialog
      ref={dialog}
      className={styles.room}
      aria-labelledby="darkroom"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={({ currentTarget }) => {
        if (!currentTarget.open) close();
      }}
    >
      <div className={styles.wall}>
        <header className={styles.top}>
          <span className={styles.logo}>Family Gazette</span>
          <button type="button" className={street.link} onClick={close}>
            Terug naar je bericht
          </button>
        </header>
        <div className={styles.intro}>
          <h1 id="darkroom">In de donkere kamer</h1>
          <p>{darkroomText}</p>
        </div>
        <div className={styles.line} aria-hidden="true">
          <div className={styles.drying}>
            {others.slice(0, 2).map((thumbnail) => (
              <span key={thumbnail} className={styles.small}>
                <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
                <img src={thumbnail} alt="" />
              </span>
            ))}
          </div>
        </div>
        <div className={styles.work}>
          <div className={styles.table}>
            <img
              className={styles.enlarger}
              src="/drawings/enlarger.svg"
              width={300}
              height={176}
              alt=""
            />
            <div className={styles.beam} aria-hidden="true" />
            <div
              className={styles.paper}
              style={{ '--ratio': size ? size.width / size.height : 4 / 3 } as CSSProperties}
            >
              <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
              <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
              {original && size ? (
                <Enlargement
                  original={original}
                  size={size}
                  edit={edit}
                  shape={shape}
                  change={(crop) => setEdit((now) => ({ ...now, crop }))}
                />
              ) : (
                <div className={styles.waiting} role="status">
                  {problem ? '' : 'De foto wordt gehaald…'}
                </div>
              )}
            </div>
          </div>
          <div className={styles.panel}>
            <fieldset className={styles.shapes} disabled={!size || busy}>
              <legend>Uitsnede</legend>
              {cropShapes.map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="shape"
                    checked={shape === option}
                    onChange={() => choose(option)}
                  />
                  <Icon svg={cropShapeSvg(option, 'currentColor')} />
                  {cropShapeLabels[option]}
                </label>
              ))}
            </fieldset>
            <div className={styles.turns}>
              {(['left', 'right'] as const).map((to) => (
                <button key={to} type="button" disabled={!size || busy} onClick={() => turn(to)}>
                  <Icon svg={turnSvg(to, 'currentColor')} />
                  {to === 'left' ? 'Draai links' : 'Draai rechts'}
                </button>
              ))}
            </div>
            <div>
              {photoLevels.map(([level, label]) => (
                <div key={level} className={styles.level}>
                  <label htmlFor={level}>{label}</label>
                  <output htmlFor={level}>{describeLevel(edit[level])}</output>
                  <input
                    id={level}
                    type="range"
                    min={-photoLevelMax}
                    max={photoLevelMax}
                    value={edit[level]}
                    disabled={!size || busy}
                    onChange={({ target }) => {
                      const value = Number(target.value);
                      setEdit((now) => ({ ...now, [level]: value }));
                    }}
                  />
                </div>
              ))}
            </div>
            {problem && (
              <p role="alert" className={street.problem}>
                {problem}
              </p>
            )}
            <div className={styles.buttons}>
              <button
                type="button"
                className={street.button}
                disabled={!size || busy}
                onClick={() => void save()}
              >
                {busy ? 'Aan het ontwikkelen…' : 'Bewaar deze foto'}
              </button>
              <button
                type="button"
                className={street.link}
                disabled={busy || (isUntouched(edit) && shape === 'free')}
                onClick={reset}
              >
                Zet alles terug
              </button>
            </div>
          </div>
        </div>
        <div className={styles.bench} aria-hidden="true">
          <img src="/drawings/baths.svg" width={1000} height={70} alt="" />
        </div>
      </div>
    </dialog>
  );
}

/** The photo with its crop. Everything can be dragged, and moved with the arrow keys. */
function Enlargement(props: {
  original: Media;
  size: { width: number; height: number };
  edit: PhotoEdit;
  shape: CropShape;
  change: (crop: PhotoCrop) => void;
}) {
  const { original, size, edit, shape, change } = props;
  const { crop, turn } = edit;
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; crop: PhotoCrop }>(undefined);
  const { width, height } = cropPixels(crop, size);

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, crop };
  };
  /** How far the pointer went since it was put down, in parts of the photo. */
  const pulled = (event: PointerEvent<HTMLElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!drag.current || !box) return undefined;
    return {
      from: drag.current.crop,
      right: (event.clientX - drag.current.x) / box.width,
      down: (event.clientY - drag.current.y) / box.height,
    };
  };
  const stretch = (from: PhotoCrop, corner: CropCorner, right: number, down: number) => {
    const at = cornerOf(from, corner);
    change(resizeCrop(from, corner, { x: at.x + right, y: at.y + down }, shape, size));
  };
  const drop = () => (drag.current = undefined);
  const onKey = (event: KeyboardEvent, act: (right: number, down: number) => void) => {
    const arrow = arrows[event.key];
    if (!arrow) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.1 : 0.01;
    act(arrow[0] * step, arrow[1] * step);
  };

  const sideways = turn % 180 !== 0;
  const shown = crop === wholePhoto ? 'De hele foto' : `Uitsnede van ${width} bij ${height} punten`;
  return (
    <div ref={frame} className={styles.photo}>
      {/* The same step of colour as on paper, which the filters of CSS would round in between. */}
      <svg width="0" height="0" aria-hidden="true">
        <filter id="light" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={photoColorMatrix(edit).join(' ')} />
        </filter>
      </svg>
      <div className={styles.picture}>
        <img
          src={original.displayUrl ?? undefined}
          alt="De foto die je bewerkt"
          draggable={false}
          style={{
            width: sideways ? `${(100 * size.height) / size.width}%` : '100%',
            transform: `translate(-50%, -50%) rotate(${turn}deg)`,
            filter: 'url(#light)',
          }}
        />
        <div
          className={styles.shade}
          style={{
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.width * 100}%`,
            height: `${crop.height * 100}%`,
          }}
        />
      </div>
      <div
        className={styles.crop}
        style={{
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.width * 100}%`,
          height: `${crop.height * 100}%`,
        }}
      >
        <button
          type="button"
          className={styles.move}
          aria-label="Uitsnede verschuiven, met de pijltjes"
          aria-describedby="crop-size"
          onPointerDown={grab}
          onPointerMove={(event) => {
            const by = pulled(event);
            if (by) change(moveCrop(by.from, by.right, by.down));
          }}
          onPointerUp={drop}
          onPointerCancel={drop}
          onKeyDown={(event) => onKey(event, (right, down) => change(moveCrop(crop, right, down)))}
        />
        {cropCorners.map((corner) => (
          <button
            key={corner}
            type="button"
            className={styles.corner}
            data-corner={corner}
            aria-label={`${cropCornerLabels[corner]} verzetten, met de pijltjes`}
            aria-describedby="crop-size"
            onPointerDown={grab}
            onPointerMove={(event) => {
              const by = pulled(event);
              if (by) stretch(by.from, corner, by.right, by.down);
            }}
            onPointerUp={drop}
            onPointerCancel={drop}
            onKeyDown={(event) => onKey(event, (right, down) => stretch(crop, corner, right, down))}
          >
            <img src="/drawings/crop-corner.svg" width={44} height={44} alt="" draggable={false} />
          </button>
        ))}
      </div>
      <p id="crop-size" className={styles.unseen}>
        {shown}
      </p>
    </div>
  );
}
