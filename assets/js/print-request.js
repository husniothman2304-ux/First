// 3D print requests: the chat message one is made of, the PDF, and the owner's request page
// with the quote. Like keychain orders, a request is a chat message with its own id ("print-…").
import { $, $$, esc, icon, toast, fmtDate, friendlyError } from './ui.js';
import { oneLine, isJpeg, copyText } from './keychain-order.js';
import { rm } from './keychain.js';

export const REQUEST_STATUSES = { new: 'Needs a price', quoted: 'Price sent', accepted: 'Accepted', printing: 'Printing', ready: 'Ready', done: 'Delivered', cancelled: 'Cancelled' };

export function newRequestId() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `print-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % abc.length]).join('')}`;
}
export const requestNo = (id) => `PR-${id.slice(6, 11)}`;
export const validRequestId = (id) => /^print-[A-Z0-9]{5,30}$/.test(id || '');

// ── The message ─────────────────────────────────────────────
// The first lines are what the owner's phone notification shows.
// Every value is one line, so nothing typed by a visitor can pose as another row.
export const requestMessage = (id, rows, { name, phone }) => [
  `🖨️ 3D print request ${requestNo(id)}`,
  ...rows.map(([k, v]) => `${k}: ${oneLine(v, 900)}`),
  `Name: ${name}`,
  `Phone: ${phone}`,
].join('\n');

const KEYS = ['For', 'Strength', 'Material', 'Quality', 'Colour', 'Quantity', 'Size', 'Needed by', 'Model', 'File link', 'About'];

export function parseRequest(m) {
  const text = String(m.text || '');
  const line = (k) => oneLine((new RegExp(`^${k}: (.*)$`, 'm').exec(text) || [])[1], 900);
  let link = '';
  try { const u = new URL(line('File link')); if (u.protocol === 'https:') link = u.href; } catch { /* none */ }
  return {
    id: m.id, no: requestNo(m.id), createdAt: m.createdAt, image: isJpeg(m.image) ? m.image : '',
    rows: KEYS.map((k) => [k, line(k)]).filter(([k, v]) => v && k !== 'File link'),
    get: line, link, name: line('Name').slice(0, 80), phone: line('Phone').slice(0, 20),
  };
}

