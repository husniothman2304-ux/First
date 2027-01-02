// Keychain geometry. Plain maths, no drawing library: everything here is in
// millimetres and follows the tags printed on the P2S (60 × 24 mm medium tag,
// letters standing 0.8 mm above the surface).
//
// A shape is a signed distance function: negative inside, positive outside.

// The hook is the part the key ring goes through. It is the same on every keychain,
// whatever its thickness: a split ring has to open as wide as the hook is thick.
export const HOOK = { thick: 1.6, hole: 5, wall: 2.5 }; // wall = plastic around the hole
export const HOLE_R = HOOK.hole / 2;
export const LETTER_H = 0.8;

export const SHAPES = {
  rect: { label: 'Rectangle', sizes: { s: [50, 20], m: [60, 24], l: [78, 31.5] } },
  oval: { label: 'Oval', sizes: { s: [50, 28], m: [60, 33], l: [74, 41] } },
  circle: { label: 'Circle', sizes: { s: [34, 34], m: [42, 42], l: [52, 52] } },
};

// ── Small helpers ───────────────────────────────────────────
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (v) => v - Math.floor(v);

function rng(seed) { // mulberry32: same design, same facets, every time
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (i, j, k = 0) => {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function cells(x, y, size) { // two nearest scattered points (Worley noise)
  const gx = x / size, gy = y / size, i = Math.floor(gx), j = Math.floor(gy);
  let f1 = 9, f2 = 9;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const d = Math.hypot(a + 0.12 + 0.76 * hash(a, b, 1) - gx, b + 0.12 + 0.76 * hash(a, b, 2) - gy);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [f1 * size, f2 * size];
}

// ── Surfaces: 0 = lowest, 1 = highest, at a point in mm ─────
export const SURFACES = {
  lowpoly: { label: 'Low poly', depth: 1.45 },
  smooth: { label: 'Smooth', depth: 0, f: () => 1 },
  hex: {
    label: 'Honeycomb', depth: 0.6,
    f(x, y) {
      const s = 4.4, h = s * Math.sqrt(3);
      const near = (ox, oy) => [x - ox - Math.round((x - ox) / s) * s, y - oy - Math.round((y - oy) / h) * h];
      const a = near(0, 0), b = near(s / 2, h / 2);
      const [px, py] = Math.hypot(...a) < Math.hypot(...b) ? a : b;
      const edge = s / 2 - Math.max(Math.abs(px), Math.abs(px) * 0.5 + Math.abs(py) * 0.8660254);
      return smooth(0.22, 0.62, edge);
    },
  },
  knurl: {
    label: 'Diamond grip', depth: 0.75,
    f(x, y) {
      const t = (v) => 1 - Math.abs(2 * fract(v) - 1);
      return Math.min(1, 1.25 * Math.min(t((x + y * 1.5) / 4.6), t((x - y * 1.5) / 4.6)));
    },
  },
  waves: {
    label: 'Waves', depth: 0.8,
    f: (x, y) => 0.5 + 0.5 * Math.sin((y + 1.5 * Math.sin(x / 3.1)) * 2 * Math.PI / 3.6),
  },
  ribs: {
    label: 'Ribs', depth: 0.7,
    f(x, y) { const u = 2 * fract((x + y * 0.55) / 2.6) - 1; return Math.sqrt(Math.max(0, 1 - u * u)); },
  },
  carbon: {
    label: 'Carbon weave', depth: 0.6,
    f(x, y) {
      const s = 2.1, i = Math.floor(x / s), j = Math.floor(y / s);
      const over = (((i + j) % 4) + 4) % 4 < 2;
      const across = 2 * fract((over ? y : x) / s) - 1;
      const run = 1 - Math.abs(2 * fract((over ? x / s + j : y / s + i) / 2) - 1);
      return (0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - across * across * 0.95))) * (0.82 + 0.18 * run);
    },
  },
  hammered: {
    label: 'Hammered', depth: 0.8,
    f(x, y) { const [a] = cells(x + 40, y + 40, 4.4); return Math.min(1, (a / 3) ** 2); },
  },
  voronoi: {
    label: 'Voronoi', depth: 0.75,
    f(x, y) { const [a, b] = cells(x + 90, y + 17, 5); return smooth(0.3, 0.95, b - a); },
  },
  topo: {
    label: 'Contour map', depth: 1.1,
    f(x, y) {
      const n = 0.7 * noise(x / 8 + 7, y / 8 + 3) + 0.3 * noise(x / 4 + 31, y / 4 + 11);
      const l = clamp((n - 0.16) / 0.68, 0, 0.999) * 6, k = Math.floor(l);
      return (k + smooth(0, 0.16, l - k)) / 6;
    },
  },
  scales: {
    label: 'Dragon scales', depth: 0.9,
    f(x, y) {
      const R = 3, row = 2.5;
      // Each row overlaps the one below it, like roof tiles.
      for (let k = Math.ceil((y + R) / row) + 1; k > (y - R) / row - 2; k--) {
        const cy = k * row, w = 2 * R * 0.92, ox = k & 1 ? w / 2 : 0;
        const cx = ox + Math.round((x - ox) / w) * w, d = Math.hypot(x - cx, y - cy);
        if (y <= cy + 0.01 && d < R) return clamp(0.25 + 0.75 * ((cy - y) / R), 0, 1) * smooth(0, 0.25, R - d);
      }
      return 0;
    },
  },
  wood: {
    label: 'Wood grain', depth: 0.6,
    f(x, y) {
      const bend = 2.6 * noise(x / 16 + 4, y / 5 + 9) + 0.5 * noise(x / 3, y / 1.2);
      const v = fract((y + bend * 2.2) / 2.5);
      return smooth(0, 0.3, v) * (1 - smooth(0.72, 1, v) * 0.9);
    },
  },
};

