/** One message on a line, then two, and so on. With large letters every message gets its own. */
export function hang<T>(messages: T[], pairs: boolean): { place: number; messages: T[] }[] {
  const lines = [];
  for (let place = 0; place < messages.length;) {
    const count: number = pairs && lines.length % 2 === 1 ? 2 : 1;
    lines.push({ place, messages: messages.slice(place, place + count) });
    place += count;
  }
  return lines;
}
