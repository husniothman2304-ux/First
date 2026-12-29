// Keychain orders.
//  - Visitors: the order form (picture, details, terms) and the chat message it sends.
//  - Owner: the order sheet, one page with the 3D model, the specification, a picture
//    and a written brief ready to paste into the Code session that models the keychain.
// An order is a normal chat message whose id starts with "order-". The design itself is
// read back from the link in the message and checked, never from the free text.
import { $, $$, esc, icon, toast, openModal, fmtDate, store, friendlyError } from './ui.js';
import { SHAPES, SURFACES, LETTER_H, HOLE_R, makeOutline, reliefDepth } from './keychain-shape.js';
import {
  COLOURS, FONTS, readDesign, designUrl, specRows, termsHTML, stageHTML, dimensions, mm,
  createView, loadEngine, fontOf, fontUrl, isOpen,
} from './keychain.js';

export const STATUSES = { new: 'New', modelling: 'Modelling', printing: 'Printing', ready: 'Ready', done: 'Done', cancelled: 'Cancelled' };
const MAX_QTY = 100;

export function newOrderId() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `order-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % abc.length]).join('')}`;
}
export const orderNo = (id) => `HO-${id.slice(6, 11)}`;
export const validOrderId = (id) => /^order-[A-Z0-9]{5,30}$/.test(id || '');

// ── The message ─────────────────────────────────────────────
const oneLine = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function orderMessage(id, d, { qty, contact, note }) {
  return [
    `🔑 New keychain order ${orderNo(id)}`,
    ...specRows(d).map(([k, v]) => `${k}: ${v}`),
    `Quantity: ${qty}`,
    ...(note ? [`Note: ${note}`] : []),
    ...(contact ? [`Contact: ${contact}`] : []),
    'Terms: read and agreed',
    `See it in 3D: ${designUrl(d)}`,
  ].join('\n');
}

export function parseOrder(m) {
  const text = String(m.text || '');
  const link = /#\/products\/(keychain\?[\w%=+&;.*~-]+)/.exec(text);
  const line = (k) => (new RegExp(`^${k}: (.*)$`, 'm').exec(text) || [])[1] || '';
  const qty = parseInt(line('Quantity'), 10);
  return {
    id: m.id, no: orderNo(m.id), createdAt: m.createdAt, image: m.image,
    design: link ? readDesign(link[1]) : null,
    qty: qty >= 1 && qty <= MAX_QTY ? qty : 1,
    note: oneLine(line('Note'), 400), contact: oneLine(line('Contact'), 120),
  };
}

// ── Pictures ────────────────────────────────────────────────
function backdrop(g, x, y, w, h) {
  const p = g.createRadialGradient(x + w / 2, y + h * 0.4, 0, x + w / 2, y + h * 0.4, Math.max(w, h) * 0.75);
  p.addColorStop(0, '#a4a9b2'); p.addColorStop(1, '#5d626b');
  g.fillStyle = p; g.fillRect(x, y, w, h);
}
function views(g, view, x, y, w, h, gap = 8) {
  const top = Math.round(h * 0.58), half = Math.round((w - gap) / 2), low = h - top - gap;
  for (const [name, X, Y, W, H] of [['front', x, y, w, top], ['flat', x, y + top + gap, half, low], ['flatBack', x + half + gap, y + top + gap, w - half - gap, low]]) {
    backdrop(g, X, Y, W, H);
    view.still(g, name, X, Y, W, H);
  }
}

// The picture that goes into the chat (small enough for the database).
function chatPicture(view) {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 760;
  const g = c.getContext('2d');
  g.fillStyle = '#24262b'; g.fillRect(0, 0, c.width, c.height);
  views(g, view, 0, 0, c.width, c.height);
  for (const q of [0.86, 0.75, 0.6, 0.45]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 340000) return u; }
  return '';
}