// How far the pattern goes down into a tag whose face is P mm high.
export const reliefDepth = (surface, P) => Math.min(SURFACES[surface].depth, P * 0.42);

// ── Outline ─────────────────────────────────────────────────
export function makeOutline({ shape, size, ring }) {
  const [L, B] = SHAPES[shape].sizes[size];
  const W = L / 2, H = B / 2;
  let body;
  if (shape === 'rect') { // corners cut at 45°, like the printed tag
    const c = 2;
    body = (x, y) => {
      const ax = Math.abs(x), ay = Math.abs(y);
      return Math.max(ax - W, ay - H, (ax + ay - (W + H - c)) * Math.SQRT1_2);
    };
  } else if (shape === 'oval') {
    body = (x, y) => {
      const k0 = Math.hypot(x / W, y / H), k1 = Math.hypot(x / (W * W), y / (H * H));
      return k1 < 1e-9 ? -Math.min(W, H) : (k0 * (k0 - 1)) / k1;
    };
  } else {
    body = (x, y) => Math.hypot(x, y) - W;
  }

  // hook(x, y): negative on the thin hook, positive on the tag itself.
  const edge = HOLE_R + HOOK.wall, seat = HOLE_R + 1;
  let hole, plate = body, out, hook;
  if (ring === 'loop') { // a tab that sticks out, so the whole face is free for words
    const up = shape === 'circle';
    const off = HOLE_R + 0.5; // the whole hole sits outside the tag, on the thin part
    hole = up ? [0, H + off] : [-W - off, 0];
    out = up ? [0, 1] : [-1, 0];
    const R = edge, k = 2.4;
    hook = (x, y) => Math.max(-body(x, y), Math.hypot(x - hole[0], y - hole[1]) - R - k);
    plate = (x, y) => {
      const a = body(x, y), b = Math.hypot(x - hole[0], y - hole[1]) - R;
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      return Math.min(a, b) - h * h * k * 0.25;
    };
  } else if (shape === 'rect') {
    hole = [W - edge, H - edge]; out = [Math.SQRT1_2, Math.SQRT1_2];
    hook = (x, y) => { // the corner, with a rounded inside
      const u = hole[0] - x, v = hole[1] - y;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - seat;
    };
  } else if (shape === 'oval') {
    hole = [W - edge, 0]; out = [1, 0];
    hook = (x) => hole[0] - x - seat;
  } else {
    hole = [0, H - edge]; out = [0, 1];
    hook = (x, y) => hole[1] - y - seat;
  }
  const d = (x, y) => Math.max(plate(x, y), HOLE_R - Math.hypot(x - hole[0], y - hole[1]));
  const pad = ring === 'loop' ? HOLE_R + 0.5 + edge + 0.2 : 0;
  const box = [
    -W - (ring === 'loop' && shape !== 'circle' ? pad : 0), -H,
    W, H + (ring === 'loop' && shape === 'circle' ? pad : 0),
  ];
  return { W, H, body, plate, d, hole, out, hook, box };
}

