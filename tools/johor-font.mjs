// Draws the special-edition "Johor" lettering and saves it as a font:
//   assets/fonts/keychain/johor.otf
// The style (stroke sizes, slant, the letters @ r e d s p a m) comes from the
// printed "Lost ???" tag; the rest of the alphabet is drawn to match. It is only
// needed again if a letter changes. In a scratch folder with a copy of this file:
//   npm i opentype.js@1.3.4 manifold-3d && node johor-font.mjs johor.otf
import fs from 'node:fs';
import opentype from 'opentype.js';
import Module from 'manifold-3d';

const wasm = await Module(); wasm.setup();
const { CrossSection } = wasm;

const SL = 0.6, GAP = 0.9, ROUND = 0.2;
const X = 6.4, S = 1.75, h = 1.32;                 // small letters: height, upright, bar
const m1 = (X - h) / 2, m2 = (X + h) / 2, T = X + 3.1, D = -2.9;
const C = 9.2, U = 2, B = 1.5, W = 6.2;            // capitals: height, upright, bar, width
const c1 = (C - B) / 2, c2 = (C + B) / 2;
const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const tipL = (x) => [[x, 0], [x + S, 0], [x + S, T - 1.9], [x + 0.35, T], [x, T - 0.3]];
const cut = (...p) => ({ cut: p });

