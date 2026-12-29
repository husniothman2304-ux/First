// Buying a keychain:
//  1. Details: check the design, name, college, phone, terms.
//  2. Payment: pay the total by QR, add the receipt, confirm.
// Nothing reaches the owner until step 2 is confirmed, and then the order and its
// receipt are saved together, so there are no half orders.
// Also here: the owner's shop settings (price, delivery, payment QR, colours).
import { $, $$, esc, icon, toast, openModal, store, friendlyError, fitDataUrl, confirmDialog } from './ui.js';
import { COLOURS, isOpen, readDesign, designHash, specRows, termsHTML, shopInfo, orderTotal, rm } from './keychain.js';
import { newOrderId, orderNo, orderMessage, receiptMessage, chatPicture, copyText, oneLine, MAX_QTY } from './keychain-order.js';

// EDIT ME: where you deliver. "Other" lets them type a college that is not listed.
const COLLEGES = [
  'Kolej Rahman Putra (KRP)', 'Kolej Tun Fatimah (KTF)', 'Kolej Tun Razak (KTR)', 'Kolej Tun Hussein Onn (KTHO)',
  'Kolej Tun Dr. Ismail (KTDI)', 'Kolej Tuanku Canselor (KTC)', 'Kolej Perdana (KP)', 'Kolej 9 & 10 (K9K10)',
  'Kolej Datin Seri Endon (KDSE)', "Kolej Dato' Onn Jaafar (KDOJ)",
];
const OTHER = 'Other college in campus';

// ── The order being made ────────────────────────────────────
// Paying means leaving for a banking app, and phones may reload this page meanwhile.
// So the unfinished order is kept on the visitor's own device until it is sent.
const KEY = 'kc-pending', KEEP = 48 * 3600e3;
export function pendingOrder() {
  try {
    const p = JSON.parse(store.get(KEY) || 'null');
    return p && /^order-[A-Z0-9]{5,30}$/.test(p.id) && Date.now() - p.at < KEEP ? p : null;
  } catch { return null; }
}
const savePending = (p) => {
  try { localStorage.setItem(KEY, JSON.stringify(p)); }
  catch { store.set(KEY, JSON.stringify({ ...p, image: '' })); } // no room for the picture
};
const clearPending = () => { try { localStorage.removeItem(KEY); } catch { /* blocked */ } };
export async function cancelPending() {
  const p = pendingOrder();
  if (p && !(await confirmDialog(`Cancel order ${orderNo(p.id)}? Only do this if you have not paid yet.`, { ok: 'Cancel order' }))) return false;
  clearPending();
  return true;
}

// ── Receipts: photo, screenshot or PDF → one small picture ──
async function pdfPicture(file) {
  const pdf = await import('../vendor/pdfjs/pdf.min.js');
  pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  try {
    const page = await doc.getPage(1), base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 1300 / Math.max(base.width, base.height)) });
    const c = document.createElement('canvas');
    c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport, background: '#fff' }).promise;
    return await new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read that PDF.'))), 'image/png'); });
  } finally { doc.destroy(); }
}
async function receiptPicture(file) {
  if (file.size > 25e6) throw new Error('That file is too big. Use a screenshot of the receipt instead.');
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf && file.type && !file.type.startsWith('image/')) throw new Error('Please choose a photo, screenshot or PDF.');
  try {
    return await fitDataUrl(isPdf ? await pdfPicture(file) : file, [[1300, 0.8], [1100, 0.72], [950, 0.65], [800, 0.55], [640, 0.5]], 340_000);
  } catch (e) {
    console.warn(e);
    throw new Error('That file could not be opened. Try a screenshot of the receipt.');
  }
}

async function saveQr(url) {
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], 'payment-qr.jpg', { type: blob.type });
  // iPhone and iPad save pictures through the share sheet.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ── The dialog ──────────────────────────────────────────────
const priceRows = (qty) => {
  const { price, delivery } = shopInfo();
  return `
    <div><dt>Keychain${qty > 1 ? 's' : ''}</dt><dd>${qty} × ${rm(price)}</dd></div>
    <div><dt>Delivery to your college</dt><dd>${delivery ? rm(delivery) : 'Free'}</dd></div>
    <div class="kc-total"><dt>Total</dt><dd>${rm(orderTotal(qty))}</dd></div>`;
};