// ── Low-poly facets ─────────────────────────────────────────
function delaunay(P) {
  let T = [];
  const n = P.length, big = 1500;
  const Q = [...P, [-big, -big], [big, -big], [0, big]];
  const circ = (a, b, c) => {
    const [ax, ay] = Q[a], [bx, by] = Q[b], [cx, cy] = Q[c];
    const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const x = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / D;
    const y = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / D;
    return { t: [a, b, c], x, y, r: (ax - x) ** 2 + (ay - y) ** 2 };
  };
  T.push(circ(n, n + 1, n + 2));
  for (let i = 0; i < n; i++) {
    const [x, y] = Q[i], edges = new Map(), keep = [];
    for (const c of T) {
      if ((x - c.x) ** 2 + (y - c.y) ** 2 >= c.r) { keep.push(c); continue; }
      for (let k = 0; k < 3; k++) {
        const a = c.t[k], b = c.t[(k + 1) % 3], back = `${b},${a}`;
        if (edges.has(back)) edges.delete(back); else edges.set(`${a},${b}`, [a, b]);
      }
    }
    T = keep;
    for (const [a, b] of edges.values()) T.push(circ(a, b, i));
  }
  return T.map((c) => c.t).filter((t) => t.every((i) => i < n)).map(([a, b, c]) => { // all facing up
    const turn = (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
    return turn < 0 ? [a, c, b] : [a, b, c];
  });
}

const facetCache = new Map();
function facets(outline, key, P, depth) {
  const id = `${key}|${P}`;
  if (facetCache.has(id)) return facetCache.get(id);
  const { plate, hole, box: [x0, y0, x1, y1] } = outline;
  const rand = rng(11), between = (a, b) => a + (b - a) * rand();
  const k = depth / 1.45, low = () => P - k * between(1.15, 1.45), high = () => P - k * between(0, 0.3), rim = () => P - k * between(1.2, 1.8);
  const pts = [], z = [];
  const put = (x, y, h) => { pts.push([x, y]); z.push(h); };
  // Corners well outside, then a ring of points just off the edge about 6 mm apart.
  for (const [x, y] of [[x0 - 4, y0 - 4], [x1 + 4, y0 - 4.1], [x1 + 4.1, y1 + 4], [x0 - 4.1, y1 + 4.1]]) put(x, y, P - k * 1.8);
  let last = null, first = null, off = 0.8;
  for (let a = 0; a < Math.PI * 2; a += 0.01) {
    let lo = 0, hi = 80;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (plate(m * Math.cos(a), m * Math.sin(a)) < off) lo = m; else hi = m; }
    const p = [lo * Math.cos(a), lo * Math.sin(a)];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > between(4.6, 6.6)) {
      if (first && Math.hypot(p[0] - first[0], p[1] - first[1]) < 3) break;
      put(p[0], p[1], rim()); last = p; first = first || p;
      off = between(0.7, 1.3); // never on one perfect circle, which has no single triangulation
    }
  }
  const edgeCount = pts.length;
  for (let i = 0; i < 7; i++) { // a calm ring around the hole
    const a = 0.3 + (i * 2 * Math.PI) / 7, r = between(3.35, 3.85), x = hole[0] + r * Math.cos(a), y = hole[1] + r * Math.sin(a);
    if (plate(x, y) < -0.6) put(x, y, P - k * 0.6);
  }
  const fixed = pts.length;
  for (let guard = 0; guard < 400; guard++) { // evenly spread but irregular
    let best = null, far = 0;
    for (let i = 0; i < 160; i++) {
      const x = between(x0, x1), y = between(y0, y1);
      if (plate(x, y) > -1.9 || Math.hypot(x - hole[0], y - hole[1]) < 5.2) continue;
      let m = 99;
      for (const q of pts) m = Math.min(m, Math.hypot(x - q[0], y - q[1]));
      if (m > far) { far = m; best = [x, y]; }
    }
    if (!best || far < 3.9) break;
    pts.push(best); z.push(null);
  }
  const tris = delaunay(pts);
  const near = pts.map(() => new Set());
  for (const t of tris) for (const a of t) for (const b of t) if (a !== b) near[a].add(b);
  for (let i = fixed; i < pts.length; i++) { // neighbours alternate high / low so each facet catches the light
    const ks = [...near[i]].filter((n) => n >= edgeCount && z[n] !== null).map((n) => z[n]);
    const m = ks.length ? ks.reduce((a, b) => a + b, 0) / ks.length : P - k * 0.7;
    z[i] = m < P - k * 0.7 ? high() : low();
  }
  const out = { pts, z, tris };
  facetCache.set(id, out);
  if (facetCache.size > 24) facetCache.delete(facetCache.keys().next().value);
  return out;
}

