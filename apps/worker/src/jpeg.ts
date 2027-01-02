/** Markers that stand alone, without a length behind them. */
const standsAlone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8);

const startsWith = (segment: Buffer, name: string) =>
  segment.subarray(4, 4 + name.length).toString('latin1') === name;

/** What a decoder needs for the right picture. The rest says where, when and with what it was made. */
function isNeeded(marker: number, segment: Buffer): boolean {
  if (marker === 0xe2) return startsWith(segment, 'ICC_PROFILE\0');
  if (marker === 0xe0) return startsWith(segment, 'JFIF\0');
  if (marker === 0xee) return startsWith(segment, 'Adobe');
  const application = marker >= 0xe0 && marker <= 0xef;
  const comment = marker === 0xfe;
  return !application && !comment;
}

/** An Exif block that holds the way up and nothing else. */
function orientationSegment(orientation: number): Buffer {
  const tiff = Buffer.from('4d4d002a00000008000101120003000000010000000000000000', 'hex');
  tiff.writeUInt16BE(orientation, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([header, body]);
}

/**
 * The same JPEG without what a phone hides in it, such as the place and a second picture behind the
 * first. The picture itself is copied as it is, so it loses nothing. Undefined when the file is not
 * built as it should be; a decoder may still be able to read it.
 */
export function withoutMetadata(bytes: Uint8Array, orientation = 1): Buffer | undefined {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (file.length < 4 || file.readUInt16BE(0) !== 0xffd8) return undefined;
  const kept: Buffer[] = [file.subarray(0, 2)];
  if (orientation > 1) kept.push(orientationSegment(orientation));
  let at = 2;
  while (at + 1 < file.length) {
    if (file[at] !== 0xff) return undefined;
    const marker = file[at + 1] ?? 0;
    // Any number of these may stand before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      kept.push(file.subarray(at, at + 2));
      return Buffer.concat(kept);
    }
    if (standsAlone(marker)) {
      kept.push(file.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 4 > file.length) return undefined;
    let end = at + 2 + file.readUInt16BE(at + 2);
    if (end > file.length) return undefined;
    // The pixels follow the start of a scan, without a length. In them 0xff is followed by a zero.
    if (marker === 0xda) {
      for (; end + 1 < file.length; end++) {
        const next = file[end + 1] ?? 0;
        if (file[end] === 0xff && next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
      }
      if (end + 1 >= file.length) return undefined;
    }
    const segment = file.subarray(at, end);
    if (isNeeded(marker, segment)) kept.push(segment);
    at = end;
  }
  return undefined;
}
