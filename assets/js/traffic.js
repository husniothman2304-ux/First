// Visitor counting, and the owner's Traffic page.
// The browser remembers only "last visited on this day"; no ID is sent or stored.
import { $, esc, icon, store } from './ui.js';

// ── Counting ────────────────────────────────────────────────
const send = (body) => {
  fetch('/api/visit', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
};
const myDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const tablet = () => /iPad|Tablet/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || (/Android/.test(navigator.userAgent) && !/Mobile/.test(navigator.userAgent));
const device = () => (tablet() ? 'Tablet' : /iPhone|Android|Mobile/.test(navigator.userAgent) ? 'Phone' : 'Computer');

const KNOWN = [
  [/instagram/, 'Instagram'], [/tiktok|musical/, 'TikTok'], [/whatsapp|^wa\.me$/, 'WhatsApp'], [/facebook|^fb\./, 'Facebook'],
  [/(^|\.)google\.|googlequicksearchbox/, 'Google'], [/(^|\.)bing\./, 'Bing'], [/telegram|^t\.me$/, 'Telegram'],
  [/youtube|youtu\.be/, 'YouTube'], [/^t\.co$|twitter|^x\.com$/, 'X'], [/strava/, 'Strava'], [/linkedin|^lnkd\.in$/, 'LinkedIn'],
];
const named = (s) => (KNOWN.find(([re]) => re.test(s)) || [])[1];

function source() {
  const ua = navigator.userAgent;
  if (/Instagram/.test(ua)) return 'Instagram';
  if (/TikTok|musical_ly|Bytedance/i.test(ua)) return 'TikTok';
  const tag = (new URLSearchParams(location.search).get('utm_source') || '').toLowerCase();
  if (tag) return named(tag) || tag.slice(0, 40);
  let host = '';
  try { host = new URL(document.referrer).hostname.toLowerCase(); } catch { /* none */ }
  if (host && host !== location.hostname) return named(host) || host.replace(/^www\./, '').slice(0, 40);
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'Home Screen app';
  return 'Direct';
}

const COUNTED = new Set(['projects', 'course', 'activities', 'lifestyle', 'products', 'print', 'calendar', 'contact']);
let last = null;
// Devices the owner has signed in on are never counted, even after signing out.
const mine = (owner) => { if (owner) store.set('owner-device', '1'); return owner || store.get('owner-device') === '1'; };

export function trackPage(seg, arg, owner) {
  if (mine(owner) || navigator.webdriver) return;
  const name = seg.split('?')[0];
  let id = '';
  try { id = decodeURIComponent(arg || ''); } catch { return; }
  const page = !name ? 'home' : name === 'p' && id ? `p:${id}` : COUNTED.has(name) ? name : '';
  if (!page || page === last) return;
  last = page;
  const before = store.get('visit-day');
  const today = before !== myDay();
  if (today) store.set('visit-day', myDay());
  send(today ? { page, today, isNew: !before, source: source(), device: device() } : { page });
}

export const trackClick = (name, owner) => { if (!mine(owner)) send({ click: name }); };

// ── Traffic page ────────────────────────────────────────────
const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const nice = (day, o) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const n0 = (n) => Number(n || 0).toLocaleString('en-US');
const PAGE_NAMES = { home: 'About me (home)', projects: 'Projects', course: 'Course', activities: 'Activities', lifestyle: 'Lifestyle', products: 'Products', print: '3D Print', calendar: 'Calendar', contact: 'Contact' };
const CLICK_NAMES = { instagram: 'Instagram', tiktok: 'TikTok' };

const sum = (list, k) => list.reduce((a, d) => a + (d[k] || 0), 0);
function merge(list, k) {
  const m = new Map();
  for (const d of list) for (const [name, n] of Object.entries(d[k] || {})) m.set(name, (m.get(name) || 0) + n);
  return [...m].sort((a, b) => b[1] - a[1]);
}
const roundMax = (v) => {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 6, 8, 10].map((x) => x * p).find((x) => x >= v);
};

function listHTML(title, rows, empty) {
  const keep = rows.length === 9 ? 9 : 8;
  const top = rows.slice(0, keep);
  const rest = rows.slice(keep).reduce((a, r) => a + r[1], 0);
  if (rest) top.push([`${rows.length - 8} more`, rest]);
  const max = Math.max(1, ...top.map((r) => r[1]));
  return `<section class="glass tr-card"><h2>${esc(title)}</h2>${top.length ? `<ul class="tr-list">${top.map(([name, n]) => `
    <li><span class="tr-name">${esc(name)}</span><span class="tr-n">${n0(n)}</span>
      <span class="tr-track" aria-hidden="true"><i style="width:${(100 * n) / max}%"></i></span></li>`).join('')}</ul>`
    : `<p class="muted small">${esc(empty)}</p>`}</section>`;
}

function chartHTML(days) {
  const max = roundMax(Math.max(...days.map((d) => d.visitors || 0)));
  const every = days.length <= 7 ? 1 : days.length <= 30 ? 7 : 21;
  return `
    <div class="tr-plot" style="--n:${days.length}">
      <div class="tr-y" aria-hidden="true"><span>${n0(max)}</span><span>${n0(max / 2)}</span><span>0</span></div>
      <div class="tr-cols">${days.map((d, i) => `
        <button type="button" class="tr-col" data-i="${i}" aria-label="${esc(nice(d.date, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${n0(d.visitors)} visitors, ${n0(d.views)} pages opened">
          <i style="height:${(100 * (d.visitors || 0)) / max}%"></i></button>`).join('')}
        <div class="tr-tip" hidden></div></div>
      <div class="tr-x ${days.length > 7 ? 'dates' : ''}" aria-hidden="true">${days.map((d, i) => {
    const show = (days.length - 1 - i) % every === 0;
    return `<span>${show ? `<b>${esc(days.length <= 7 ? nice(d.date, { weekday: 'short' }) : nice(d.date, { day: 'numeric', month: 'short' }))}</b>` : ''}</span>`;
  }).join('')}</div>
    </div>`;
}