// Each glyph: width, then strokes; cut() takes a corner away.
const G = {
  ' ': [2.6],
  // from the printed tag
  r: [4.4, R(0, 0, S, X), R(0, X - h, 4.4, X), R(3.3, X - 1.9, 4.4, X)],
  e: [5, R(0, 0, S, X), R(0, X - h, 5, X), R(5 - S, m1, 5, X), R(0, m1, 5, m2), R(0, 0, 4.8, h)],
  d: [5, R(0, 0, S, X), R(0, X - h, 5, X), R(0, 0, 5, h), tipL(5 - S)],
  s: [4.9, R(0, X - h, 4.9, X), R(0, m1, S, X), R(0, m1, 4.9, m2), R(4.9 - S, 0, 4.9, m2), R(0, 0, 4.9, h)],
  p: [5, R(5 - S, 0, 5, X), R(0, X - h, 5, X), R(0, 0, 5, h), [[0, D + 1.9], [S - 0.35, D], [S, D + 0.3], [S, X], [0, X]]],
  a: [5, R(0, X - h, 5, X), R(5 - S, 0, 5, X), R(0, m1, 5, m2), R(0, 0, S, m2), R(0, 0, 5, h)],
  m: [7.7, R(0, 0, S, X), R(2.975, 0, 2.975 + S, X), R(7.7 - S, 0, 7.7, X), R(0, X - h, 7.7, X)],
  '@': [8.3, R(0, -1.4, 1.25, 7.8), R(0, 6.55, 8.3, 7.8), R(7.05, 0.7, 8.3, 7.8), R(0, -1.4, 7, -0.15), R(2.15, 0.7, 3.4, 5.65), R(2.15, 4.4, 6.15, 5.65), R(4.9, 0.7, 6.15, 5.65), R(2.15, 0.7, 8.3, 1.95)],
  // drawn to match
  b: [5, tipL(0), R(0, X - h, 5, X), R(5 - S, 0, 5, X), R(0, 0, 5, h)],
  c: [4.8, R(0, 0, S, X), R(0, X - h, 4.8, X), R(0, 0, 4.8, h)],
  f: [4.2, R(0.7, 0, 0.7 + S, T), R(0.7, T - h, 4.6, T), R(0, X - h, 4.2, X)],
  g: [5, R(0, X - h, 5, X), R(0, 0, S, X), R(0, 0, 5, h), R(5 - S, D, 5, X), R(0.4, D, 5, D + h)],
  h: [5, tipL(0), R(0, X - h, 5, X), R(5 - S, 0, 5, X)],
  i: [S, R(0, 0, S, X), R(0, X + 1, S, X + 2.7)],
  j: [S + 0.6, R(0.6, D, 0.6 + S, X), R(-1, D, 0.6 + S, D + h), R(0.6, X + 1, 0.6 + S, X + 2.7)],
  k: [5.2, tipL(0), [[1.4, 2.1], [5.3, X], [3, X], [1.4, 4.5]], [[3, 0], [5.3, 0], [3.2, 4], [1.8, 2.9]]],
  l: [S, tipL(0)],
  n: [5, R(0, 0, S, X), R(0, X - h, 5, X), R(5 - S, 0, 5, X)],
  o: [5, R(0, 0, S, X), R(5 - S, 0, 5, X), R(0, X - h, 5, X), R(0, 0, 5, h)],
  q: [5, R(0, 0, S, X), R(0, X - h, 5, X), R(0, 0, 5, h), [[5 - S, D + 1.9], [5 - 0.35, D], [5, D + 0.3], [5, X], [5 - S, X]]],
  t: [4.3, R(0.7, 0, 0.7 + S, T - 0.8), R(0, X - h, 4.3, X), R(0.7, 0, 4.3, h)],
  u: [5, R(0, 0, S, X), R(0, 0, 5, h), R(5 - S, 0, 5, X)],
  v: [5.6, [[1.7, 0], [3.7, 0], [5.7, X], [3.85, X], [2.8, 2.4], [1.75, X], [-0.1, X]]],
  w: [7.7, R(0, 0, S, X), R(2.975, 0, 2.975 + S, X), R(7.7 - S, 0, 7.7, X), R(0, 0, 7.7, h)],
  x: [5.5, [[0, 0], [2.1, 0], [5.5, X], [3.4, X]], [[3.4, 0], [5.5, 0], [2.1, X], [0, X]]],
  y: [5, R(0, 0, S, X), R(0, 0, 5, h), R(5 - S, D, 5, X), R(0.4, D, 5, D + h)],
  z: [5, R(0, X - h, 5, X), R(0, 0, 5, h), [[0, h - 0.2], [2.2, h - 0.2], [5, X - h + 0.2], [2.8, X - h + 0.2]]],

  A: [W, R(0, 0, U, C), R(W - U, 0, W, C), R(0, C - B, W, C), R(0, 3, W, 3 + B)],
  B: [W, R(0, 0, U, C), R(0, C - B, W, C), R(W - U, 0, W, C), R(0, c1, W, c2), R(0, 0, W, B), cut([W - 1, C / 2], [W + 1, C / 2 - 1.6], [W + 1, C / 2 + 1.6]), cut([W - 1.1, C + 0.1], [W + 0.1, C - 1.1], [W + 0.1, C + 0.1]), cut([W - 1.1, -0.1], [W + 0.1, -0.1], [W + 0.1, 1.1])],
  C: [5.9, R(0, 0, U, C), R(0, C - B, 5.9, C), R(0, 0, 5.9, B)],
  D: [W, R(0, 0, U, C), R(0, C - B, W, C), R(W - U, 0, W, C), R(0, 0, W, B), cut([W - 1.7, C + 0.1], [W + 0.1, C - 1.7], [W + 0.1, C + 0.1]), cut([W - 1.7, -0.1], [W + 0.1, -0.1], [W + 0.1, 1.7])],
  E: [5.7, R(0, 0, U, C), R(0, C - B, 5.7, C), R(0, c1, 5.2, c2), R(0, 0, 5.7, B)],
  F: [5.7, R(0, 0, U, C), R(0, C - B, 5.7, C), R(0, c1 - 0.2, 5.1, c2 - 0.2)],
  G: [W, R(0, 0, U, C), R(0, C - B, W, C), R(0, 0, W, B), R(W - U, 0, W, 5), R(3.2, 3.6, W, 5)],
  H: [W, R(0, 0, U, C), R(W - U, 0, W, C), R(0, c1, W, c2)],
  I: [U, R(0, 0, U, C)],
  J: [5.6, R(5.6 - U, 0, 5.6, C), R(0, 0, 5.6, B), R(0, 0, U, 3.2)],
  K: [6.4, R(0, 0, U, C), [[1.6, 3], [6.4, C], [3.9, C], [1.6, 5.9]], [[3.8, 0], [6.4, 0], [3.7, 5.6], [2.2, 4]]],
  L: [5.5, R(0, 0, U, C), R(0, 0, 5.5, B)],
  M: [9.2, R(0, 0, U, C), R(3.6, 0, 5.6, C), R(9.2 - U, 0, 9.2, C), R(0, C - B, 9.2, C)],
  N: [6.6, R(0, 0, U, C), R(6.6 - U, 0, 6.6, C), [[0, C], [2.4, C], [6.6, 0], [4.2, 0]]],
  O: [W, R(0, 0, U, C), R(W - U, 0, W, C), R(0, C - B, W, C), R(0, 0, W, B)],
  P: [W, R(0, 0, U, C), R(0, C - B, W, C), R(W - U, 3, W, C), R(0, 3, W, 3 + B)],
  Q: [W, R(0, 0, U, C), R(W - U, 0, W, C), R(0, C - B, W, C), R(0, 0, W, B), [[2.9, 3], [4.4, 3], [7.4, -1.5], [5.4, -1.5]]],
  R: [W, R(0, 0, U, C), R(0, C - B, W, C), R(W - U, 3.2, W, C), R(0, 3.2, W, 3.2 + B), [[2.2, 3.6], [4.6, 3.6], [6.4, 0], [4, 0]]],
  S: [W, R(0, C - B, W, C), R(0, c1, U, C), R(0, c1, W, c2), R(W - U, 0, W, c2), R(0, 0, W, B)],
  T: [6, R(0, C - B, 6, C), R(2, 0, 4, C)],
  U: [W, R(0, 0, U, C), R(W - U, 0, W, C), R(0, 0, W, B)],
  V: [6.6, [[2.1, 0], [4.5, 0], [6.8, C], [4.7, C], [3.3, 2.9], [1.9, C], [-0.2, C]]],
  W: [9.2, R(0, 0, U, C), R(3.6, 0, 5.6, C), R(9.2 - U, 0, 9.2, C), R(0, 0, 9.2, B)],
  X: [6.6, [[0, 0], [2.4, 0], [6.6, C], [4.2, C]], [[4.2, 0], [6.6, 0], [2.4, C], [0, C]]],
  Y: [W, R(0, 3.4, U, C), R(W - U, 3.4, W, C), R(0, 3.4, W, 3.4 + B), R(2.1, 0, 4.1, 4)],
  Z: [6, R(0, C - B, 6, C), R(0, 0, 6, B), [[0, B - 0.2], [2.5, B - 0.2], [6, C - B + 0.2], [3.5, C - B + 0.2]]],

  0: [5.4, R(0, 0, S, C), R(5.4 - S, 0, 5.4, C), R(0, C - B, 5.4, C), R(0, 0, 5.4, B)],
  1: [3.1, R(1.2, 0, 1.2 + 1.9, C), R(0, C - B, 3, C)],
  2: [5.4, R(0, C - B, 5.4, C), R(5.4 - S, c1, 5.4, C), R(0, c1, 5.4, c2), R(0, 0, S, c2), R(0, 0, 5.4, B)],
  3: [5.4, R(0, C - B, 5.4, C), R(5.4 - S, 0, 5.4, C), R(0.7, c1, 5.4, c2), R(0, 0, 5.4, B)],
  4: [5.5, R(0, 3, S, C), R(0, 3, 5.5, 3 + B), R(5.5 - S, 0, 5.5, C)],
  5: [5.4, R(0, C - B, 5.4, C), R(0, c1, S, C), R(0, c1, 5.4, c2), R(5.4 - S, 0, 5.4, c2), R(0, 0, 5.4, B)],
  6: [5.4, R(0, 0, S, C), R(0, C - B, 5.2, C), R(0, c1, 5.4, c2), R(5.4 - S, 0, 5.4, c2), R(0, 0, 5.4, B)],
  7: [5, R(0, C - B, 5, C), R(5 - S, 0, 5, C)],
  8: [5.4, R(0, 0, S, C), R(5.4 - S, 0, 5.4, C), R(0, C - B, 5.4, C), R(0, c1, 5.4, c2), R(0, 0, 5.4, B)],
  9: [5.4, R(0, c1, S, C), R(5.4 - S, 0, 5.4, C), R(0, C - B, 5.4, C), R(0, c1, 5.4, c2), R(0.2, 0, 5.4, B)],

  '?': [5.2, R(0, C - B, 5.2, C), R(5.2 - S, 4, 5.2, C), R(1.7, 4, 5.2, 4 + h), R(1.7, 2.8, 1.7 + S, 4.6), R(1.7, 0, 1.7 + S, 1.8)],
  '!': [S, R(0, 2.8, S, C), R(0, 0, S, 1.8)],
  '.': [1.8, R(0, 0, 1.8, 1.8)],
  ',': [1.8, [[0, 0], [0.3, -1.7], [1.1, -1.7], [1.8, 0], [1.8, 1.8], [0, 1.8]]],
  ':': [1.8, R(0, 0.6, 1.8, 2.4), R(0, 4.4, 1.8, 6.2)],
  '-': [3.6, R(0, m1 + 0.4, 3.6, m2 + 0.4)],
  _: [5, R(0, -1.5, 5, -0.2)],
  "'": [1.5, R(0, C - 3, 1.5, C)],
  '/': [4.6, [[0, 0], [1.9, 0], [4.6, C], [2.7, C]]],
  '+': [4.8, R(0, 2.9, 4.8, 2.9 + h), R(1.65, 1.1, 1.65 + 1.5, 6)],
  '#': [6.8, R(1.2, 0.6, 2.5, C - 0.6), R(4.3, 0.6, 5.6, C - 0.6), R(0, 2.4, 6.8, 3.6), R(0, 5.6, 6.8, 6.8)],
  '&': [7, R(0.6, 4.6, 2.3, C), R(0.6, C - 1.4, 5, C), R(3.4, 5.2, 5, C), R(0.6, 4.2, 5, 5.6), R(0, 0, S, 5), R(0, 0, 5.6, 1.4), R(3.9, 0, 5.6, 3.6), R(3.9, 2.3, 7, 3.6)],
};

