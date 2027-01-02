import {
  checkPhoto,
  type ContentLimits,
  type Media,
  mediaSchema,
  movePhoto,
  uploadIntentSchema,
  uploadPhoto,
} from '@fgos/contracts';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { describeFile, sendFile } from './send-file';
import { useSession } from './session';

export interface Photo {
  key: string;
  /** Where the photo is on the phone; absent when it was already in the message. */
  uri?: string;
  media?: Media;
  /** From 0 to 1; 1 means that it arrived and is being made ready. */
  progress: number;
  problem?: string;
}

const AT_ONCE = 3;
const again = 'Dat lukte niet. Probeer het opnieuw.';

/** The photos of a message that someone is writing. Each one uploads as soon as it is chosen. */
export function usePhotos(familyId: string, limits: ContentLimits, initial: Media[]) {
  const { client } = useSession();
  const [photos, setPhotos] = useState<Photo[]>(() =>
    initial.map((media) => ({ key: media.id, media, progress: 1 })),
  );
  const uploads = useRef(new Map<string, AbortController>());
  const lanes = useRef<Promise<void>[]>([]);
  const started = useRef(0);

  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((upload) => upload.abort());
  }, []);

  const change = (key: string, changes: Partial<Photo>) =>
    setPhotos((all) => all.map((photo) => (photo.key === key ? { ...photo, ...changes } : photo)));

  async function upload(key: string, uri: string, abort: AbortController) {
    if (abort.signal.aborted) return;
    const check = checkPhoto(describeFile(uri), limits);
    if (!check.ok) return change(key, { problem: check.problem });
    const media = (id: string) => `/media/${encodeURIComponent(id)}`;
    const result = await uploadPhoto(check.upload, {
      request: (body) =>
        client.request(`/families/${encodeURIComponent(familyId)}/media`, {
          method: 'POST',
          body,
          schema: uploadIntentSchema,
        }),
      send: (intent) =>
        sendFile(uri, intent, (progress) => change(key, { progress }), abort.signal),
      complete: (id) =>
        client.request(`${media(id)}/complete`, { method: 'POST', schema: mediaSchema }),
      check: (id) => client.request(media(id), { schema: mediaSchema }),
    });
    change(key, result.ok ? { media: result.media } : { problem: result.problem });
  }

  /** A few at a time, so that a slow connection finishes some photos before starting others. */
  function start(key: string, uri: string) {
    const abort = new AbortController();
    uploads.current.set(key, abort);
    const lane = started.current++ % AT_ONCE;
    lanes.current[lane] = (lanes.current[lane] ?? Promise.resolve())
      .then(() => upload(key, uri, abort))
      .catch(() => change(key, { problem: again }));
  }

  const room = limits.imagesPerMessage - photos.length;

  /** Needs no permission: the phone only hands over what is chosen. */
  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      orderedSelection: true,
      selectionLimit: room,
      quality: 1,
      // JPEG with its colour profile, which prints better than the HEIC of an iPhone.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (result.canceled) return;
    const added = result.assets.slice(0, room).map(({ uri }) => ({
      key: `${Date.now()}-${started.current}-${uri}`,
      uri,
      progress: 0,
    }));
    setPhotos((all) => [...all, ...added]);
    for (const { key, uri } of added) start(key, uri);
  }

  function retry({ key, uri }: Photo) {
    if (!uri) return;
    setPhotos((all) => all.map((photo) => (photo.key === key ? { key, uri, progress: 0 } : photo)));
    start(key, uri);
  }

  function remove({ key }: Photo) {
    uploads.current.get(key)?.abort();
    setPhotos((all) => all.filter((photo) => photo.key !== key));
  }

  const move = ({ key }: Photo, by: -1 | 1) => setPhotos((all) => movePhoto(all, key, by));

  /** The edited photo takes the place of this one, once the message is saved. */
  function replace({ key }: Photo, media: Media) {
    setPhotos((all) =>
      all.map((photo) => (photo.key === key ? { key, media, progress: 1 } : photo)),
    );
  }

  return {
    photos,
    room,
    pick,
    retry,
    remove,
    replace,
    move,
    broken: photos.some((photo) => photo.problem),
    busy: photos.some((photo) => !photo.media && !photo.problem),
  };
}