// ── The plate, as triangles ─────────────────────────────────
// Returns { pos, nor } for the top and sides, plus the outline loops for the back.
export function buildPlate(outline, { surface, shape, size, ring, top: P }) {
  const S = SURFACES[surface];
  const depth = reliefDepth(surface, P);
  const { d, hook, box: [x0, y0, x1, y1] } = outline;
  const pos = [], nor = [];
  const next = new Map(), pointAt = new Map(); // cut edges, chained into loops afterwards

  // Height of the finished top, with a small bevel along every edge.
  const bevel = 0.5;
  const STEP = 0.3; // the tag rises from the hook over this distance
  const withHook = (x, y, z) => {
    const h = hook(x, y);
    if (h <= 0) return HOOK.thick;
    return h < STEP ? Math.min(z, HOOK.thick + ((P - HOOK.thick) * h) / STEP) : z;
  };
  const height = (x, y) => withHook(x, y, P - depth * (1 - S.f(x, y))) + Math.min(0, -d(x, y) - bevel);
  const e = 0.06;
  const normalAt = (x, y) => {
    const nx = height(x - e, y) - height(x + e, y), ny = height(x, y - e) - height(x, y + e), nz = 2 * e;
    const l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  };
  const outward = (x, y) => {
    const nx = d(x + e, y) - d(x - e, y), ny = d(x, y + e) - d(x, y - e), l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l, 0];
  };

  // Cuts one triangle along the outline, keeps the inside, and drops a wall from the cut.
  // v: { x, y, z, n, d, id }
  function emit(a, b, c, zOf, nOf) {
    const v = [a, b, c], inside = v.map((p) => p.d < 0), count = inside.filter(Boolean).length;
    if (!count) return;
    const push = (p) => { pos.push(p.x, p.y, p.z); nor.push(...p.n); };
    if (count === 3) { push(a); push(b); push(c); return; }
    const cut = (p, q) => {
      const t = p.d / (p.d - q.d), x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
      const id = p.id < q.id ? `${p.id}_${q.id}` : `${q.id}_${p.id}`;
      return { x, y, z: zOf(x, y), n: nOf(x, y), id };
    };
    const poly = []; let from = null, to = null;
    for (let i = 0; i < 3; i++) {
      const p = v[i], q = v[(i + 1) % 3];
      if (inside[i]) poly.push(p);
      if (inside[i] !== inside[(i + 1) % 3]) {
        const m = cut(p, q); poly.push(m);
        if (inside[i]) from = m; else to = m;
      }
    }
    for (let i = 1; i + 1 < poly.length; i++) { push(poly[0]); push(poly[i]); push(poly[i + 1]); }
    // The outline runs from → to with the inside on its left.
    const na = outward(from.x, from.y), nb = outward(to.x, to.y);
    const quad = [[from, 0, na], [to, 0, nb], [to, 1, nb], [from, 0, na], [to, 1, nb], [from, 1, na]];
    for (const [p, up, n] of quad) { pos.push(p.x, p.y, up ? p.z : 0); nor.push(...n); }
    next.set(from.id, to.id); pointAt.set(from.id, [from.x, from.y]);
  }

  if (surface === 'lowpoly') {
    const F = facets(outline, `${shape}|${size}|${ring}`, P, depth);
    const N = 12, ids = new Map();
    const num = (key) => { let i = ids.get(key); if (i === undefined) { i = ids.size; ids.set(key, i); } return i; };
    // Points on an edge get the same number from both facets that share it.
    const onEdge = (p, q, k) => (k === 0 ? `c${p}` : k === N ? `c${q}` : p < q ? `${p}-${q}-${k}` : `${q}-${p}-${N - k}`);
    F.tris.forEach((t, facet) => {
      const [a, b, c] = t.map((i) => [...F.pts[i], F.z[i]]);
      const idOf = (i, j) => num(j === 0 ? onEdge(t[0], t[1], i) : i === 0 ? onEdge(t[0], t[2], j)
        : i + j === N ? onEdge(t[1], t[2], j) : `f${facet}-${i}-${j}`);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(...n); n = n.map((q) => q / l);
      const zOf = (x, y) => withHook(x, y, Math.max(0.6, a[2] - (n[0] * (x - a[0]) + n[1] * (y - a[1])) / n[2]));
      const nOf = (x, y) => (hook(x, y) < STEP / 2 ? [0, 0, 1] : n);
      const at = [];
      for (let i = 0; i <= N; i++) { at[i] = []; for (let j = 0; j <= N - i; j++) {
        const x = a[0] + (ux * i + vx * j) / N, y = a[1] + (uy * i + vy * j) / N;
        at[i][j] = { x, y, z: zOf(x, y), n: nOf(x, y), d: d(x, y), id: idOf(i, j) };
      } }
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
        emit(at[i][j], at[i + 1][j], at[i][j + 1], zOf, nOf);
        if (j < N - i - 1) emit(at[i + 1][j], at[i + 1][j + 1], at[i][j + 1], zOf, nOf);
      }
    });
  } else {
    const g = surface === 'smooth' ? 0.4 : 0.22, m = 0.6;
    const nx = Math.ceil((x1 - x0 + 2 * m) / g), ny = Math.ceil((y1 - y0 + 2 * m) / g);
    const V = new Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 - m + i * g, y = y0 - m + j * g, dist = d(x, y), id = j * (nx + 1) + i;
      V[id] = { x, y, d: dist, id, z: 0, n: null };
      if (dist < 0) { V[id].z = height(x, y); V[id].n = normalAt(x, y); }
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = V[j * (nx + 1) + i], b = V[j * (nx + 1) + i + 1], c = V[(j + 1) * (nx + 1) + i], q = V[(j + 1) * (nx + 1) + i + 1];
      if (a.d >= 0 && b.d >= 0 && c.d >= 0 && q.d >= 0) continue;
      if ((i + j) & 1) { emit(a, b, q, height, normalAt); emit(a, q, c, height, normalAt); }
      else { emit(a, b, c, height, normalAt); emit(b, q, c, height, normalAt); }
    }
  }

  const loops = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    let id = start;
    while (next.has(id)) { loop.push(pointAt.get(id)); const n = next.get(id); next.delete(id); id = n; }
    if (loop.length > 8) loops.push(loop);
  }
  return { pos, nor, loops };
}