const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const ccw = (p) => (area(p) < 0 ? [...p].reverse() : p);
const lean = (p) => ccw(p.map(([x, y]) => [x + SL * y, y]));
const K = 1000 / 13; // font units per drawing unit
const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 400, path: new opentype.Path() })];
for (const [ch, [w, ...strokes]] of Object.entries(G)) {
  const path = new opentype.Path();
  const add = strokes.filter(Array.isArray).map(lean), sub = strokes.filter((s) => s.cut).map((s) => lean(s.cut));
  if (add.length) {
    let shape = new CrossSection(add);
    if (sub.length) shape = shape.subtract(new CrossSection(sub));
    // Take the sharp tips off with a short flat; long clean edges print and extrude best.
    shape = shape.offset(-ROUND, 'Miter', 4).offset(ROUND, 'Round', 2, 8).simplify(0.03);
    for (const p of shape.toPolygons()) {
      p.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](Math.round((x + GAP / 2) * K), Math.round(y * K)));
      path.close();
    }
  }
  const code = ch.codePointAt(0);
  glyphs.push(new opentype.Glyph({ name: `u${code.toString(16).padStart(4, '0')}`, unicode: code, advanceWidth: Math.round((w + GAP) * K), path }));
}
const font = new opentype.Font({ familyName: 'HO Johor', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -260, glyphs });
font.tables.os2 = { ...font.tables.os2, sCapHeight: Math.round(C * K), sxHeight: Math.round(X * K) };
fs.writeFileSync(process.argv[2] || 'johor.otf', Buffer.from(font.toArrayBuffer()));
const back = opentype.parse(new Uint8Array(fs.readFileSync(process.argv[2] || 'johor.otf')).buffer);
console.log(glyphs.length - 1, 'letters, cap height', back.tables.os2.sCapHeight / 1000);
