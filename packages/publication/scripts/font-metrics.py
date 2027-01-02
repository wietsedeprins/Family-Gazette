"""Writes src/font-metrics.ts: how wide each character of the printed fonts is.

Only needed when a font changes. Needs `pip install fonttools brotli`. Usage, from this package:
  python3 scripts/font-metrics.py ../../apps/worker/node_modules/@fontsource
"""
import glob
import json
import sys

from fontTools.ttLib import TTFont

FONTS = {
    "display": "caprasimo/files/caprasimo-*-400-normal.woff2",
    "body": "nunito-sans/files/nunito-sans-*-500-normal.woff2",
    "strong": "nunito-sans/files/nunito-sans-*-800-normal.woff2",
}
RANGES = ((0x20, 0x24F), (0x300, 0x36F), (0x400, 0x45F), (0x1E00, 0x1EFF), (0x2000, 0x206F), (0x20A0, 0x20BF), (0x2100, 0x2122))

tables = {}
for name, pattern in FONTS.items():
    widths = {}
    for path in sorted(glob.glob(f"{sys.argv[1]}/{pattern}")):
        font = TTFont(path)
        scale = 1000 / font["head"].unitsPerEm
        for code, glyph in font.getBestCmap().items():
            if any(low <= code <= high for low, high in RANGES):
                widths.setdefault(code, round(font["hmtx"][glyph][0] * scale))
    runs, previous = [], None
    for code in sorted(widths):
        if previous is None or code != previous + 1:
            runs.append([code, []])
        runs[-1][1].append(widths[code])
        previous = code
    tables[name] = runs

with open("src/font-metrics.ts", "w", encoding="utf-8") as out:
    out.write("// Made by scripts/font-metrics.py. Widths in thousandths of the font size, in runs that\n")
    out.write("// start at a code point.\n")
    out.write("type Runs = readonly (readonly [start: number, widths: readonly number[]])[];\n\n")
    out.write("// prettier-ignore\n")
    out.write("export const fontMetrics: Readonly<Record<'display' | 'body' | 'strong', Runs>> = {\n")
    for name, runs in tables.items():
        out.write(f"  {name}: {json.dumps(runs, separators=(',', ':'))},\n")
    out.write("};\n")
