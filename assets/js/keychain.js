// Products page: design your own keychain and turn it round in 3D.
// Shapes, surfaces and letters come from keychain-shape.js; the 3D library
// (assets/vendor/keychain3d.js) is only downloaded when this page is opened.
import { $, $$, esc, icon, toast, debounce } from './ui.js';
import { SHAPES, SURFACES, LETTER_H, HOOK, makeOutline, buildPlate, textPolys, extrudeLetter, fitLines } from './keychain-shape.js';

// ── What can be chosen ──────────────────────────────────────
// Filament colours. stock: true = open from the start; the rest start locked.
// The owner locks and unlocks them on the Products page (Shop settings).
export const COLOURS = {
  black: { label: 'Black', hex: '#101113', stock: true },
  red: { label: 'Fire engine red', hex: '#cc0d14', stock: true },
  blue: { label: 'Royal blue', hex: '#1c3fc4', stock: true },
  pink: { label: 'Pink', hex: '#f06aa4', stock: true },
  gold: { label: 'Gold', hex: '#d9a021', stock: true },
  white: { label: 'White', hex: '#f2f2ee', stock: true },
  grey: { label: 'Grey', hex: '#83888f' },
  green: { label: 'Green', hex: '#2f9a3f' },
  orange: { label: 'Orange', hex: '#f26a1b' },
  purple: { label: 'Purple', hex: '#6b35b0' },
};

// The owner's choices from Shop settings (saved in site/products): which colours are open,
// the price of one keychain and the delivery charge per order, both in sen.
let shop = {};
export const setShop = (s) => { shop = s || {}; };
export const isOpen = (k) => { const c = (shop.colours || {})[k]; return typeof c === 'boolean' ? c : !!COLOURS[k].stock; };
const senOr = (v, fallback) => (Number.isInteger(v) && v >= 0 && v < 100000 ? v : fallback);
export const shopInfo = () => ({ price: senOr(shop.price, 400), delivery: senOr(shop.delivery, 0), hasQr: shop.hasQr !== false });
export const orderTotal = (qty) => shopInfo().price * qty + shopInfo().delivery;
export const rm = (sen) => `RM${(sen / 100).toFixed(2)}`;

export const FONTS = {
  sport: { label: 'Bold italic', file: 'poppins-italic', style: 'italic' },
  round: { label: 'Rounded', file: 'fredoka' },
  block: { label: 'Block', file: 'archivo-black' },
  tall: { label: 'Tall', file: 'bebas-neue' },
  racing: { label: 'Racing', file: 'racing-sans-one' },
  script: { label: 'Script', file: 'pacifico' },
  retro: { label: 'Retro script', file: 'lobster' },
  poster: { label: 'Poster', file: 'bungee' },
  space: { label: 'Space', file: 'orbitron' },
  marker: { label: 'Marker', file: 'permanent-marker' },
  classic: { label: 'Classic', file: 'playfair' },
  stencil: { label: 'Stencil', file: 'black-ops-one' },
  pixel: { label: 'Pixel', file: 'press-start-2p' },
  // Special edition: my own lettering, see tools/johor-font.mjs
  johor: { label: 'Johor', file: 'johor', ext: 'otf', special: true },
};

export const fontUrl = (f) => new URL(`../fonts/keychain/${f.file}.${f.ext || 'woff'}`, import.meta.url).href;
// Each line has its own font: line 0 is d.font, line 1 is d.font2.
export const fontOf = (d, i) => (i ? d.font2 : d.font);
const hasWords = (d, i) => !!(i ? d.text2 : d.text).trim();
export const isSpecial = (d) => [0, 1].some((i) => hasWords(d, i) && FONTS[fontOf(d, i)].special);

export const SIZES = { s: 'Small', m: 'Medium', l: 'Large' };
export const RINGS = { hole: 'Hole in the tag', loop: 'Loop outside' };
const THICK = { min: 3, max: 8, step: 0.5 };
const MAX_CHARS = 16;

const DEFAULT = {
  text: 'Lost ???', text2: '@yourname', font: 'sport', font2: 'sport', shape: 'rect', size: 'm', thick: 4,
  surface: 'lowpoly', ring: 'hole', ink: 'red', base: 'black',
};
const PARAMS = { text: 't', text2: 'u', font: 'f', font2: 'g', shape: 's', size: 'z', thick: 'h', surface: 'x', ring: 'r', ink: 'c', base: 'b' };
const CHOICES = { font: FONTS, font2: FONTS, shape: SHAPES, size: SIZES, surface: SURFACES, ring: RINGS, ink: COLOURS, base: COLOURS };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// A design lives in the page address, so a link opens exactly the same keychain.
export function readDesign(arg) {
  const d = { ...DEFAULT };
  const i = arg.indexOf('?');
  if (i < 0) return d;
  const q = new URLSearchParams(arg.slice(i + 1));
  for (const [k, p] of Object.entries(PARAMS)) {
    const v = q.get(p);
    if (v === null) continue;
    if (k === 'text' || k === 'text2') d[k] = [...v].slice(0, MAX_CHARS).join('');
    else if (k === 'thick') { const n = Number(v); if (n >= THICK.min && n <= THICK.max) d.thick = Math.round(n * 2) / 2; }
    else if (has(CHOICES[k], v)) d[k] = v;
  }
  // Links and orders from before each line had its own font (f for both, j for Johor on line 2 only).
  if (!q.has('g')) {
    d.font2 = d.font;
    if (d.font === 'johor' && q.get('j') !== 'both' && d.text2.trim()) d.font = 'sport';
  }
  return d;
}
export const designHash = (d) =>
  `#/products/keychain?${new URLSearchParams(Object.entries(PARAMS).map(([k, p]) => [p, String(d[k])]))}`;
