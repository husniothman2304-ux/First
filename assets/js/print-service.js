// 3D Print page: a customer ticks how they want their part printed, sees what infill and
// print quality mean, then sends the request or downloads it as a PDF.
// The message, the owner's request page and the quote are in print-request.js.
// The pictures come from tools/print-guide-pictures.py.
import { $, $$, esc, icon, toast, openModal, store, friendlyError, fitDataUrl } from './ui.js';
import { COLOURS, isOpen } from './keychain.js';
import { copyText, oneLine } from './keychain-order.js';
import { newRequestId, requestNo, requestMessage, savePdf } from './print-request.js';

const pic = (name) => new URL(`../img/print/${name}.jpg`, import.meta.url).href;

// ── EDIT ME: the choices ────────────────────────────────────
// "slicer" is only shown to the owner, on the request page.
export const PURPOSES = {
  show: { label: 'Show the idea', text: 'To look at or present', suits: 'light' },
  fit: { label: 'Check size and fit', text: 'Does it fit together?', suits: 'light' },
  work: { label: 'Test how it works', text: 'Moving parts, clips, hinges', suits: 'medium' },
  use: { label: 'Use it for real', text: 'Used again and again', suits: 'medium' },
  load: { label: 'Hold weight or force', text: 'It gets pushed, pulled or loaded', suits: 'strong' },
};
export const STRENGTHS = {
  light: { label: 'Light', tech: '15% infill, 2 walls', price: 1, text: 'Cheapest and fastest. Good for display. Can break if pushed hard.', pic: 'inside-light', slicer: 'Infill 15% grid, 2 walls' },
  medium: { label: 'Medium', tech: '30% infill, 3 walls', price: 2, text: 'Handles daily use and some force.', pic: 'inside-medium', slicer: 'Infill 30% grid, 3 walls' },
  strong: { label: 'Strong', tech: '60% infill, 5 walls', price: 3, text: 'For parts that carry load. More plastic, so it takes longer and costs more.', pic: 'inside-strong', slicer: 'Infill 60% grid, 5 walls' },
};
export const QUALITIES = {
  fast: { label: 'Fast', tech: '0.28 mm layers', price: 1, text: 'You can see the lines. Quickest and cheapest.', pic: 'quality-fast', slicer: 'Layer height 0.28 mm' },
  standard: { label: 'Standard', tech: '0.20 mm layers', price: 2, text: 'Looks good, fair price. Right for most parts.', pic: 'quality-standard', slicer: 'Layer height 0.20 mm' },
  fine: { label: 'Fine', tech: '0.12 mm layers', price: 3, text: 'Smoothest. Takes the longest.', pic: 'quality-fine', slicer: 'Layer height 0.12 mm' },
};
export const MATERIALS = {
  pla: { label: 'PLA', text: 'Stiff and neat. Best for models and most prototypes. Goes soft in a hot car.' },
  petg: { label: 'PETG', text: 'Tougher. Bends a little before it breaks. Better with heat and water.' },
  asa: { label: 'ASA', text: 'For outdoors. Handles sun and heat.' },
  tpu: { label: 'TPU', text: 'Soft and bendy, like rubber.' },
};
export const MODELS = {
  file: { label: 'I have a 3D file', text: 'STL, STEP or 3MF' },
  drawing: { label: 'I have a drawing or photo', text: 'With sizes, if you can' },
  idea: { label: 'I only have an idea', text: 'Describe it in question 1' },
};
const ANY = 'Not sure, you choose';
const MAX_MM = 256; // the printer's bed and height
const DRAFT = 'print-draft';
const ORDER = ['light', 'medium', 'strong'];

const named = (list, k) => (k === 'any' ? ANY : list[k] ? list[k].label + (list[k].tech ? ` (${list[k].tech})` : '') : '');