// ── Letters ─────────────────────────────────────────────────
const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
const contains = (p, [x, y]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
};

// A line of text as [{ outer, holes }] polygons at font size 1, y pointing up.
export function textPolys(font, text) {
  const shapes = [];
  let x = 0, prev = null;
  const u = 1 / font.unitsPerEm;
  for (const ch of [...text]) {
    const glyph = font.charToGlyph(ch);
    if (prev) x += font.getKerningValue(prev, glyph) * u;
    const contours = []; let cur = null, px = 0, py = 0;
    for (const c of glyph.getPath(x, 0, 1).commands) {
      if (c.type === 'M') { cur = [[c.x, -c.y]]; contours.push(cur); }
      else if (c.type === 'L') cur.push([c.x, -c.y]);
      else if (c.type === 'Q') for (let i = 1; i <= 7; i++) {
        const t = i / 7, s = 1 - t;
        cur.push([s * s * px + 2 * s * t * c.x1 + t * t * c.x, -(s * s * py + 2 * s * t * c.y1 + t * t * c.y)]);
      } else if (c.type === 'C') for (let i = 1; i <= 9; i++) {
        const t = i / 9, s = 1 - t;
        cur.push([
          s * s * s * px + 3 * s * s * t * c.x1 + 3 * s * t * t * c.x2 + t * t * t * c.x,
          -(s * s * s * py + 3 * s * s * t * c.y1 + 3 * s * t * t * c.y2 + t * t * t * c.y),
        ]);
      }
      if (c.type !== 'Z') { px = c.x; py = c.y; }
    }
    const clean = contours.map((p) => p.filter((q, i) => {
      const o = p[(i + p.length - 1) % p.length];
      return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-4;
    })).filter((p) => p.length > 2 && Math.abs(area(p)) > 1e-6);
    if (clean.length) {
      const sign = Math.sign(area(clean.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a))));
      const outers = clean.filter((p) => Math.sign(area(p)) === sign).map((outer) => ({ outer, holes: [] }));
      for (const h of clean.filter((p) => Math.sign(area(p)) !== sign)) {
        const own = outers.filter((o) => contains(o.outer, h[0])).sort((a, b) => Math.abs(area(a.outer)) - Math.abs(area(b.outer)))[0];
        if (own) own.holes.push(h); else outers.push({ outer: h, holes: [] });
      }
      shapes.push(...outers);
    }
    x += (glyph.advanceWidth || 0) * u;
    prev = glyph;
  }
  let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity;
  for (const s of shapes) for (const [px2, py2] of s.outer) { a = Math.min(a, px2); b = Math.min(b, py2); c = Math.max(c, px2); e = Math.max(e, py2); }
  return { shapes, box: [a, b, c, e] };
}