// api: { refresh(), getQr(), send({ id, name, text, image, receiptText, receipt }) }
// resume: open the unfinished order on its payment step.
export async function openCheckout({ design, view, ownerName, api, resume = false, done = () => {} }) {
  const old = pendingOrder();
  if (resume && !old) return;
  // One order number per unfinished order, so what they typed in the payment note stays right.
  const p = old || { id: newOrderId(), qty: 1, name: store.get('commenter-name') || '' };
  if (!resume) {
    p.hash = designHash(design); p.image = '';
    if (view) { try { p.image = chatPicture(view); } catch (e) { console.warn('No picture', e); } }
  }
  p.at = Date.now();
  const d = readDesign(p.hash);
  let qr = '';
  try { await api.refresh(); qr = await api.getQr(); } catch (e) { toast(friendlyError(e), 'error'); return; }
  if (!qr) { toast('Ordering is not open yet. Please come back soon.', 'info', 5000); return; }

  openModal({
    title: `Order ${orderNo(p.id)}`,
    wide: true,
    locked: true,
    body: '<div class="kc-checkout"></div>',
    onClose: done,
    onMount(body, close) {
      const box = $('.kc-checkout', body);
      const top = () => { const m = body.closest('.modal'); [m, body, m && m.parentElement].forEach((x) => { if (x) x.scrollTop = 0; }); };
      const steps = (n) => `<ol class="kc-steps"><li ${n === 1 ? 'aria-current="step"' : ''}>1. Details</li><li ${n === 2 ? 'aria-current="step"' : ''}>2. Payment</li></ol>`;

      function details() {
        const known = !p.college || COLLEGES.includes(p.college);
        box.innerHTML = `
          <form class="stack kc-orderform">
            ${steps(1)}
            ${p.image ? `<img class="kc-shot" src="${esc(p.image)}" alt="Your keychain from the front, flat and from behind">` : ''}
            <dl class="kc-spec">${specRows(d).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
            <div class="kc-words">
              <label>Your name<input name="name" required maxlength="80" autocomplete="name" value="${esc(p.name || '')}"></label>
              <label>How many?<input name="qty" type="number" inputmode="numeric" min="1" max="${MAX_QTY}" step="1" value="${p.qty}" required></label>
            </div>
            <label>Your college<select name="college" required>
              <option value="">Choose your college</option>
              ${COLLEGES.map((c) => `<option ${c === p.college ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              <option ${known ? '' : 'selected'}>${OTHER}</option></select></label>
            <label data-other ${known ? 'hidden' : ''}>College name<input name="other" maxlength="60" value="${known ? '' : esc(p.college)}"></label>
            <div class="kc-words">
              <label>Block and room<input name="room" required maxlength="60" autocomplete="off" placeholder="M12, room 205" value="${esc(p.room || '')}"></label>
              <label>WhatsApp number<input name="phone" type="tel" required maxlength="20" pattern="[0-9+ \\-]{8,20}" title="Numbers only, for example 012-345 6789" autocomplete="tel" value="${esc(p.phone || '')}"></label>
            </div>
            <label>Anything else? <span class="muted">(optional)</span><textarea name="note" rows="2" maxlength="400" placeholder="Best time to deliver…">${esc(p.note || '')}</textarea></label>
            <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
            <dl class="kc-spec kc-price">${priceRows(p.qty)}</dl>
            <section class="kc-tcbox"><h3>Terms and conditions</h3>${termsHTML()}</section>
            <label class="kc-agree"><input type="checkbox" name="agree" required> I am a UTM Skudai student, and I agree to the terms and conditions</label>
            <button class="btn primary big" type="submit">Continue to payment</button>
            <p class="muted small" style="margin:0">Only ${esc(ownerName)} sees your details.</p>
          </form>`;
        const form = $('form', box), el = (n) => form.elements.namedItem(n);
        const qty = () => Math.min(MAX_QTY, Math.max(1, parseInt(el('qty').value, 10) || 1));
        el('qty').addEventListener('input', () => { $('.kc-price', form).innerHTML = priceRows(qty()); });
        const other = () => { const on = el('college').value === OTHER; $('[data-other]', form).hidden = !on; el('other').required = on; };
        el('college').addEventListener('change', other); other();
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (el('website').value) return; // bots fill in the hidden field
          const val = (n, max) => oneLine(el(n).value, max);
          Object.assign(p, {
            name: val('name', 80), qty: qty(), room: val('room', 60), phone: val('phone', 20), note: val('note', 400),
            college: el('college').value === OTHER ? val('other', 60) : el('college').value, step: 'pay',
          });
          if (!p.name || !p.college || !p.room) { toast('Please fill in your name, college and room.', 'error'); return; }
          store.set('commenter-name', p.name);
          savePending(p);
          payment(); top();
        });
      }

      function payment() {
        const total = rm(orderTotal(p.qty)), no = orderNo(p.id);
        let receipt = '';
        box.innerHTML = `
          <form class="stack kc-orderform">
            ${steps(2)}
            <div class="kc-pay">
              <img class="kc-qr" src="${esc(qr)}" alt="Payment QR code">
              <div class="stack">
                <div><span class="muted">Pay exactly</span><strong class="kc-amount">${total}</strong>
                  <span class="muted small">${p.qty} × ${rm(shopInfo().price)}${shopInfo().delivery ? ` + ${rm(shopInfo().delivery)} delivery` : ''}</span></div>
                <div><span class="muted">Write this in the payment note</span>
                  <button type="button" class="btn kc-ref" data-p="ref">${esc(no)} <small>Copy</small></button></div>
                <button type="button" class="btn" data-p="qr">Save QR picture</button>
              </div>
            </div>
            <ol class="kc-terms">
              <li>On this phone: save the QR, open your TNG eWallet or bank app, press Scan, then pick the QR from your gallery.</li>
              <li>Pay ${total} and write ${esc(no)} in the note.</li>
              <li>Save the receipt, come back here and add it below.</li>
            </ol>
            <label>Name on the account you paid from<input name="payer" required maxlength="80" autocomplete="off" value="${esc(p.payer || p.name)}"></label>
            <div class="kc-drop">
              <label class="btn">${icon('photos')} <span>Add your receipt</span><input type="file" name="receipt" accept="image/*,application/pdf,.pdf" class="kc-file"></label>
              <span class="muted small">Photo, screenshot or PDF</span>
              <img class="kc-receipt" alt="Your receipt" hidden>
            </div>
            <button class="btn primary big" type="submit" disabled>I have paid. Confirm order</button>
            <p class="muted small" style="margin:0">Your order is only complete after you press this. You can close this and come back: it stays saved on this device for 2 days.</p>
            <button type="button" class="btn sm" data-p="back">${icon('back')} Change details</button>
          </form>`;
        const form = $('form', box), send = $('[type=submit]', form), pic = $('.kc-receipt', form), file = $('.kc-file', form);
        file.addEventListener('change', async () => {
          const f = file.files[0];
          if (!f) return;
          const name = $('.kc-drop .btn span', form);
          send.disabled = true; name.textContent = 'Opening…';
          try {
            receipt = await receiptPicture(f);
            pic.src = receipt; pic.hidden = false; name.textContent = 'Change receipt';
          } catch (e) { toast(e.message, 'error', 6000); name.textContent = receipt ? 'Change receipt' : 'Add your receipt'; }
          file.value = '';
          send.disabled = !receipt;
        });
        form.addEventListener('click', async (e) => {
          const act = e.target.closest('[data-p]')?.dataset.p;
          if (act === 'ref') toast((await copyText(no)) ? `${no} copied.` : `Your order number is ${no}.`);
          else if (act === 'qr') saveQr(qr).catch(() => toast('Press and hold the QR to save it.', 'info'));
          else if (act === 'back') { p.payer = oneLine(form.elements.namedItem('payer').value, 80); details(); top(); }
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!receipt || send.disabled) return;
          p.payer = oneLine(form.elements.namedItem('payer').value, 80);
          if (!p.payer) { toast('Please add the name on the account you paid from.', 'error'); return; }
          savePending(p);
          send.disabled = true; send.textContent = 'Sending your order…';
          try {
            await api.send({
              id: p.id, name: p.name, image: p.image, receipt,
              text: orderMessage(p.id, d, { ...p, total }), receiptText: receiptMessage(p.id, total, p.payer),
            });
          } catch (err) {
            console.error(err);
            toast(`Your order was not sent yet. ${friendlyError(err)}`, 'error', 7000);
            send.disabled = false; send.textContent = 'I have paid. Confirm order';
            return;
          }
          clearPending();
          box.innerHTML = `
            <div class="kc-done stack">
              <span class="kc-tick">${icon('check')}</span>
              <h3>Order ${esc(no)} is complete</h3>
              <p class="muted">Thank you, ${esc(p.name)}. ${esc(ownerName)} checks the payment first, then prints your keychain and delivers it to ${esc(p.college)}.</p>
              <button type="button" class="btn primary big" data-p="chat">${icon('chat')} Open my order chat</button>
            </div>`;
          top();
          $('[data-p=chat]', box).addEventListener('click', () => { close(); location.hash = '#/contact'; });
        });
      }

      if (resume && p.step === 'pay') payment(); else details();
    },
  });
}

// ── Owner: shop settings ────────────────────────────────────
// Is there really a QR in the picture? null = this browser can't tell.
async function hasQrCode(url) {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const img = new Image(); img.src = url; await img.decode();
    return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(img)).length > 0;
  } catch { return null; }
}

export async function openShopSettings({ api, done }) {
  let qr = '', changed = false;
  try { await api.refresh(); qr = await api.getQr(); } catch (e) { toast(friendlyError(e), 'error'); return; }
  const { price, delivery } = shopInfo();
  openModal({
    title: 'Shop settings',
    body: `
      <form class="stack">
        <div class="kc-words">
          <label>Price each (RM)<input name="price" type="number" inputmode="decimal" min="0.10" max="999" step="0.01" required value="${(price / 100).toFixed(2)}"></label>
          <label>Delivery per order (RM)<input name="delivery" type="number" inputmode="decimal" min="0" max="99" step="0.01" required value="${(delivery / 100).toFixed(2)}"></label>
        </div>
        <section class="kc-tcbox stack">
          <h3>Payment QR</h3>
          <p class="muted small" style="margin:0">Customers pay to this QR. Use the one from your own TNG eWallet. Ordering stays closed until you add it.</p>
          <img class="kc-qr" alt="Your payment QR" ${qr ? `src="${esc(qr)}"` : 'hidden'}>
          <label class="btn">${icon('photos')} <span>${qr ? 'Change QR picture' : 'Add QR picture'}</span><input type="file" accept="image/*" class="kc-file"></label>
        </section>
        <section class="kc-tcbox stack">
          <h3>Filament colours</h3>
          <p class="muted small" style="margin:0">Tick the ones you have. The rest show a lock.</p>
          <div class="kc-colourlist">${Object.entries(COLOURS).map(([k, c]) => `
            <label><input type="checkbox" name="${k}" ${isOpen(k) ? 'checked' : ''}><span class="kc-dot" style="--c:${c.hex}"></span>${esc(c.label)}</label>`).join('')}</div>
        </section>
        <button class="btn primary big" type="submit">Save</button>
      </form>`,
    onMount(body, close) {
      const form = $('form', body), file = $('.kc-file', form), img = $('.kc-qr', form);
      file.addEventListener('change', async () => {
        const f = file.files[0];
        if (!f) return;
        try {
          const url = await fitDataUrl(f, [[1200, 0.9], [1000, 0.85], [800, 0.8]], 340_000);
          if ((await hasQrCode(url)) === false) toast('I could not find a QR code in that picture. Please check it.', 'error', 6000);
          qr = url; changed = true; img.src = url; img.hidden = false;
        } catch (e) { console.warn(e); toast('That picture could not be opened.', 'error'); }
        file.value = '';
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const colours = Object.fromEntries($$('[type=checkbox]', form).map((b) => [b.name, b.checked]));
        if (!Object.values(colours).some(Boolean)) { toast('Keep at least one colour open.', 'error'); return; }
        const sen = (n) => Math.round(Number(form.elements.namedItem(n).value) * 100);
        const btn = $('[type=submit]', form); btn.disabled = true;
        try {
          if (changed) await api.saveQr(qr);
          await api.save({ colours, price: sen('price'), delivery: sen('delivery'), hasQr: !!qr });
          close(); done(); toast('Saved. Visitors see it now.');
        } catch (err) { console.error(err); toast(friendlyError(err), 'error'); btn.disabled = false; }
      });
    },
  });
}