// What they chose, as rows. Used for the summary, the message and the PDF.
export function requestRows(d) {
  const size = [d.sx, d.sy, d.sz].filter(Boolean);
  return [
    ['For', d.purpose.map((k) => PURPOSES[k].label).join(', ')],
    ['Strength', named(STRENGTHS, d.strength)],
    ['Material', named(MATERIALS, d.material)],
    ['Quality', named(QUALITIES, d.quality)],
    ['Colour', d.colour === 'any' ? 'Any colour' : COLOURS[d.colour] ? COLOURS[d.colour].label : ''],
    ['Quantity', String(d.qty)],
    ...(size.length ? [['Size', `${size.join(' × ')} mm`]] : []),
    ...(d.by ? [['Needed by', d.by]] : []),
    ['Model', named(MODELS, d.model)],
    ...(d.link ? [['File link', d.link]] : []),
    ...(d.about ? [['About', d.about]] : []),
  ];
}

// Only a full https address counts as a file link.
export function cleanLink(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^[a-z]+:/i.test(t) ? t : `https://${t}`);
    return u.protocol === 'https:' && u.hostname.includes('.') && u.href.length <= 600 ? u.href : null;
  } catch { return null; }
}

// ── The page ────────────────────────────────────────────────
const coins = (n) => `<span class="pr-coins" aria-label="Cost ${n} of 3">${[1, 2, 3].map((i) => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;

const pictureCards = (name, list, alt) => `
  <div class="pr-cards">${Object.entries(list).map(([k, o]) => `
    <label class="pr-card pr-pic">
      <input type="radio" name="${name}" value="${k}">
      <img src="${pic(o.pic)}" alt="${esc(alt(o))}" width="880" height="660" loading="lazy">
      <span class="pr-cardtext"><strong>${o.label} <em class="pr-best" hidden>Suits you</em></strong>
        <b>${o.tech}</b><span>${o.text}</span><span class="pr-cost">Cost ${coins(o.price)}</span></span>
    </label>`).join('')}
  </div>
  ${anyCard(name)}`;
const anyCard = (name) => `<label class="pr-card pr-any"><input type="radio" name="${name}" value="any"><span class="pr-cardtext"><strong>${ANY}</strong></span></label>`;
const textCards = (name, list, type = 'radio') => Object.entries(list).map(([k, o]) => `
  <label class="pr-card"><input type="${type}" name="${name}" value="${k}"><span class="pr-cardtext"><strong>${o.label}</strong><span>${o.text}</span></span></label>`).join('');

function pageHTML(owner) {
  const group = (n, id, title, body, intro = '') => `
    <fieldset class="pr-group glass" data-group="${id}">
      <legend class="sr-only">${title}</legend>
      <h2><span class="pr-n">${n}</span> ${title}</h2>
      ${intro ? `<p class="pr-intro">${intro}</p>` : ''}
      ${body}
    </fieldset>`;
  const colours = Object.entries(COLOURS).filter(([k]) => isOpen(k));
  return `
    <header class="page-head glass">
      <div>
        <h1>${icon('print')} 3D Print</h1>
        <p class="muted">Have a prototype? Tick how you want it printed. I slice it and send you a price.</p>
      </div>
      ${owner ? `<button type="button" class="btn primary" data-pr="share">${icon('link')} Copy link for customers</button>` : ''}
    </header>
    <ol class="pr-flow glass">
      <li><strong>Tick</strong> your options</li><li><strong>Send</strong> your model</li><li><strong>Get</strong> a price</li><li><strong>Say yes</strong>, I print it</li>
    </ol>
    <form class="pr" novalidate autocomplete="on">
      <div class="pr-main">
        ${group(1, 'purpose', 'What is it for?', `
          <div class="pr-cards">${textCards('purpose', PURPOSES, 'checkbox')}</div>
          <label>Tell me more <span class="muted">(optional)</span><textarea name="about" rows="2" maxlength="900" placeholder="What is it, and what must it do?"></textarea></label>`, 'Tick all that fit.')}
        ${group(2, 'strength', 'How strong?', pictureCards('strength', STRENGTHS, (o) => `Inside of a ${o.label.toLowerCase()} print: ${o.tech}`),
    '<strong>Infill</strong> is the grid inside a print. Prints are not solid: more infill means stronger, but heavier, slower and more expensive. Part of the top is left open here so you can see it.')}
        ${group(3, 'quality', 'How smooth?', pictureCards('quality', QUALITIES, (o) => `Round part close up, printed in ${o.tech}`),
    'A print is built from thin <strong>layers</strong>. Thinner layers look smoother but take longer. This is a 15 mm wide part, close up.')}
        ${group(4, 'material', 'Which material?', `<div class="pr-cards">${textCards('material', MATERIALS)}${anyCard('material')}</div>
          <p class="pr-hint" data-stock hidden>I will check that I have this one, and tell you in your quote.</p>`)}
        ${group(5, 'colour', 'Which colour?', `
          <div class="pr-dots">${colours.map(([k, c]) => `<label class="pr-dot"><input type="radio" name="colour" value="${k}"><span class="pr-swatch" style="--c:${c.hex}"></span>${esc(c.label)}</label>`).join('')}
            <label class="pr-dot"><input type="radio" name="colour" value="any"><span class="pr-swatch any"></span>Any colour</label></div>`)}
        ${group(6, 'model', 'Your model', `
          <div class="pr-cards">${textCards('model', MODELS)}</div>
          <label data-link hidden>Link to your file <span class="muted">(Google Drive, OneDrive…)</span><input name="link" type="url" inputmode="url" maxlength="600" placeholder="https://drive.google.com/…" autocomplete="off"></label>
          <p class="muted small" data-link hidden>Set the file to “Anyone with the link”, so I can open it. No link yet? You can send it in the chat later.</p>
          <div class="pr-photo"><label class="btn">${icon('photos')} <span>Add a picture</span><input type="file" name="photo" accept="image/*" class="kc-file"></label>
            <span class="muted small">Screenshot, drawing or photo (optional)</span>
            <img alt="Your picture" hidden><button type="button" class="btn sm" data-pr="nophoto" hidden>Remove picture</button></div>
          <div class="pr-three">
            <label>Length<input name="sx" type="number" inputmode="decimal" min="0" max="5000" step="any" placeholder="mm"></label>
            <label>Width<input name="sy" type="number" inputmode="decimal" min="0" max="5000" step="any" placeholder="mm"></label>
            <label>Height<input name="sz" type="number" inputmode="decimal" min="0" max="5000" step="any" placeholder="mm"></label>
          </div>
          <p class="pr-hint" data-big hidden>Over ${MAX_MM} mm is too big for one print. I can split it into parts that join.</p>
          <div class="kc-words">
            <label>How many?<input name="qty" type="number" inputmode="numeric" min="1" max="500" step="1" value="1"></label>
            <label>Needed by <span class="muted">(optional)</span><input name="by" type="date"></label>
          </div>`)}
      </div>
      <aside class="pr-side glass" aria-label="Your request">
        <h2>Your request</h2>
        <dl class="kc-spec" data-sum></dl>
        ${owner ? '<p class="muted small">You are signed in as the owner, so you cannot send a request to yourself. This is what customers see.</p>' : `
        <label>Your name<input name="name" maxlength="80" autocomplete="name"></label>
        <label>WhatsApp number<input name="phone" type="tel" maxlength="20" autocomplete="tel" placeholder="012-345 6789"></label>
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <button type="submit" class="btn primary big">${icon('send')} Send and get a price</button>`}
        <button type="button" class="btn" data-pr="pdf">${icon('notes')} Download as PDF</button>
        ${owner ? '' : '<p class="muted small">Free to ask, no payment now. I only print after you accept the price.</p>'}
      </aside>
    </form>`;
}

// send({ id, name, text, image }) delivers the request. ownerName is shown on the PDF.
export function mountPrint(el, { owner, ownerName, send }) {
  el.innerHTML = pageHTML(owner);
  const form = $('.pr', el), field = (n) => form.elements.namedItem(n);
  let photo = '';
  const num = (n) => { const v = parseFloat(field(n).value); return v > 0 && v <= 5000 ? Math.round(v * 10) / 10 : 0; };
  const radio = (n) => ($(`input[name=${n}]:checked`, form) || {}).value || '';
  const today = () => { const t = new Date(); return new Date(t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const read = () => ({
    purpose: $$('input[name=purpose]:checked', form).map((b) => b.value),
    strength: radio('strength'), quality: radio('quality'), material: radio('material'), colour: radio('colour'), model: radio('model'),
    about: oneLine(field('about').value, 900), link: radio('model') === 'file' ? cleanLink(field('link').value) : '',
    sx: num('sx'), sy: num('sy'), sz: num('sz'), by: /^\d{4}-\d\d-\d\d$/.test(field('by').value) ? field('by').value : '',
    qty: Math.min(500, Math.max(1, parseInt(field('qty').value, 10) || 1)),
  });

  // Unfinished choices stay on this device, so leaving to copy a file link loses nothing.
  const TEXT = ['about', 'link', 'sx', 'sy', 'sz', 'qty', 'by', 'name', 'phone'];
  const keep = () => {
    const d = read();
    store.set(DRAFT, JSON.stringify({ ...d, ...Object.fromEntries(TEXT.filter(field).map((n) => [n, field(n).value])) }));
  };
  try {
    const d = JSON.parse(store.get(DRAFT) || 'null');
    if (d) {
      TEXT.forEach((n) => { if (field(n) && typeof d[n] === 'string') field(n).value = d[n]; });
      $$('input[type=radio], input[type=checkbox]', form).forEach((b) => { b.checked = b.name === 'purpose' ? (d.purpose || []).includes(b.value) : d[b.name] === b.value; });
    }
  } catch { /* old or broken draft */ }
  if (field('name') && !field('name').value) field('name').value = store.get('commenter-name') || '';

  function refresh() {
    const d = read();
    $('[data-sum]', form).innerHTML = requestRows({ ...d, link: d.link || '', about: '' })
      .map(([k, v]) => `<div><dt>${k}</dt><dd${v ? '' : ' class="pr-todo"'}>${esc(v || 'Not chosen yet')}</dd></div>`).join('');
    const best = ORDER[Math.max(-1, ...d.purpose.map((k) => ORDER.indexOf(PURPOSES[k].suits)))];
    $$('input[name=strength]', form).forEach((b) => { const t = $('.pr-best', b.parentElement); if (t) t.hidden = b.value !== best; });
    $$('[data-link]', form).forEach((x) => { x.hidden = d.model !== 'file'; });
    $('[data-stock]', form).hidden = !d.material || d.material === 'pla' || d.material === 'any';
    $('[data-big]', form).hidden = Math.max(d.sx, d.sy, d.sz) <= MAX_MM;
    $$('.pr-wrong', form).forEach((g) => { if (g.dataset.group === 'purpose' ? d.purpose.length : d[g.dataset.group]) g.classList.remove('pr-wrong'); });
    return d;
  }
  field('by').min = today();
  form.addEventListener('input', () => { refresh(); keep(); });
  refresh();

  const file = field('photo'), img = $('.pr-photo img', form), btn = $('.pr-photo .btn span', form), drop = $('[data-pr=nophoto]', form);
  const setPhoto = (u) => { photo = u; if (u) img.src = u; else img.removeAttribute('src'); img.hidden = drop.hidden = !u; btn.textContent = u ? 'Change picture' : 'Add a picture'; };
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    btn.textContent = 'Opening…';
    try { setPhoto(await fitDataUrl(f, [[1400, 0.8], [1100, 0.74], [900, 0.68], [700, 0.6], [560, 0.5]], 340_000)); }
    catch (e) { setPhoto(photo); toast(friendlyError(e), 'error', 6000); }
  });

  const pdf = (d, no) => savePdf({ rows: requestRows({ ...d, link: d.link || '' }), no, ownerName, photo, strength: STRENGTHS[d.strength], quality: QUALITIES[d.quality], pic });
  const busy = async (b, job) => { b.disabled = true; try { await job(); } catch (e) { console.error(e); toast(`The PDF could not be made. ${friendlyError(e)}`, 'error'); } finally { b.disabled = false; } };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pr]');
    if (!b) return;
    if (b.dataset.pr === 'nophoto') setPhoto('');
    else if (b.dataset.pr === 'pdf') busy(b, () => pdf(read(), ''));
    else if (b.dataset.pr === 'share') {
      const url = `${location.origin}${location.pathname}#/print`;
      toast((await copyText(url)) ? 'Link copied. Send it to your customer.' : url, 'info', 6000);
    }
  });

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (owner || sending || field('website').value) return; // bots fill in the hidden field
    const d = refresh();
    const missing = ['purpose', 'strength', 'quality', 'material', 'colour', 'model'].filter((g) => (g === 'purpose' ? !d.purpose.length : !d[g]));
    if (missing.length) {
      missing.forEach((g) => $(`[data-group=${g}]`, form).classList.add('pr-wrong'));
      const g = $(`[data-group=${missing[0]}]`, form);
      g.scrollIntoView({ block: 'start', behavior: 'smooth' });
      $('input', g).focus({ preventScroll: true });
      toast(missing.length === 1 ? 'One question is still open.' : `${missing.length} questions are still open.`, 'error', 4000);
      return;
    }
    const stop = (n, msg) => { field(n).focus(); toast(msg, 'error', 5000); };
    if (d.link === null) return stop('link', 'That link does not look right. It should start with https://');
    const name = oneLine(field('name').value, 80), phone = oneLine(field('phone').value, 20);
    if (!name) return stop('name', 'Please add your name.');
    if (!/^[0-9+ ()-]{8,20}$/.test(phone)) return stop('phone', 'Please add your WhatsApp number, for example 012-345 6789.');
    const id = newRequestId(), no = requestNo(id), b = $('[type=submit]', form), label = b.innerHTML;
    sending = true; b.disabled = true; b.textContent = 'Sending…';
    try {
      await send({ id, name, image: photo, text: requestMessage(id, requestRows(d), { name, phone }) });
    } catch (err) {
      console.error(err);
      toast(`Your request was not sent. ${friendlyError(err)}`, 'error', 7000);
      return;
    } finally { sending = false; b.disabled = false; b.innerHTML = label; }
    store.set(DRAFT, '');
    openModal({
      title: 'Request sent',
      body: `<div class="kc-done stack"><span class="kc-tick">${icon('check')}</span><h3>${esc(no)}</h3>
        <p class="muted">Thank you, ${esc(name)}. ${esc(ownerName)} will slice your model and send you the price.${d.model === 'file' && !d.link ? ' Please send your file link in the chat.' : ''}</p>
        <button type="button" class="btn primary big" data-x="chat">${icon('chat')} Open the chat</button>
        <button type="button" class="btn" data-x="pdf">${icon('notes')} Download as PDF</button></div>`,
      onMount(body, close) {
        $('[data-x=chat]', body).onclick = () => { close(); location.hash = '#/contact'; };
        $('[data-x=pdf]', body).onclick = (ev) => busy(ev.currentTarget, () => pdf(d, no));
      },
    });
  });
}

// Owner: the slicer settings that match a request.
export function slicerSettings(r) {
  const pick = (list, key) => (Object.values(list).find((o) => r.get(key).startsWith(`${o.label} (`)) || {}).slicer || `${key}: your choice`;
  return [pick(STRENGTHS, 'Strength'), pick(QUALITIES, 'Quality'), `Material: ${r.get('Material') === ANY ? 'your choice' : r.get('Material')}, ${r.get('Colour').toLowerCase()}`];
}