// One raised letter with a softly rounded edge. Rounding can tangle tiny corners, so the
// top face is measured and the edge made smaller until it comes out right.
export function extrudeLetter(T, { outer, holes }, height) {
  const len = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
  const full = Math.abs(area(outer)) - holes.reduce((s, h) => s + Math.abs(area(h)), 0);
  const edge = [outer, ...holes].reduce((s, p) => s + len(p), 0);
  const pts = (p) => p.map(([x, y]) => new T.Vector2(x, y));
  for (const bev of [0.12, 0.08, 0.05, 0.025, 0]) {
    const s = new T.Shape(pts(outer));
    s.holes = holes.map((h) => new T.Path(pts(h)));
    const g = new T.ExtrudeGeometry(s, { depth: height - bev, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 1 });
    const p = g.attributes.position.array, { start, count } = g.groups[0];
    let top = 0;
    for (let i = start * 3; i < (start + count) * 3; i += 9) top += Math.abs((p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 6] - p[i]) * (p[i + 4] - p[i + 1])) / 4;
    if (!bev || Math.abs(top - (full - edge * bev)) < full * 0.025) { g.userData.bevel = bev; return g; }
    g.dispose();
  }
  return null;
}

// Biggest size and best place for one or two lines, clear of the edge and the ring hole.
export function fitLines(outline, lines) {
  const { d, W, H, body, hook } = outline;
  const dist = (x, y) => Math.max(d(x, y), body(x, y), -hook(x, y) - 0.5); // never write on the hook
  const margin = 1.5;
  const free = (cx, cy, w, h) => {
    const nx = 14, ny = 6;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      if (dist(cx + w * (i / nx - 0.5), cy + h * (j / ny - 0.5)) > -margin) return false;
    }
    return true;
  };
  const best = (line, y0, y1) => {
    const [a, b, c, e] = line.box, w = c - a, h = e - b, bandH = y1 - y0;
    let top = { s: 0, cx: 0, cy: 0 };
    for (let i = 0; i <= 24; i++) for (const lift of [0, -0.12, 0.12, -0.25, 0.25]) {
      const cx = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) / 12) * W * 0.32, cy = (y0 + y1) / 2 + lift * bandH;
      let lo = top.s * 1.015, hi = Math.min((2 * W) / w, (bandH * (1 - 2 * Math.abs(lift))) / h, H * 1.5);
      if (hi <= lo || !free(cx, cy, w * lo, h * lo)) continue;
      for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (free(cx, cy, w * m, h * m)) lo = m; else hi = m; }
      if (lo > top.s * 1.015) top = { s: lo, cx, cy };
    }
    return top;
  };
  if (lines.length === 1) return [best(lines[0], -H * 0.82, H * 0.82)];
  let pick = null;
  const gap = H * 0.09;
  for (const split of [0, -0.15, 0.15, -0.3, 0.3, 0.42]) {
    const y = split * H, r = [best(lines[0], y + gap, H), best(lines[1], -H, y - gap)];
    const score = Math.min(r[0].s, r[1].s) * 2 + Math.max(r[0].s, r[1].s) * 0.6;
    if (!pick || score > pick.score * 1.01) pick = { score, r };
  }
  return pick.r;
}