export const designUrl = (d) => `${location.origin}${location.pathname}${designHash(d)}`;

export const mm = (n) => String(Math.round(n * 10) / 10);
export function dimensions(d) {
  const [w, h] = SHAPES[d.shape].sizes[d.size];
  return d.shape === 'circle' ? `Ø${mm(w)} × ${mm(d.thick)} mm` : `${mm(w)} × ${mm(h)} × ${mm(d.thick)} mm`;
}
export const colourName = (k) => COLOURS[k].label;

// The design as label / value rows: used by the order form, the chat message and the order sheet.
export function specRows(d) {
  const words = [d.text, d.text2].map((t) => t.replace(/\s+/g, ' ').trim());
  const font = (i) => FONTS[fontOf(d, i)].label;
  return [
    ['Edition', isSpecial(d) ? 'Special edition (Johor lettering)' : 'Standard'],
    ...(words[0] ? [['Line 1', `${words[0]}  (${font(0)})`]] : []),
    ...(words[1] ? [['Line 2', `${words[1]}  (${font(1)})`]] : []),
    ['Shape', `${SHAPES[d.shape].label}, ${SIZES[d.size].toLowerCase()}`],
    ['Size', dimensions(d)],
    ['Surface', SURFACES[d.surface].label],
    ['Words colour', colourName(d.ink)],
    ['Base colour', colourName(d.base)],
    ['Key ring', `${RINGS[d.ring]} (hook ${mm(HOOK.thick)} mm thick, ${mm(HOOK.hole)} mm hole)`],
  ];
}

// ── Page ────────────────────────────────────────────────────
const chip = (group, key, inner, on, cls = '') =>
  `<button type="button" class="kc-chip ${cls}" data-k="${group}" data-v="${key}" aria-pressed="${on}">${inner}</button>`;

const shapeIcon = {
  rect: '<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M6 3h28l3 3v12l-3 3H6l-3-3V6z"/></svg>',
  oval: '<svg viewBox="0 0 40 24" aria-hidden="true"><ellipse cx="20" cy="12" rx="17" ry="9.5"/></svg>',
  circle: '<svg viewBox="0 0 40 24" aria-hidden="true"><circle cx="20" cy="12" r="10"/></svg>',
};

function swatches(group, value) {
  const row = (list) => list.map(([k, c]) => {
    const open = isOpen(k);
    return `<button type="button" class="kc-swatch ${open ? '' : 'locked'}" data-k="${group}" data-v="${k}" aria-pressed="${k === value}" aria-disabled="${!open}" aria-label="${esc(c.label)}${open ? '' : ' (locked)'}" title="${esc(c.label)}${open ? '' : ' (not available yet)'}" style="--c:${c.hex}">${open ? '' : icon('lock')}</button>`;
  }).join('');
  const all = Object.entries(COLOURS);
  return `<div class="kc-dots">${row(all.filter(([k]) => isOpen(k)))}${row(all.filter(([k]) => !isOpen(k)))}</div>`;
}

// The 3D preview with its Front / Back / Spin bar. Also used on the order sheet.
export const stageHTML = () => `
      <div class="kc-stage glass">
        <canvas class="kc-canvas" tabindex="0" role="img" aria-label="3D preview of the keychain. Drag to turn it, or use the arrow keys."></canvas>
        <div class="kc-loading"><div class="spinner"></div></div>
        <div class="kc-bar">
          <span class="kc-dims"></span>
          <span class="kc-views">
            <button type="button" class="btn sm" data-view="front">Front</button>
            <button type="button" class="btn sm" data-view="back">Back</button>
            <button type="button" class="btn sm" data-view="spin" aria-pressed="false">Spin</button>
          </span>
        </div>
      </div>`;