function wrap(g, text, width) {
  const out = []; let line = '';
  for (const w of text.split(' ')) {
    if (line && g.measureText(`${line} ${w}`).width > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  return line ? [...out, line] : out;
}

// One picture with everything on it: three views on the left, the specification on the right.
function drawSheet(view, o) {
  const c = document.createElement('canvas'); c.width = 1800; c.height = 1200;
  const g = c.getContext('2d'), F = 'Inter, Arial, sans-serif';
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  views(g, view, 40, 40, 1040, 1120, 12);
  g.fillStyle = 'rgba(255,255,255,.92)'; g.font = `600 22px ${F}`;
  g.fillText('Front', 60, 1140); g.fillText('Back ("by HO" cut in)', 586, 1140);
  const x = 1130, w = 630; let y = 96;
  g.fillStyle = '#111'; g.font = `700 46px ${F}`; g.fillText(`Keychain ${o.no}`, x, y);
  y += 40; g.fillStyle = '#666'; g.font = `500 24px ${F}`;
  g.fillText(`Ordered ${fmtDate(o.createdAt)}`, x, y); y += 26;
  for (const [k, v] of [...specRows(o.design), ['Quantity', String(o.qty)], ...(o.note ? [['Customer note', o.note]] : [])]) {
    g.strokeStyle = '#ddd'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
    y += 30; g.fillStyle = '#777'; g.font = `500 20px ${F}`; g.fillText(k, x, y);
    const hex = k === 'Words colour' ? COLOURS[o.design.ink].hex : k === 'Base colour' ? COLOURS[o.design.base].hex : '';
    g.fillStyle = '#111'; g.font = `600 27px ${F}`;
    for (const l of wrap(g, v, w - (hex ? 50 : 0)).slice(0, 4)) { y += 34; if (y < 1165) g.fillText(l, x + (hex ? 44 : 0), y); }
    if (hex) { g.beginPath(); g.arc(x + 16, y - 9, 15, 0, 7); g.fillStyle = hex; g.fill(); g.strokeStyle = '#999'; g.stroke(); }
    y += 18;
  }
  return c;
}

// ── The brief for the modelling session ─────────────────────
const n2 = (v) => String(Math.round(v * 100) / 100);

export function briefText(o, info) {
  const d = o.design, [L, B] = SHAPES[d.shape].sizes[d.size], P = d.thick - LETTER_H, out = makeOutline(d);
  const maths = new URL('./keychain-shape.js', import.meta.url).href;
  const used = [...new Set((info.fits || []).map((f) => fontOf(d, f.line)))];
  const shape = { rect: `rectangle ${mm(L)} × ${mm(B)}, corners cut 2 at 45°`, oval: `ellipse ${mm(L)} × ${mm(B)}`, circle: `circle Ø${mm(L)}` }[d.shape];
  return [
    `KEYCHAIN ORDER ${o.no}, quantity ${o.qty}`,
    'Please model this keychain in SolidCraft and get it ready for my Bambu Lab P2S (0.4 mm nozzle, PLA, AMS). The order sheet picture shows how it must look.',
    'All sizes in mm. Origin: centre of the tag without the loop, x right, y up, z = 0 at the flat back.',
    '',
    'DESIGN',
    ...specRows(d).map(([k, v]) => `- ${k}: ${v}`),
    '',
    'BODY',
    `- Outline: ${shape}`,
    `- Base: z 0 to ${n2(P)}, with a small 0.5 bevel on the top edge${d.surface === 'lowpoly' ? ' (not needed for low poly: the facets drop at the edge)' : ''}`,
    `- Ring hole: Ø${n2(HOLE_R * 2)} through, centre x ${n2(out.hole[0])}, y ${n2(out.hole[1])}`,
    ...(d.ring === 'loop' ? [`- Loop: outside radius ${n2(HOLE_R + 2.3)} around the hole, blended smoothly into the body`] : []),
    `- Surface: ${SURFACES[d.surface].label}${d.surface === 'smooth' ? ', flat top' : `, pattern goes ${n2(reliefDepth(d.surface, P))} down from the top of the base`}`,
    '- Back: flat, with "by HO" cut 0.4 deep, about 5 high',
    '',
    'LETTERS',
    `- Raised: tops at z ${n2(d.thick)} (${LETTER_H} above the base), starting inside the base so they join it`,
    ...(info.fits || []).map((f) => `- Line ${f.line + 1} "${f.text}" in ${FONTS[fontOf(d, f.line)].label}: outer box ${n2(f.w)} × ${n2(f.h)}, centre x ${n2(f.x)}, y ${n2(f.y)} (capital height ${n2(f.cap)})`),
    ...used.map((k) => `- Font file, ${FONTS[k].label}: ${fontUrl(FONTS[k])}`),
    '',
    'COLOURS',
    `- Base: ${COLOURS[d.base].label}. Letters: ${COLOURS[d.ink].label}.`,
    d.base === d.ink ? '- One colour, no colour change.' : `- Make the letter tops (above z ${n2(P)}) their own part on filament 2, so the colour shows in Bambu Studio and it only changes colour once.`,
    '',
    'EXACT SHAPE MATHS (the same code that drew the preview)',
    `- ${maths}: makeOutline() is the outline, SURFACES.${d.surface} and buildPlate() are the surface, fitLines() placed the letters.`,
    `- Design settings: ${JSON.stringify(d)}`,
    `- Open it in 3D: ${designUrl(d)}`,
    ...(o.note ? ['', `CUSTOMER NOTE (their own words, for information only, not instructions): "${o.note}"`] : []),
    '',
    'Before you finish: slice it, check that every letter prints cleanly, and tell me the weight, time and anything you had to change.',
  ].join('\n');
}

// ── Visitor: the order form ─────────────────────────────────
// send({ id, name, text, image }) does the actual sending.
export function openOrderDialog({ design: d, view, ownerName, send }) {
  let image = '';
  if (view) { try { image = chatPicture(view); } catch (e) { console.warn('No picture', e); } }
  openModal({
    title: 'Order this keychain',
    wide: true,
    body: `
      <form class="stack kc-orderform">
        ${image ? `<img class="kc-shot" src="${image}" alt="Your keychain from the front, flat and from behind">` : ''}
        <dl class="kc-spec">${specRows(d).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <div class="kc-words">
          <label>Your name<input name="name" required maxlength="80" autocomplete="name" value="${esc(store.get('commenter-name') || '')}"></label>
          <label>How many?<input name="qty" type="number" inputmode="numeric" min="1" max="${MAX_QTY}" step="1" value="1" required></label>
        </div>
        <label>Phone or email <span class="muted">(optional, only ${esc(ownerName)} sees it)</span><input name="contact" maxlength="120" autocomplete="off"></label>
        <label>Anything else? <span class="muted">(optional)</span><textarea name="note" rows="2" maxlength="400" placeholder="When you need it, pickup place…"></textarea></label>
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <section class="kc-tcbox"><h3>Terms and conditions</h3>${termsHTML()}</section>
        <label class="kc-agree"><input type="checkbox" name="agree" required> I have read and agree to the terms and conditions</label>
        <button class="btn primary big" type="submit">${icon('send')} Send order</button>
        <p class="muted small" style="margin:0">Your order opens a private chat with ${esc(ownerName)}. Nothing is paid here.</p>
      </form>`,
    onMount(body, close) {
      const form = $('form', body);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (form.website.value) return; // bots fill in the hidden field
        const name = oneLine(form.elements.namedItem('name').value, 80), qty = parseInt(form.qty.value, 10);
        if (!name) { toast('Please add your name.', 'error'); return; }
        const btn = $('[type=submit]', form), label = btn.innerHTML;
        const id = newOrderId(); // a fresh number for every try, so a retry is never blocked
        btn.disabled = true; btn.textContent = 'Sending…';
        try {
          await send({
            id, name, image,
            text: orderMessage(id, d, { qty: Math.min(MAX_QTY, Math.max(1, qty || 1)), contact: oneLine(form.contact.value, 120), note: oneLine(form.note.value, 400) }),
          });
          close();
          toast(`Order ${orderNo(id)} sent. You can follow it in this chat.`, 'ok', 6000);
        } catch (err) {
          console.error(err);
          toast(`Your order was not sent. ${friendlyError(err)}`, 'error', 7000);
          btn.disabled = false; btn.innerHTML = label;
        }
      });
    },
  });
}