export function mountTraffic(el, { getToken, titles, stale }) {
  let range = 7;
  let run = 0;
  el.innerHTML = `
    <header class="page-head glass">
      <div><h1>${icon('chart')} Traffic</h1><p class="muted">Who visits your website. Only you can see this page.</p></div>
      <div class="tr-range" role="group" aria-label="Period">${[7, 30, 90].map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === range}">${n} days</button>`).join('')}</div>
    </header>
    <div class="tr-body" aria-live="polite"><div class="loading"><div class="spinner"></div></div></div>`;
  const body = $('.tr-body', el);

  async function load() {
    const me = ++run;
    body.classList.add('is-loading');
    try {
      const r = await fetch('/api/traffic', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: await getToken(), days: range }) });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data || !data.today) throw new Error((data && data.error) || 'Traffic is only available on the live website.');
      const names = await titles().catch(() => ({}));
      if (me !== run || stale()) return;
      draw(data, names);
    } catch (e) {
      if (me !== run || stale()) return;
      body.innerHTML = `<div class="empty glass"><p>${esc(e.message || 'Could not load the numbers.')}</p><button class="btn" data-again>Try again</button></div>`;
      $('[data-again]', body).addEventListener('click', load);
    }
    body.classList.remove('is-loading');
  }

  function draw({ today, since, days: all }, names) {
    const pick = (from) => Array.from({ length: range }, (_, i) => { const date = shift(from, i); return { visitors: 0, views: 0, newPeople: 0, ...(all[date] || {}), date }; });
    const start = shift(today, 1 - range);
    const days = pick(start);
    const prevStart = shift(start, -range);
    // Only compare when the whole earlier period was counted.
    const prev = since && since <= prevStart ? pick(prevStart) : null;
    const was = (k) => (prev ? `${n0(sum(prev, k))} in the ${range} days before` : '');
    const clicks = merge(days, 'clicks');
    const taps = clicks.reduce((a, c) => a + c[1], 0);
    const tile = (label, value, note) => `<div class="glass tr-tile"><span>${label}</span><strong>${n0(value)}</strong><small class="muted">${esc(note)}</small></div>`;
    const pageName = (k) => (k.startsWith('p:') ? names[k.slice(2)] || 'A post you deleted' : PAGE_NAMES[k] || k);

    body.innerHTML = `
      <div class="tr-tiles">
        ${tile('Visitors', sum(days, 'visitors'), was('visitors') || `${n0(days[days.length - 1].visitors)} today`)}
        ${tile('New people', sum(days, 'newPeople'), was('newPeople') || 'First time on this website')}
        ${tile('Pages opened', sum(days, 'views'), was('views') || 'By all visitors')}
        ${tile('Social taps', taps, clicks.map(([k, n]) => `${CLICK_NAMES[k] || k} ${n0(n)}`).join(' · ') || 'Instagram and TikTok')}
      </div>
      <section class="glass tr-card">
        <h2>Visitors each day</h2>
        ${chartHTML(days)}
        <details class="tr-table"><summary>Show as a table</summary>
          <table><thead><tr><th>Day</th><th>Visitors</th><th>New people</th><th>Pages opened</th></tr></thead>
          <tbody>${[...days].reverse().map((d) => `<tr><td>${esc(nice(d.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</td><td>${n0(d.visitors)}</td><td>${n0(d.newPeople)}</td><td>${n0(d.views)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>
      <div class="tr-grid">
        ${listHTML('Where they came from', merge(days, 'sources'), 'No visitors yet.')}
        ${listHTML('Most opened pages', merge(days, 'pages').map(([k, n]) => [pageName(k), n]), 'No pages opened yet.')}
        ${listHTML('Places (approximate)', merge(days, 'places'), 'No visitors yet.')}
        ${listHTML('Devices', merge(days, 'devices'), 'No visitors yet.')}
      </div>
      <p class="muted small tr-note">${since ? `Counting since ${esc(nice(since, { day: 'numeric', month: 'long', year: 'numeric' }))}. ` : 'Counting has started; the first visitor will show up here. '}A person counts once a day on each device. Your own devices are not counted once you have signed in on them. Names are not collected: you see who someone is only when they chat, comment or order.</p>`;

    const tip = $('.tr-tip', body);
    const cols = $('.tr-cols', body);
    const show = (b) => {
      const d = days[+b.dataset.i];
      tip.replaceChildren();
      const v = document.createElement('strong');
      v.textContent = `${n0(d.visitors)} ${d.visitors === 1 ? 'visitor' : 'visitors'}`;
      const s = document.createElement('span');
      s.textContent = `${nice(d.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${n0(d.views)} ${d.views === 1 ? 'page' : 'pages'}`;
      tip.append(v, s);
      tip.hidden = false;
      const x = b.offsetLeft + b.offsetWidth / 2;
      tip.style.left = `${Math.max(0, Math.min(cols.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2))}px`;
    };
    cols.addEventListener('pointerover', (e) => { const b = e.target.closest('.tr-col'); if (b) show(b); });
    cols.addEventListener('focusin', (e) => { const b = e.target.closest('.tr-col'); if (b) show(b); });
    cols.addEventListener('pointerleave', () => { tip.hidden = true; });
    cols.addEventListener('focusout', () => { tip.hidden = true; });
  }

  $('.tr-range', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (!b || +b.dataset.n === range) return;
    range = +b.dataset.n;
    el.querySelectorAll('.tr-range button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    load();
  });
  load();
}