// EDIT ME: the terms visitors agree to before ordering.
export const TERMS = [
  'The 3D picture is only a preview. The real keychain can look slightly different in colour, shine and fine detail.',
  'It is 3D printed, so you will see and feel thin layer lines. That is normal and not a defect.',
  'Small letters and fine surface patterns can come out softer than they look on screen.',
  'Your words are printed exactly as you type them, so please check the spelling.',
  'It is made of PLA plastic, which can soften in high heat. Do not leave it in a hot car.',
  'You pay by QR first. I start printing after I see the payment in my account.',
  'For UTM Skudai students only. I deliver to every college inside the campus. There is no pickup.',
];
export const termsHTML = () => `<ul class="kc-terms">${TERMS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

function pageHTML(d, owner) {
  const group = (title, id, body, note = '') => `
    <fieldset class="kc-group">
      <legend>${title}<span class="kc-pick" data-pick="${id}"></span></legend>
      ${body}${note}
    </fieldset>`;
  return `
    <header class="page-head glass">
      <div>
        <h1>${icon('products')} Products</h1>
        <p class="muted">Things I design and 3D print. First up: make your own keychain.</p>
      </div>
    </header>
    <section class="kc-notice glass" aria-label="Who can order">
      <strong data-shopprice></strong>
      <p data-shopline></p>
    </section>
    ${owner ? '<section class="kc-notice kc-todo glass" data-noqr hidden><strong>Ordering is closed</strong><p>Add your TNG payment QR to open it.</p><button type="button" class="btn primary sm" data-shop>Shop settings</button></section>' : ''}
    <section class="kc-notice kc-todo glass" data-pending hidden></section>
    <section class="kc" aria-label="Keychain designer">
      ${stageHTML()}
      <form class="kc-panel glass" autocomplete="off">
        ${group('Words', 'words', `
          <div class="kc-words">
            <label>Line 1<input name="text" maxlength="${MAX_CHARS}" value="${esc(d.text)}" placeholder="Type a name"></label>
            <label>Line 2 <span class="muted">(optional)</span><input name="text2" maxlength="${MAX_CHARS}" value="${esc(d.text2)}" placeholder="Number, @handle…"></label>
          </div>`, '<p class="kc-hint" role="status" hidden></p>')}
        ${group('Font', 'font', `<div class="kc-row kc-lines" hidden>${[0, 1].map((i) => `<button type="button" class="kc-chip" data-line="${i}" aria-pressed="${!i}">Line ${i + 1} font<small></small></button>`).join('')}</div>
          <div class="kc-fonts">${Object.entries(FONTS).filter(([, f]) => !f.special).map(([k, f]) =>
          chip('font', k, `<span class="kc-face" style="font-family:'KC ${f.file}'">Aa</span><small>${f.label}</small>`, k === d.font, 'kc-font')).join('')}</div>`, `
          <div class="kc-special">
            <span class="kc-sub">★ Special edition</span>
            ${chip('font', 'johor', `<span class="kc-face" style="font-family:'KC johor'">Johor</span><small>Hand-drawn slanted lettering</small>`, d.font === 'johor', 'kc-font')}
          </div>`)}
        ${group('Words colour', 'ink', `<div data-swatches="ink">${swatches('ink', d.ink)}</div>`)}
        ${group('Base colour', 'base', `<div data-swatches="base">${swatches('base', d.base)}</div>`, owner
          ? `<button type="button" class="btn sm kc-manage" data-shop>${icon('lock')} Shop settings: colours, price, QR</button>` : '')}
        ${group('Shape', 'shape', `<div class="kc-row">${Object.entries(SHAPES).map(([k, s]) => chip('shape', k, `${shapeIcon[k]}${s.label}`, k === d.shape)).join('')}</div>`)}
        ${group('Size', 'size', `<div class="kc-row">${Object.entries(SIZES).map(([k, s]) => chip('size', k, `${s}<small data-size="${k}"></small>`, k === d.size)).join('')}</div>`)}
        ${group('Thickness', 'thick', `<input type="range" name="thick" min="${THICK.min}" max="${THICK.max}" step="${THICK.step}" value="${d.thick}" aria-label="Thickness in millimetres">`)}
        ${group('Surface', 'surface', `<div class="kc-surfaces">${Object.entries(SURFACES).map(([k, s]) =>
          chip('surface', k, `<canvas width="112" height="72" data-thumb="${k}" aria-hidden="true"></canvas><small>${s.label}</small>`, k === d.surface, 'kc-surf')).join('')}</div>`)}
        ${group('Key ring', 'ring', `<div class="kc-row">${Object.entries(RINGS).map(([k, l]) => chip('ring', k, l, k === d.ring)).join('')}</div>
          <p class="muted small">The hook is always ${mm(HOOK.thick)} mm thick with a ${mm(HOOK.hole)} mm hole, whatever thickness you choose.</p>`)}
        <div class="kc-order">
          ${owner ? '' : `<button type="button" class="btn primary big" data-kc="order">${icon('chat')} Order this keychain</button>`}
          <button type="button" class="btn" data-kc="copy">${icon('link')} Copy design link</button>
          <p class="muted small">${owner
            ? 'Visitors also get an “Order this keychain” button here. Their orders arrive in your Inbox with a full order sheet.'
            : 'Pay by QR, add your receipt, and your order is complete.'}</p>
          <details class="kc-tc"><summary>Terms and conditions</summary>${termsHTML()}</details>
        </div>
      </form>
    </section>`;
}

// Small shaded picture of each surface, drawn from the same height maths as the 3D model.
function drawThumb(canvas, key, plate) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height, img = g.createImageData(w, h);
  const L = [-0.5, 0.62, 0.6], S = SURFACES[key], px = 14 / w;
  let light;
  if (key === 'lowpoly') { // sample real facets
    const { pos, nor } = plate;
    const grid = new Float32Array(w * h).fill(0.6);
    for (let t = 0; t < pos.length; t += 9) {
      const X = [0, 3, 6].map((o) => (pos[t + o] + 7) / px), Y = [0, 3, 6].map((o) => (4.5 - pos[t + o + 1]) / px);
      if (nor[t + 2] < 0.05) continue;
      const v = Math.max(0, nor[t] * L[0] + nor[t + 1] * L[1] + nor[t + 2] * L[2]);
      const x0 = Math.max(0, Math.floor(Math.min(...X))), x1 = Math.min(w - 1, Math.ceil(Math.max(...X)));
      const y0 = Math.max(0, Math.floor(Math.min(...Y))), y1 = Math.min(h - 1, Math.ceil(Math.max(...Y)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const e = (a, b) => (X[b] - X[a]) * (y - Y[a]) - (Y[b] - Y[a]) * (x - X[a]);
        const a = e(0, 1), b = e(1, 2), c = e(2, 0);
        if ((a >= -0.5 && b >= -0.5 && c >= -0.5) || (a <= 0.5 && b <= 0.5 && c <= 0.5)) grid[y * w + x] = v;
      }
    }
    light = (x, y) => grid[y * w + x];
  } else {
    const at = (x, y) => S.f(x * px + 3, -y * px + 3) * S.depth;
    light = (x, y) => {
      const nx = (at(x - 1, y) - at(x + 1, y)) / (2 * px), ny = (at(x, y + 1) - at(x, y - 1)) / (2 * px);
      return Math.max(0, (nx * L[0] + ny * L[1] + L[2]) / Math.hypot(nx, ny, 1));
    };
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = 26 + 205 * light(x, y) ** 1.25, i = (y * w + x) * 4;
    img.data[i] = v; img.data[i + 1] = v * 1.01; img.data[i + 2] = Math.min(255, v * 1.05); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

const nextFrame = () => new Promise((r) => { setTimeout(r, 0); });

// Mounts the page into el. Returns a function that switches everything off.
export function mountProducts(el, { arg = '', owner = false, onOrder, onShop, pending = () => null, onResume, onCancelPending }) {
  const d = readDesign(arg);
  let dead = false, view3d = null;
  let line = 0; // which line the font buttons change
  el.innerHTML = pageHTML(d, owner);
  const root = $('.kc', el), form = $('.kc-panel', el), hint = $('.kc-hint', el);

  // Price, delivery, whether ordering is open, and an order they have not finished.
  function shopLabels() {
    const s = shopInfo(), p = owner ? null : pending(), box = $('[data-pending]', el);
    $('[data-shopprice]', el).textContent = s.delivery ? `${rm(s.price)} each` : `Now only ${rm(s.price).replace('.00', '')} each, with free delivery`;
    $('[data-shopline]', el).textContent = `For UTM Skudai students only. I deliver to every college inside the campus${s.delivery ? ` for ${rm(s.delivery)} per order` : ''}. No pickup.`;
    const todo = $('[data-noqr]', el);
    if (todo) todo.hidden = s.hasQr;
    const btn = $('[data-kc=order]', form);
    if (btn) { btn.disabled = !s.hasQr; btn.lastChild.textContent = s.hasQr ? ` Order for ${rm(s.price)}` : ' Ordering opens soon'; }
    box.hidden = !p;
    if (p) box.innerHTML = `<strong>Order ${esc(p.no)} is not finished</strong><p>If you have paid, add your receipt to complete it.</p><div class="row"><button type="button" class="btn primary sm" data-resume>Finish order</button><button type="button" class="btn sm" data-drop>Cancel it</button></div>`;
  }
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-shop]')) onShop(() => {
      $$('[data-swatches]', form).forEach((x) => { x.innerHTML = swatches(x.dataset.swatches, d[x.dataset.swatches]); });
      labels(); shopLabels();
    });
    else if (e.target.closest('[data-resume]')) onResume(() => { if (!dead) shopLabels(); });
    else if (e.target.closest('[data-drop]') && await onCancelPending()) shopLabels();
  });

  const writeUrl = () => {
    if (dead) return;
    try { history.replaceState(history.state, '', designHash(d)); } catch { /* Safari limits how often */ }
  };
  const saveUrl = debounce(writeUrl, 400);

  function labels() {
    $('.kc-dims', root).textContent = dimensions(d);
    const pick = {
      font: isSpecial(d) ? 'Special edition' : '', ink: colourName(d.ink), base: colourName(d.base), shape: SHAPES[d.shape].label,
      size: dimensions(d), thick: `${mm(d.thick)} mm with the letters`, surface: SURFACES[d.surface].label, ring: RINGS[d.ring],
    };
    for (const [k, v] of Object.entries(pick)) $(`[data-pick="${k}"]`, form).textContent = v;
    $$('[data-size]', form).forEach((s) => {
      const [w, h] = SHAPES[d.shape].sizes[s.dataset.size];
      s.textContent = d.shape === 'circle' ? `Ø${mm(w)} mm` : `${mm(w)} × ${mm(h)} mm`;
    });
    // With one line of words there is nothing to choose, so the fonts go to that line.
    const both = hasWords(d, 0) && hasWords(d, 1);
    if (!both) line = hasWords(d, 1) ? 1 : 0;
    $('.kc-lines', form).hidden = !both;
    $$('[data-line]', form).forEach((b) => {
      const i = Number(b.dataset.line);
      b.setAttribute('aria-pressed', String(i === line));
      $('small', b).textContent = FONTS[fontOf(d, i)].label;
    });
    const now = (k) => (k === 'font' ? fontOf(d, line) : d[k]);
    $$('[data-k]', form).forEach((b) => b.setAttribute('aria-pressed', String(now(b.dataset.k) === b.dataset.v)));
  }

  function showHint(info) {
    let msg = '';
    if (info.missing) msg = `This font has no “${info.missing}”, so it is left out. Try another font or character.`;
    else if (d.ink === d.base) msg = 'The words and the base are the same colour, so the words will be hard to read.';
    else if (info.cap && info.cap < 3.2) msg = 'These letters are quite small to print cleanly. Try fewer letters or a bigger size.';
    hint.textContent = msg;
    hint.hidden = !msg;
  }

  let queued = false;
  function changed(what) {
    labels(); saveUrl();
    if (!view3d) return;
    if (what === 'ink' || what === 'base') { view3d.colour(d); showHint(view3d.info); return; }
    if (queued) return;
    queued = true;
    requestAnimationFrame(async () => {
      queued = false;
      if (!dead && view3d) { await view3d.build(d); if (!dead) showHint(view3d.info); }
    });
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (name === 'thick') d.thick = Number(value);
    else if (name === 'text' || name === 'text2') d[name] = value;
    else return;
    changed(name);
  });
  // Phones: the keyboard covers half the screen, so while typing the menus step
  // aside and the preview shrinks, keeping both the words and the keychain in sight.
  const typing = (on) => document.documentElement.classList.toggle('kc-typing', on);
  form.addEventListener('focusin', (e) => {
    // Typing in a line also makes it the one whose font you change.
    if (/^text2?$/.test(e.target.name || '')) { line = e.target.name === 'text2' ? 1 : 0; labels(); }
    if (!/^text/.test(e.target.name || '') || !matchMedia('(max-width: 760px)').matches) return;
    typing(true);
    setTimeout(() => {
      if (dead || document.activeElement !== e.target) return;
      e.target.scrollIntoView({ block: 'start' }); // clear of the preview: see scroll-margin-top in the CSS
    }, 320);
  });
  form.addEventListener('focusout', () => setTimeout(() => { if (!/^text/.test(document.activeElement?.name || '')) typing(false); }, 60));
  form.addEventListener('click', async (e) => {
    const pickLine = e.target.closest('[data-line]');
    if (pickLine) { line = Number(pickLine.dataset.line); labels(); return; }
    const b = e.target.closest('[data-k]');
    if (b) {
      const { v } = b.dataset, k = b.dataset.k === 'font' && line ? 'font2' : b.dataset.k;
      if ((k === 'ink' || k === 'base') && !isOpen(v)) { toast(`${COLOURS[v].label} is locked for now. Pick one of the open colours.`, 'info'); return; }
      if (d[k] === v) return;
      d[k] = v;
      changed(k);
      return;
    }
    const act = e.target.closest('[data-kc]')?.dataset.kc;
    if (act === 'order') {
      if (!d.text.trim() && !d.text2.trim()) { toast('Type the words for your keychain first.', 'info'); $('[name=text]', form).focus(); return; }
      if ([d.text, d.text2].some((t) => t.trim().toLowerCase() === '@yourname')) { toast('Change “@yourname” to your own words, or clear it.', 'info', 5000); return; }
      const shut = [d.ink, d.base].find((k) => !isOpen(k));
      if (shut) { toast(`${COLOURS[shut].label} is locked for now. Pick another colour to order.`, 'info', 5000); return; }
      writeUrl(); // so Back returns to this design
      onOrder({ ...d }, view3d, () => { if (!dead) shopLabels(); });
    } else if (act === 'copy') {
      try { await navigator.clipboard.writeText(designUrl(d)); toast('Link copied. It opens this exact design.'); }
      catch { toast('Your browser blocked copying. The page address is the link to this design.', 'info', 5000); }
    }
  });
  labels(); shopLabels();

  (async () => {
    try {
      const T = await loadEngine();
      if (dead) return;
      const v = createView(T, $('.kc-stage', root));
      view3d = v;
      if (dead) { v.dispose(); return; }
      await v.build(d);
      if (dead) return;
      root.classList.add('ready');
      showHint(v.info);
      const sample = buildPlate({ ...makeOutline({ shape: 'rect', size: 'm', ring: 'hole' }) }, { surface: 'lowpoly', shape: 'rect', size: 'm', ring: 'hole', top: 3.2 });
      for (const c of $$('[data-thumb]', form)) { await nextFrame(); if (dead) return; drawThumb(c, c.dataset.thumb, sample); }
    } catch (e) {
      console.error(e);
      if (dead) return;
      $('.kc-loading', root).innerHTML = '<p class="muted">The 3D preview could not start on this device. You can still pick your options and order.</p>';
    }
  })();

  return () => { dead = true; typing(false); if (view3d) view3d.dispose(); };
}

// ── 3D view ─────────────────────────────────────────────────
const fontCache = new Map();
function loadFont(T, file) {
  if (!fontCache.has(file)) {
    const p = fetch(fontUrl(Object.values(FONTS).find((f) => f.file === file)))
      .then((r) => { if (!r.ok) throw new Error(`Font ${file}: ${r.status}`); return r.arrayBuffer(); })
      .then((b) => T.opentype.parse(b));
    p.catch(() => fontCache.delete(file));
    fontCache.set(file, p);
  }
  return fontCache.get(file);
}

export const loadEngine = () => import('../vendor/keychain3d.js');

export function createView(T, stage) {
  const canvas = $('.kc-canvas', stage);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping; // keeps filament colours true
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const pm = new T.PMREMGenerator(renderer);
  const room = new T.RoomEnvironment();
  const env = pm.fromScene(room, 0.03);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.5;
  pm.dispose(); room.dispose?.();

  const camera = new T.PerspectiveCamera(26, 1, 10, 900);
  const key = new T.DirectionalLight(0xffffff, 2.1);
  key.position.set(85, 95, 90); // off to the right, so the face doesn't mirror it straight at you
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 20, far: 240 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.05;
  const rimLight = new T.DirectionalLight(0xdfe8ff, 0.9);
  rimLight.position.set(-90, -20, 30);
  scene.add(key, rimLight);

  const plastic = () => new T.MeshPhysicalMaterial({ roughness: 0.48, specularIntensity: 0.7, side: 2 });
  const baseMat = plastic(), inkMat = plastic();
  const steel = new T.MeshStandardMaterial({ color: 0xc9cdd3, metalness: 1, roughness: 0.22 });

  const turn = new T.Group(), model = new T.Group();
  turn.add(model); scene.add(turn);
  const plate = new T.Mesh(new T.BufferGeometry(), baseMat), back = new T.Mesh(new T.BufferGeometry(), baseMat);
  const ringMesh = new T.Mesh(new T.TorusGeometry(10, 0.8, 20, 120), steel);
  const words = new T.Group();
  model.add(plate, back, words, ringMesh);
  for (const m of [plate, back, ringMesh]) { m.castShadow = true; m.receiveShadow = true; }

  const geo = (pos, nor) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    return g;
  };
  const shapeOf = (outer, holes = []) => {
    const s = new T.Shape(outer.map(([x, y]) => new T.Vector2(x, y)));
    s.holes = holes.map((h) => new T.Path(h.map(([x, y]) => new T.Vector2(x, y))));
    return s;
  };

  // Flat underside with "by HO" cut 0.4 mm into it, as on the printed tags.
  async function buildBack(outline, loops) {
    const font = await loadFont(T, 'archivo-black');
    const line = textPolys(font, 'by HO'), [a, b, c, e] = line.box;
    const s = Math.min(5.2 / (e - b), (outline.W * 0.95) / (c - a));
    const cy = outline.hole[1] > 1 ? -outline.H * 0.12 : 0;
    const map = (p) => p.map(([x, y]) => [-(x - (a + c) / 2) * s, (y - (b + e) / 2) * s + cy]); // mirrored: read from behind
    const pos = [], nor = [], cutZ = 0.4;
    const flat = (shape, z) => {
      const g = new T.ShapeGeometry(shape), p = g.attributes.position, ix = g.index;
      for (let i = 0; i < ix.count; i += 3) for (const k of [0, 2, 1]) { const v = ix.getX(i + k); pos.push(p.getX(v), p.getY(v), z); nor.push(0, 0, -1); }
      g.dispose();
    };
    const size = (l) => { let m = 0; for (const [x, y] of l) m = Math.max(m, Math.hypot(x, y)); return m; };
    const sorted = [...loops].sort((p, q) => size(q) - size(p));
    const cuts = line.shapes.map((g) => ({ outer: map(g.outer), holes: g.holes.map(map) }));
    flat(shapeOf(sorted[0], [...sorted.slice(1), ...cuts.map((g) => g.outer)]), 0);
    for (const g of cuts) {
      flat(shapeOf(g.outer, g.holes), cutZ);
      for (const h of g.holes) flat(shapeOf(h), 0);
      for (const l of [g.outer, ...g.holes]) for (let i = 0; i < l.length; i++) {
        const p = l[i], q = l[(i + 1) % l.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1;
        for (const [v, z] of [[p, 0], [q, 0], [q, cutZ], [p, 0], [q, cutZ], [p, cutZ]]) { pos.push(v[0], v[1], z); nor.push(dy / n, -dx / n, 0); }
      }
    }
    return geo(pos, nor);
  }

  const api = { info: {} };
  let plateKey = '', wordsKey = '', job = 0, frame = null;

  api.colour = (d) => {
    baseMat.color.set(COLOURS[d.base].hex); inkMat.color.set(COLOURS[d.ink].hex);
    draw();
  };

  api.build = async (d) => {
    const mine = ++job;
    const fonts = await Promise.all([0, 1].map((i) => loadFont(T, FONTS[fontOf(d, i)].file)));
    if (mine !== job || dead) return;
    const top = d.thick - LETTER_H;
    const outline = makeOutline(d);

    const pk = [d.shape, d.size, d.thick, d.surface, d.ring].join('|');
    if (pk !== plateKey) {
      const made = buildPlate(outline, { surface: d.surface, shape: d.shape, size: d.size, ring: d.ring, top });
      const under = await buildBack(outline, made.loops);
      if (mine !== job || dead) { under.dispose(); return; }
      plateKey = pk;
      plate.geometry.dispose(); plate.geometry = geo(made.pos, made.nor);
      back.geometry.dispose(); back.geometry = under;
      // The ring goes through the hole and leans, so it reads from every side.
      const o = new T.Vector3(outline.out[0], outline.out[1], 0), z = new T.Vector3(0, 0, 1);
      const side = new T.Vector3().crossVectors(z, o), lean = o.x < 0 ? -0.6 : 0.6;
      const v = z.clone().multiplyScalar(Math.cos(lean)).addScaledVector(side, Math.sin(lean));
      const n = new T.Vector3().crossVectors(o, v);
      ringMesh.matrixAutoUpdate = false;
      ringMesh.matrix.makeBasis(o, v, n).setPosition(outline.hole[0] + o.x * 9.6, outline.hole[1] + o.y * 9.6, HOOK.thick / 2);
      // Centre on the tag, leaning a little towards the ring.
      const cx = o.x * 4, cy = o.y * 4;
      model.position.set(-cx, -cy, -d.thick / 2);
      const [x0, y0, x1, y1] = outline.box;
      const ex = outline.hole[0] + o.x * 9.6, ey = outline.hole[1] + o.y * 9.6;
      frame = [
        Math.max(x1 - cx, cx - x0, Math.abs(ex - cx) + 9), Math.max(y1 - cy, cy - y0, Math.abs(ey - cy) + 6),
      ];
      fitCamera();
    }

    const wk = [pk, d.font, d.font2, d.text, d.text2].join('|');
    if (wk !== wordsKey) {
      wordsKey = wk;
      const given = [d.text, d.text2].map((t) => t.replace(/\s+/g, ' ').trim());
      const missing = new Set();
      const lines = given.map((t, i) => {
        const font = fonts[i];
        const text = [...t].filter((c) => { const ok = c === ' ' || font.charToGlyphIndex(c) > 0; if (!ok) missing.add(c); return ok; }).join('');
        return { ...textPolys(font, text), text, i, cap: (font.tables.os2 && font.tables.os2.sCapHeight / font.unitsPerEm) || 0.7 };
      }).filter((l) => l.shapes.length);
      for (const m of [...words.children]) { words.remove(m); m.geometry.dispose(); }
      const z0 = Math.max(0.6, top - 1.9);
      const fits = [];
      let cap = Infinity;
      if (lines.length) fitLines(outline, lines).forEach((fit, i) => {
        if (!fit.s) return;
        cap = Math.min(cap, fit.s * lines[i].cap);
        const [a, b, c, e] = lines[i].box;
        fits.push({ line: lines[i].i, text: lines[i].text, x: fit.cx, y: fit.cy, w: (c - a) * fit.s, h: (e - b) * fit.s, cap: fit.s * lines[i].cap });
        const map = (p) => p.map(([x, y]) => [(x - (a + c) / 2) * fit.s + fit.cx, (y - (b + e) / 2) * fit.s + fit.cy]);
        for (const s of lines[i].shapes) {
          const m = new T.Mesh(extrudeLetter(T, { outer: map(s.outer), holes: s.holes.map(map) }, d.thick - z0), inkMat);
          m.position.z = z0; m.castShadow = true; m.receiveShadow = true;
          words.add(m);
        }
      });
      api.info = { missing: [...missing].join(' '), cap: Number.isFinite(cap) ? cap : 0, fits };
    }
    api.colour(d);
  };

  // Turning: drag spins it round the screen's own axes, so there is no "stuck" angle.
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), q = new T.Quaternion();
  const pose = (rx, ry) => new T.Quaternion().setFromAxisAngle(X, rx).multiply(new T.Quaternion().setFromAxisAngle(Y, ry));
  const VIEWS = { front: pose(-0.42, -0.34), back: pose(-0.42, Math.PI - 0.34) };
  turn.quaternion.copy(VIEWS.front);
  let zoom = 1, goal = null, spin = !reduce, vel = [0, 0], dead = false, raf = 0, last = 0;
  const spinBtn = $('[data-view=spin]', stage);
  const setSpin = (on) => { spin = on; spinBtn.setAttribute('aria-pressed', String(on)); if (on) goal = null; draw(); };
  const rotate = (dx, dy) => {
    turn.quaternion.premultiply(q.setFromAxisAngle(Y, dx)).premultiply(q.setFromAxisAngle(X, dy)).normalize();
  };

  const distance = () => {
    const v = Math.tan((camera.fov * Math.PI) / 360), h = v * camera.aspect;
    // Tall enough for the moment the long side swings towards you.
    const tall = Math.max(frame[1], frame[1] * 0.9 + frame[0] * 0.42);
    return Math.max(frame[0] / h, tall / v) * 1.12 + 6;
  };
  function fitCamera() {
    if (!frame) return;
    camera.position.set(0, 0, distance() / zoom);
    camera.updateProjectionMatrix();
    draw();
  }

  function tick(now) {
    raf = 0;
    if (dead) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    let busy = false;
    if (goal) {
      turn.quaternion.slerp(goal, 1 - Math.exp(-dt * 9));
      if (turn.quaternion.angleTo(goal) < 0.002) { turn.quaternion.copy(goal); goal = null; } else busy = true;
    } else if (!pointers.size) {
      if (Math.hypot(...vel) > 0.02) { rotate(vel[0] * dt, vel[1] * dt); const k = Math.exp(-dt * 3.2); vel = [vel[0] * k, vel[1] * k]; busy = true; }
      if (spin && visible) { turn.quaternion.multiply(q.setFromAxisAngle(Y, dt * 0.55)); busy = true; }
    }
    renderer.render(scene, camera);
    if (busy && visible) raf = requestAnimationFrame(tick); else last = 0;
  }
  function draw() { if (!raf && !dead) raf = requestAnimationFrame(tick); }

  const pointers = new Map();
  let pinch = 0, moved = 0;
  const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const setZoom = (z) => { zoom = Math.min(3, Math.max(0.6, z)); fitCamera(); };
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    goal = null; vel = [0, 0]; if (spin) setSpin(false);
    if (pointers.size === 2) pinch = gap();
    stage.classList.add('held');
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) { const g = gap(); if (pinch) setZoom(zoom * (g / pinch)); pinch = g; return; }
    if (pointers.size > 2) return;
    const k = 0.0095;
    rotate(dx * k, dy * k);
    const dt = Math.max(8, e.timeStamp - moved) / 1000; moved = e.timeStamp;
    vel = [vel[0] * 0.5 + (dx * k / dt) * 0.5, vel[1] * 0.5 + (dy * k / dt) * 0.5].map((v) => Math.max(-9, Math.min(9, v)));
    draw();
  });
  const lift = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (e.timeStamp - moved > 90 || reduce) vel = [0, 0];
    if (!pointers.size) stage.classList.remove('held');
    pinch = 0; draw();
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && document.activeElement !== canvas) return; // plain scrolling still moves the page
    e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0014));
  }, { passive: false });
  canvas.addEventListener('dblclick', () => { zoom = 1; fitCamera(); go('front'); });
  canvas.addEventListener('keydown', (e) => {
    const m = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
    if (m) { e.preventDefault(); setSpin(false); rotate(...m); draw(); }
    else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.15);
    else if (e.key === '-') setZoom(zoom / 1.15);
  });
  function go(name) { setSpin(false); vel = [0, 0]; goal = VIEWS[name].clone(); if (reduce) { turn.quaternion.copy(goal); goal = null; } draw(); }
  $$('[data-view]', stage).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.view === 'spin') setSpin(!spin); else go(b.dataset.view);
  }));

  // Draws one still view into a 2D canvas: used for the order pictures.
  const STILLS = { ...VIEWS, flat: pose(0, 0), flatBack: pose(0, Math.PI) };
  api.still = (g, name, x, y, w, h) => {
    const keep = turn.quaternion.clone();
    turn.quaternion.copy(STILLS[name]);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.position.set(0, 0, distance()); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    g.drawImage(canvas, x, y, w, h);
    turn.quaternion.copy(keep);
    resize();
    renderer.render(scene, camera);
  };

  let visible = true;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) draw(); });
  io.observe(canvas);
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    fitCamera();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  setSpin(spin);

  api.dispose = () => {
    dead = true; job++;
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of [baseMat, inkMat, steel]) m.dispose();
    env.dispose(); renderer.dispose(); renderer.forceContextLoss();
  };
  return api;
}