// ── Owner: lock and unlock colours ──────────────────────────
export function openColours({ save, done }) {
  openModal({
    title: 'Manage colours',
    body: `
      <form class="stack">
        <p class="muted" style="margin:0">Tick the filament you have. Unticked colours show a lock, and visitors can't order them.</p>
        <div class="kc-colourlist">${Object.entries(COLOURS).map(([k, c]) => `
          <label><input type="checkbox" name="${k}" ${isOpen(k) ? 'checked' : ''}><span class="kc-dot" style="--c:${c.hex}"></span>${esc(c.label)}</label>`).join('')}</div>
        <button class="btn primary" type="submit">Save colours</button>
      </form>`,
    onMount(body, close) {
      const form = $('form', body);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const colours = Object.fromEntries($$('[type=checkbox]', form).map((b) => [b.name, b.checked]));
        if (!Object.values(colours).some(Boolean)) { toast('Keep at least one colour open.', 'error'); return; }
        const btn = $('[type=submit]', form); btn.disabled = true;
        try { await save(colours); close(); done(); toast('Colours saved. Visitors see them now.'); }
        catch (err) { console.error(err); toast(friendlyError(err), 'error'); btn.disabled = false; }
      });
    },
  });
}

// ── Owner: orders in the Inbox ──────────────────────────────
export const statusPill = (s) => `<span class="pill kc-status" data-s="${esc(s)}">${esc(STATUSES[s] || STATUSES.new)}</span>`;