// ── The PDF: one A4 page ────────────────────────────────────
function wrap(g, text, width) {
  const out = []; let line = '';
  for (let w of String(text).split(' ')) {
    while (g.measureText(w).width > width) { // long links
      let n = w.length; while (n > 1 && g.measureText(w.slice(0, n)).width > width) n--;
      if (line) { out.push(line); line = ''; }
      out.push(w.slice(0, n)); w = w.slice(n);
    }
    if (line && g.measureText(`${line} ${w}`).width > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  return line ? [...out, line] : out;
}
const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

async function drawPage({ rows, no, ownerName, photo, strength, quality, pic }) {
  const c = document.createElement('canvas'); c.width = 1654; c.height = 2339;
  const g = c.getContext('2d'), F = 'Inter, "Segoe UI", Arial, sans-serif', X = 130, W = c.width - 2 * X;
  const say = (t, x, y, font, colour = '#111') => { g.font = `${font} ${F}`; g.fillStyle = colour; g.fillText(t, x, y); };
  const cover = (i, x, y, w, h, fit = false) => {
    const s = (fit ? Math.min : Math.max)(w / i.naturalWidth, h / i.naturalHeight), iw = i.naturalWidth * s, ih = i.naturalHeight * s;
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 18); g.clip(); g.fillStyle = '#f1f1ef'; g.fillRect(x, y, w, h);
    g.drawImage(i, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); g.restore();
  };
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  say('3D print request', X, 180, '700 64px');
  say([no, fmtDate(Date.now()), ownerName ? `for ${ownerName}` : ''].filter(Boolean).join('   ·   '), X, 236, '500 30px', '#666');
  let y = 282;
  // The About text may be long, so it stops before the pictures.
  const floor = 1560;
  for (const [k, v] of rows) {
    g.font = `600 32px ${F}`;
    const room = Math.max(1, Math.floor((floor - y - 30) / 42));
    let lines = wrap(g, v || 'Not chosen yet', W - 330);
    if (lines.length > room) { lines = lines.slice(0, room); lines[room - 1] = `${lines[room - 1].slice(0, -2)}…`; }
    g.strokeStyle = '#ddd'; g.lineWidth = 2; g.beginPath(); g.moveTo(X, y); g.lineTo(X + W, y); g.stroke();
    say(k, X, y + 47, '500 30px', '#777');
    lines.forEach((l, i) => say(l, X + 330, y + 47 + i * 42, '600 32px', v ? '#111' : '#b3261e'));
    y += 26 + lines.length * 42 + 4;
  }
  // What they picked, in pictures
  const shots = [
    ...(strength ? [[pic(strength.pic), `Inside: ${strength.label}`, strength.tech]] : []),
    ...(quality ? [[pic(quality.pic), `Surface: ${quality.label}`, quality.tech]] : []),
    ...(photo ? [[photo, 'Your picture', '', true]] : []),
  ];
  const gap = 30, w = (W - gap * 2) / 3, h = w * 0.75, top = Math.max(y + 40, 1180);
  for (const [i, [src, title, sub, fit]] of shots.entries()) {
    const x = X + i * (w + gap);
    try { cover(await picture(src), x, top, w, h, fit); } catch { continue; }
    say(title, x, top + h + 44, '700 30px'); say(sub, x, top + h + 84, '500 27px', '#666');
  }
  const end = 2010;
  g.fillStyle = '#f4f3f0'; g.beginPath(); g.roundRect(X, end, W, 190, 20); g.fill();
  say('What happens next', X + 36, end + 58, '700 32px');
  say('Your model is sliced with these settings, then you get a price.', X + 36, end + 106, '500 29px', '#444');
  say('Printing starts only after you accept it.', X + 36, end + 148, '500 29px', '#444');
  return c;
}

function pdfFromJpeg(bytes, w, h) {
  const enc = new TextEncoder(), parts = [], at = []; let size = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, head, body) => { at[n] = size; put(`${n} 0 obj\n${head}\n`); if (body) { put('stream\n'); put(body); put('\nendstream\n'); } put('endobj\n'); };
  const draw = enc.encode('q 595.28 0 0 841.89 0 0 cm /I Do Q');
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /I 5 0 R >> >> /Contents 4 0 R >>');
  obj(4, `<< /Length ${draw.length} >>`, draw);
  obj(5, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>`, bytes);
  const start = size;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(at[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function savePdf(o) {
  const c = await drawPage(o);
  // toBlob can wait seconds for a quiet moment, and the iPhone share sheet must open soon after the tap.
  const jpg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), (x) => x.charCodeAt(0));
  const blob = pdfFromJpeg(jpg, c.width, c.height);
  const file = new File([blob], `3D-print-request${o.no ? `-${o.no}` : ''}.pdf`, { type: blob.type });
  // iPhone and iPad save files through the share sheet.
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

// ── Owner: requests in the Inbox ────────────────────────────
const pill = (s) => `<span class="pill kc-status" data-s="${esc(s)}">${esc(REQUEST_STATUSES[s] || REQUEST_STATUSES.new)}</span>`;

export function requestCardHTML(r, thread) {
  return `
    <a class="kc-ordercard glass" href="#/request/${esc(thread.id)}/${esc(r.id)}">
      ${r.image ? `<img src="${r.image}" alt="" loading="lazy">` : `<span class="kc-noimg">${icon('print')}</span>`}
      <span class="kc-ocinfo">
        <strong>${esc(r.get('About') || r.get('For') || '3D print')}</strong>
        <span class="muted small">${esc(r.no)} · ${esc(r.name || thread.name)} · ${esc(r.get('Quantity') || '1')} pc${r.get('Quantity') > 1 ? 's' : ''}<br>${esc(r.get('Material'))}, ${esc(r.get('Strength'))}</span>
        <span class="kc-ocfoot">${pill((thread.orders || {})[r.id] || 'new')}<time class="meta">${fmtDate(r.createdAt, true)}</time></span>
      </span>
    </a>`;
}

// ── Owner: one request, with the quote ──────────────────────
// 012-345 6789 → 60123456789, the form WhatsApp links need.
export function waNumber(phone) {
  const t = String(phone || ''), n = t.replace(/\D/g, '');
  if (t.trim().startsWith('+')) return n;
  return n.startsWith('00') ? n.slice(2) : n.startsWith('0') ? `6${n}` : n;
}

export function quoteMessage(no, q) {
  return [
    `🧾 Price for ${no}`,
    `Print: ${rm(q.price)}`,
    ...(q.delivery ? [`Delivery: ${rm(q.delivery)}`, `Total: ${rm(q.price + q.delivery)}`] : []),
    ...(q.time ? [`Print time: ${q.time}`] : []),
    ...(q.grams ? [`Weight: ${q.grams} g`] : []),
    ...(q.ready ? [`Ready by: ${q.ready}`] : []),
    ...(q.note ? [q.note] : []),
    'Reply YES to accept, or tell me what to change.',
  ].join('\n');
}

// slicer: the settings to use, from the customer's choices. tell(text) sends a chat message.
export function mountRequest(el, { message, thread, setStatus, tell, slicer }) {
  const r = parseRequest(message);
  let saved = (thread.orders || {})[r.id] || 'new';
  const settings = slicer(r), wa = waNumber(r.phone);
  el.innerHTML = `
    <header class="page-head glass">
      <div><h1>${icon('print')} Request ${esc(r.no)}</h1><p class="muted">${esc(r.name || thread.name)} · ${fmtDate(r.createdAt, true)}</p></div>
      <div class="row"><a class="btn" href="#/inbox">${icon('back')} Inbox</a><a class="btn" href="#/inbox/${esc(thread.id)}">${icon('chat')} Chat</a></div>
    </header>
    <div class="pr pr-req">
      <section class="pr-main">
        <div class="pr-group glass">
          <h2>What they want</h2>
          <dl class="kc-spec">${r.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
            ${r.phone ? `<div><dt>Phone</dt><dd>${esc(r.phone)}</dd></div>` : ''}</dl>
          ${r.link ? `<div class="kc-tcbox stack"><h3>Their file</h3><p class="pr-url">${esc(r.link)}</p>
            <p class="muted small">Sent by the customer. Check the address before you open it, and only open STL, STEP or 3MF files.</p>
            <a class="btn" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer nofollow">${icon('link')} Open link</a></div>` : '<p class="pr-hint">No file link yet. Ask for it in the chat.</p>'}
          ${r.image ? `<img class="pr-shot" src="${r.image}" alt="Picture from the customer">` : ''}
        </div>
      </section>
      <section class="pr-side glass">
        <label>Progress <select name="status">${Object.entries(REQUEST_STATUSES).map(([k, v]) => `<option value="${k}" ${k === saved ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="kc-tcbox stack"><h3>Slice it with</h3><p class="pr-slicer">${settings.map(esc).join('<br>')}</p></div>
        <form class="stack" novalidate>
          <h2>Send a price</h2>
          <div class="kc-words">
            <label>Print (RM)<input name="price" type="number" inputmode="decimal" min="0" max="99999" step="0.01"></label>
            <label>Delivery (RM)<input name="delivery" type="number" inputmode="decimal" min="0" max="9999" step="0.01" placeholder="0"></label>
            <label>Print time<input name="time" maxlength="40" placeholder="3 h 20 min"></label>
            <label>Weight (g)<input name="grams" type="number" inputmode="decimal" min="0" max="99999" step="any"></label>
          </div>
          <label>Ready by<input name="ready" type="date"></label>
          <label>Note <span class="muted">(optional)</span><textarea name="note" rows="2" maxlength="600"></textarea></label>
          <pre class="kc-brief" data-preview hidden></pre>
          <button class="btn primary big" type="submit" disabled>${icon('send')} Send in the chat</button>
          ${wa.length >= 9 ? `<a class="btn" data-wa target="_blank" rel="noopener noreferrer" hidden>Open in WhatsApp</a>` : ''}
          <button type="button" class="btn" data-copy hidden>Copy the text</button>
        </form>
      </section>
    </div>`;
  const form = $('form', el), sel = $('[name=status]', el), send = $('[type=submit]', form), val = (n) => form.elements.namedItem(n).value;
  const sen = (n) => { const v = Number(val(n)); return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0; };
  let text = '', busy = false;
  const update = () => {
    const price = sen('price');
    text = price ? quoteMessage(r.no, { price, delivery: sen('delivery'), time: oneLine(val('time'), 40), grams: Number(val('grams')) > 0 ? Math.round(Number(val('grams')) * 10) / 10 : 0, ready: val('ready'), note: oneLine(val('note'), 600) }) : '';
    send.disabled = busy || !text;
    $$('[data-preview], [data-wa], [data-copy]', form).forEach((x) => { x.hidden = !text; });
    $('[data-preview]', form).textContent = text;
    const a = $('[data-wa]', form); if (a) a.href = `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  };
  form.addEventListener('input', update);
  const mark = async (next) => {
    try { await setStatus(next); saved = next; sel.value = next; return true; }
    catch (e) { console.error(e); sel.value = saved; toast(friendlyError(e), 'error'); return false; }
  };
  sel.addEventListener('change', async () => { if (await mark(sel.value)) toast(`Marked as ${REQUEST_STATUSES[saved].toLowerCase()}.`); });
  $('[data-copy]', form).addEventListener('click', async () => { toast((await copyText(text)) ? 'Copied.' : 'Copying was blocked. Select the text instead.'); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!text || busy) return;
    busy = true; update();
    try { await tell(text); toast('Price sent in the chat.'); await mark('quoted'); }
    catch (err) { console.error(err); toast(`The price was not sent. ${friendlyError(err)}`, 'error'); }
    busy = false; update();
  });
}