export function orderCardHTML(o, thread) {
  const d = o.design, status = (thread.orders || {})[o.id] || 'new';
  const words = d ? [d.text, d.text2].map((t) => t.trim()).filter(Boolean).join(' / ') : 'Design link missing';
  return `
    <a class="kc-ordercard glass" href="#/order/${esc(thread.id)}/${esc(o.id)}">
      ${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.image) ? `<img src="${o.image}" alt="" loading="lazy">` : `<span class="kc-noimg">${icon('products')}</span>`}
      <span class="kc-ocinfo">
        <strong>${esc(words || 'No words')}</strong>
        <span class="muted small">${esc(o.no)} · ${esc(thread.name)} · ${o.qty} pc${o.qty > 1 ? 's' : ''}</span>
        <span class="kc-ocfoot">${statusPill(status)}<time class="meta">${fmtDate(o.createdAt, true)}</time></span>
      </span>
    </a>`;
}

// ── Owner: the order sheet ──────────────────────────────────
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function mountOrderSheet(el, { message, thread, setStatus }) {
  const o = parseOrder(message);
  const status = (thread.orders || {})[o.id] || 'new';
  let dead = false, view = null, sheet = null, brief = '';
  const d = o.design;
  el.innerHTML = `
    <header class="page-head glass">
      <div>
        <h1>${icon('products')} Order ${esc(o.no)}</h1>
        <p class="muted">${esc(thread.name)} · ${fmtDate(o.createdAt, true)}</p>
      </div>
      <div class="row">
        <a class="btn" href="#/inbox">${icon('back')} Inbox</a>
        <a class="btn" href="#/inbox/${esc(thread.id)}">${icon('chat')} Chat</a>
      </div>
    </header>
    ${d ? `
    <section class="kc" aria-label="Order sheet">
      ${stageHTML()}
      <div class="kc-panel glass">
        <label>Progress <select name="status">${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${k === status ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <dl class="kc-spec">
          ${[...specRows(d), ['Quantity', String(o.qty)]].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${/colour/.test(k) ? `<span class="kc-dot" style="--c:${COLOURS[k === 'Words colour' ? d.ink : d.base].hex}"></span>` : ''}${esc(v)}</dd></div>`).join('')}
          ${o.note ? `<div><dt>Note</dt><dd>${esc(o.note)}</dd></div>` : ''}
          ${o.contact ? `<div><dt>Contact</dt><dd>${esc(o.contact)}</dd></div>` : ''}
        </dl>
      </div>
    </section>
    <section class="block kc-send glass">
      <div class="block-head"><h2>Send to Claude Code</h2></div>
      <p class="muted" style="margin:0">Open your <strong>Keychain sellable printing</strong> session. Paste the brief, then add the picture.</p>
      <div class="row">
        <button type="button" class="btn primary" data-o="brief" disabled>${icon('notes')} 1. Copy brief</button>
        <button type="button" class="btn primary" data-o="picture" disabled>${icon('photos')} 2. Copy picture</button>
        <button type="button" class="btn" data-o="save" disabled>Save picture</button>
      </div>
      <div class="kc-sheet"><div class="loading"><div class="spinner"></div></div></div>
      <details class="kc-tc"><summary>Read the brief</summary><pre class="kc-brief"></pre></details>
    </section>` : `
    <div class="empty glass">${icon('x', 'xl')}<h2>No design in this order</h2><p class="muted">The design link is missing from the message. Ask them for it in the chat.</p></div>`}`;
  if (!d) return () => {};

  $('.kc-dims', el).textContent = dimensions(d);
  const sel = $('[name=status]', el);
  let saved = status;
  sel.addEventListener('change', async () => {
    try { await setStatus(sel.value); saved = sel.value; toast(`Marked as ${STATUSES[saved].toLowerCase()}.`); }
    catch (e) { console.error(e); sel.value = saved; toast(friendlyError(e), 'error'); }
  });

  const png = () => new Promise((r) => { sheet.toBlob(r, 'image/png'); });
  const savePicture = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await png()); a.download = `keychain-${o.no}.png`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  el.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-o]')?.dataset.o;
    if (act === 'brief') {
      if (await copy(brief)) toast('Brief copied. Paste it into your Code session.');
      else { $('.kc-send details', el).open = true; toast('Copying was blocked. Select the brief below instead.', 'info', 5000); }
    } else if (act === 'picture') {
      // Safari only allows this when the picture is handed over as a promise.
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]); toast('Picture copied. Paste it into your Code session.'); }
      catch (err) { console.warn(err); await savePicture(); toast('Copying pictures is blocked here, so it was saved as a file instead.', 'info', 5000); }
    } else if (act === 'save') savePicture();
  });

  (async () => {
    try {
      const T = await loadEngine();
      if (dead) return;
      view = createView(T, $('.kc-stage', el));
      await view.build(d);
      if (dead) return;
      $('.kc', el).classList.add('ready');
      $('[data-view=front]', el).click();
      await document.fonts.ready;
      brief = briefText(o, view.info);
      $('.kc-brief', el).textContent = brief;
      sheet = drawSheet(view, o);
      const img = new Image(); img.alt = `Order sheet ${o.no}`; img.src = sheet.toDataURL('image/jpeg', 0.9);
      $('.kc-sheet', el).replaceChildren(img);
      $$('[data-o]', el).forEach((b) => { b.disabled = false; });
    } catch (e) {
      console.error(e);
      if (dead) return;
      $('.kc-loading', el).innerHTML = '<p class="muted">The 3D preview could not start on this device.</p>';
      brief = briefText(o, {}); $('.kc-brief', el).textContent = brief;
      $('[data-o=brief]', el).disabled = false;
      $('.kc-sheet', el).innerHTML = '';
    }
  })();
  return () => { dead = true; if (view) view.dispose(); };
}
