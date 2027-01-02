import { loadBackend } from './backend.js';
import { mountChat } from './chat.js';
import { projectFieldsHTML, mountProjectFields, projectDetailsHTML, projectCardExtras, BODY_TEMPLATE, MAX_PHOTOS } from './project.js';
import { pendingImports, importCardsHTML, importProject } from './importer.js';
import { mountCalendar, downloadIcs, TYPES as CAL_TYPES } from './calendar.js';
import { CAL_EVENTS } from './calendar-data.js';
import { DEFAULT_PROFILE } from './config.js';
import { registerSW, pushStatus, enablePush, disablePush, testPush } from './push.js';
import { mountStrava, stravaReturnToast } from './strava.js';
import { SOCIALS, socialName, socialHTML } from './social.js';
import { trackPage, trackClick, mountTraffic } from './traffic.js';
import { mountProducts, setShop } from './keychain.js';
import { orderCardHTML, parseOrder, mountOrderSheet, validOrderId, receiptId, orderNo } from './keychain-order.js';
import { openCheckout, openShopSettings, pendingOrder, cancelPending } from './keychain-checkout.js';
import { mountPrint, slicerSettings } from './print-service.js';
import { requestCardHTML, parseRequest, mountRequest, validRequestId } from './print-request.js';
import {
  $, $$, esc, md, plain, safeUrl, imgSrc, hasImg, fsImageId, fmtDate, debounce, store, friendlyError,
  icon, toast, openModal, confirmDialog, resizeImage, isImageFile,
} from './ui.js';

// ── Setup ───────────────────────────────────────────────────
let api;
try {
  api = await loadBackend();
} catch (e) {
  console.error(e);
  document.getElementById('view').innerHTML =
    `<div class="empty glass">${icon('x', 'xl')}<h2>Couldn't load the site</h2><p class="muted">${esc(friendlyError(e))}</p></div>`;
  throw e;
}

const SECTIONS = [
  { key: 'projects', type: 'project', label: 'Projects', one: 'project', many: 'projects', icon: 'projects', blurb: 'Things I have built and am building.' },
  // Course entries are stored with type "note", so anything written as a note before shows up here.
  { key: 'course', type: 'note', label: 'Course', one: 'course note', many: 'course notes', icon: 'course', blurb: 'Notes, info and everything else from my course.' },
  // Activities: photo posts (was called "Dump"). Stored with type "photo".
  { key: 'activities', type: 'photo', label: 'Activities', one: 'activity', many: 'activities', icon: 'photos', blurb: 'What I get up to: builds, trips, moments and random stuff.' },
  // Lifestyle posts (stored with type "blog", so older blog posts appear here too).
  { key: 'lifestyle', type: 'blog', label: 'Lifestyle', one: 'lifestyle post', many: 'lifestyle posts', icon: 'lifestyle', blurb: 'Life outside the workshop: habits, places, food and everything in between.' },
];
// Old page names: Notes became Course, Photos/Dump became Activities, Blog became Lifestyle.
const OLD_SECTIONS = { notes: 'course', photos: 'activities', dump: 'activities', blog: 'lifestyle' };
const byKey = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));
const byType = Object.fromEntries(SECTIONS.map((s) => [s.type, s]));
const HOME_LIMIT = { project: 3, note: 4, photo: 6, blog: 3 };

const state = {
  user: null, owner: false, profile: { ...DEFAULT_PROFILE }, nav: '',
  unread: 0, unreadLegacy: 0, unreadThreads: 0, guestUnread: false,
};
let viewCleanups = [];
let routeToken = 0;

// ── Small render helpers ────────────────────────────────────
const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('') || '•';

function hue(s = '') {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function excerpt(text, n = 160) {
  const t = plain(text).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n).replace(/\s\S*$/, '') + '…' : t;
}

const itemHref = (i) => `#/p/${encodeURIComponent(i.id)}`;

function avatarHTML(p, size) {
  return hasImg(p.avatarUrl)
    ? `<img class="avatar ${size}" ${imgSrc(p.avatarUrl)} alt="">`
    : `<span class="avatar ${size} initials" aria-hidden="true">${esc(initials(p.name))}</span>`;
}

const draftBadge = (i) => (i.published ? '' : '<span class="pill draft">Draft</span>');

const tagsHTML = (tags) =>
  tags && tags.length ? `<div class="tags">${tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : '';

// Cards and galleries show the tiny preview first, then swap in a sharp
// version (the medium size, or the full photo for older uploads) once the
// picture is on screen. See upgradeImage() further down.
function hiresAttr(i) {
  const hi = i.mediumUrl || i.imageUrl;
  if (!i.thumbUrl || !hasImg(hi) || hi === i.thumbUrl) return '';
  return ` data-hires="${esc(hi)}"`;
}

function coverHTML(i) {
  const thumb = i.thumbUrl || i.mediumUrl || i.imageUrl;
  if (hasImg(thumb)) return `<div class="cover"><img ${imgSrc(thumb)}${hiresAttr(i)} alt="" loading="lazy"></div>`;
  const letter = (i.title || '?').trim().charAt(0).toUpperCase();
  return `<div class="cover placeholder" style="--h:${hue(i.id)}"><span>${esc(letter)}</span></div>`;
}

function render(ctx, html) {
  if (ctx.stale()) return false;
  ctx.view.innerHTML = html;
  $$('.prose a[href^="http"]', ctx.view).forEach((a) => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  revealOnScroll(ctx.view);
  return true;
}

// ── Scroll-in animation ─────────────────────────────────────
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealer = !reduceMotion && 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      revealer.unobserve(el);
      el.classList.add('in');
      // Hand the element back to its normal hover effects once it has landed.
      setTimeout(() => el.classList.remove('reveal', 'in'), 1100 + (parseInt(el.style.getPropertyValue('--rd'), 10) || 0));
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' })
  : null;

// Runs fn now, or once the logo intro has finished playing.
function afterIntro(fn) {
  if (document.documentElement.classList.contains('intro-playing')) {
    document.addEventListener('introdone', fn, { once: true });
  } else {
    fn();
  }
}

function revealOnScroll(root) {
  if (!revealer) return;
  if (document.documentElement.classList.contains('intro-playing')) {
    afterIntro(() => { if (root.isConnected) revealOnScroll(root); });
    return;
  }
  $$('.block, #list .card, #list .note, #list .photo, .page-head, .article, .comments, .contact, .msg', root)
    .forEach((el, i) => {
      el.classList.add('reveal');
      el.style.setProperty('--rd', `${(i % 6) * 70}ms`);
      revealer.observe(el);
    });
}

// ── Cards ───────────────────────────────────────────────────
const projectCard = (i) => `
  <a class="card glass" href="${itemHref(i)}">
    ${coverHTML(i)}
    <div class="card-body">
      <h3>${esc(i.title)} ${draftBadge(i)}</h3>
      ${projectCardExtras(i)}
      <p>${esc(i.summary || excerpt(i.body, 120))}</p>
      ${tagsHTML(i.tags)}
    </div>
  </a>`;

const blogCard = (i) => `
  <a class="card glass" href="${itemHref(i)}">
    ${hasImg(i.imageUrl) ? coverHTML(i) : ''}
    <div class="card-body">
      <time class="meta">${fmtDate(i.createdAt)}</time>
      <h3>${esc(i.title)} ${draftBadge(i)}</h3>
      <p>${esc(i.summary || excerpt(i.body, 160))}</p>
      ${tagsHTML(i.tags)}
    </div>
  </a>`;

const noteRow = (i) => `
  <a class="note glass" href="${itemHref(i)}">
    <div>
      <h3>${esc(i.title)} ${draftBadge(i)}</h3>
      <p>${esc(excerpt(i.body, 140))}</p>
    </div>
    <time class="meta">${fmtDate(i.createdAt)}</time>
  </a>`;

const photoTile = (i) => `
  <a class="photo" href="${itemHref(i)}">
    <img ${imgSrc(i.thumbUrl || i.mediumUrl || i.imageUrl)}${hiresAttr(i)} alt="${esc(i.title || 'Photo')}" loading="lazy">
    ${(i.photos || []).length > 1 ? `<span class="count-badge" aria-label="${i.photos.length} photos">${icon('photos')} ${i.photos.length}</span>` : ''}
    ${i.title ? `<span class="caption">${esc(i.title)}</span>` : ''}
    ${i.published ? '' : '<span class="pill draft corner">Draft</span>'}
  </a>`;

function sectionBody(s, items) {
  if (s.type === 'project') return `<div class="grid ${items.length >= 3 ? 'bento' : ''}">${items.map(projectCard).join('')}</div>`;
  if (s.type === 'blog') return `<div class="grid">${items.map(blogCard).join('')}</div>`;
  if (s.type === 'note') return `<div class="notes">${items.map(noteRow).join('')}</div>`;
  return `<div class="gallery">${items.map(photoTile).join('')}</div>`;
}

function newButton(s) {
  return s.type === 'photo'
    ? `<button class="btn primary" data-act="upload-photos">${icon('plus')} Upload photos</button>`
    : `<button class="btn primary" data-act="new-type" data-type="${s.type}">${icon('plus')} New ${s.one}</button>`;
}

const emptyHTML = (s) => `
  <div class="empty glass">
    ${icon(s.icon, 'xl')}
    <p>${state.owner ? `You haven't added any ${s.many} yet.` : 'Nothing here yet. Check back soon.'}</p>
    ${state.owner ? newButton(s) : ''}
  </div>`;

// ── Chrome (header, tab bar, footer, banner) ────────────────
function renderChrome() {
  const p = state.profile;
  document.title = p.name || 'My website';
  $('#brand').innerHTML = `${avatarHTML(p, 'sm')}<span>${esc(p.name)}</span>`;

  const links = [
    { key: '', label: 'About me', short: 'About', icon: 'user' },
    ...SECTIONS.map((s) => ({ key: s.key, label: s.label, icon: s.icon })),
    { key: 'products', label: 'Products', icon: 'products' },
    { key: 'print', label: '3D Print', icon: 'print' },
    { key: 'calendar', label: 'Calendar', icon: 'calendar' },
    { key: 'contact', label: 'Contact', icon: 'mail' },
  ];
  const dot = (l) => (l.key === 'contact' && state.guestUnread ? '<span class="dot-new" aria-label="New reply"></span>' : '');
  $('#nav-links').innerHTML = links.map((l) => `<a href="#/${l.key}" data-nav="${l.key}">${esc(l.label)}${dot(l)}</a>`).join('');
  $('#tabbar').innerHTML = links.map((l) => `<a href="#/${l.key}" data-nav="${l.key}">${icon(l.icon)}<span>${esc(l.short || l.label)}</span>${dot(l)}</a>`).join('');

  $('#nav-actions').innerHTML = state.owner ? `
    <button class="icon-btn" data-act="new" title="Add something" aria-label="Add something">${icon('plus')}</button>
    <a class="icon-btn" href="#/inbox" title="Inbox" aria-label="Inbox${state.unread ? `, ${state.unread} unread` : ''}">
      ${icon('inbox')}${state.unread ? `<span class="badge">${state.unread}</span>` : ''}</a>
    <a class="icon-btn" href="#/traffic" title="Traffic" aria-label="Traffic: who visits your website">${icon('chart')}</a>
    <button class="icon-btn" data-act="signout" title="Sign out" aria-label="Sign out">${icon('out')}</button>` : '';

  $('#footer').innerHTML = `
    <div class="foot-mark" aria-hidden="true" style="--chars:${Math.max(4, String(p.name || "").length)}">${esc(p.name)}</div>
    ${socialHTML(p)}
    <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
    ${state.user
      ? `<button class="link-btn" data-act="signout">Sign out</button>`
      : `<button class="link-btn" data-act="signin">${icon('lock')} Owner sign in</button>`}`;
  setNav(state.nav);
}

function setNav(key) {
  state.nav = key;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  // Each menu page tints the paper's edge glow differently (see .bg[data-scene] in the CSS).
  const bg = document.querySelector('.bg');
  if (bg) bg.dataset.scene = !key ? 'about' : key === 'inbox' || key === 'traffic' ? 'contact' : (key === 'p' ? bg.dataset.scene : key);
  placeIndicators();
}

// The glass "bubble" behind the active menu item glides to the page you open.
function placeIndicator(container, cls) {
  if (!container) return;
  let ind = container.querySelector(`.${cls}`);
  if (!ind) {
    ind = document.createElement('span');
    ind.className = cls;
    ind.setAttribute('aria-hidden', 'true');
    container.prepend(ind);
  }
  const a = container.querySelector('a.active');
  if (!a || !a.offsetWidth) { ind.style.opacity = '0'; return; }
  const first = !ind.dataset.ready;
  if (first) ind.style.transition = 'none';
  ind.style.width = `${a.offsetWidth}px`;
  ind.style.height = `${a.offsetHeight}px`;
  ind.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
  ind.style.opacity = '1';
  if (first) {
    void ind.offsetWidth; // apply the position before turning the glide on
    ind.style.transition = '';
    ind.dataset.ready = '1';
  }
}
function placeIndicators() {
  placeIndicator($('#nav-links'), 'nav-ind');
  placeIndicator($('#tabbar'), 'tab-ind');
}
window.addEventListener('resize', debounce(placeIndicators, 100));
if (document.fonts) document.fonts.ready.then(placeIndicators);

function renderBanner() {
  let html = '';
  if (api.mode === 'demo') {
    html = `<div class="banner glass"><strong>Demo mode.</strong> Everything is saved only in this browser.
      ${state.user ? '' : 'Use <em>Owner sign in</em> at the bottom of the page to try editing.'}
      Connect Firebase (see the README) to go live.</div>`;
  } else if (state.user && !state.owner) {
    html = `<div class="banner glass warn">Signed in as <strong>${esc(state.user.email || state.user.name)}</strong>, which isn't the owner account.
      If this is you, put your user ID <code>${esc(state.user.uid)}</code>
      <button class="btn sm" data-act="copy" data-text="${esc(state.user.uid)}">Copy</button>
      into <code>firestore.rules</code>, then publish the rules.</div>`;
  }
  $('#banner').innerHTML = html;
}

async function refreshUnread() {
  state.unreadLegacy = 0;
  if (state.owner) {
    try {
      state.unreadLegacy = (await api.listMessages()).filter((m) => !m.read).length;
    } catch (e) {
      console.warn(e);
    }
  }
  state.unread = state.unreadLegacy + (state.unreadThreads || 0);
}

// ── Router ──────────────────────────────────────────────────
async function route({ keepScroll = false } = {}) {
  const token = ++routeToken;
  const [seg = '', arg = '', arg2 = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const view = $('#view');
  // Stop live listeners from the previous page (open chats etc.)
  viewCleanups.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  viewCleanups = [];
  const ctx = {
    view,
    stale: () => token !== routeToken,
    cleanup: (fn) => { if (token !== routeToken) fn(); else viewCleanups.push(fn); },
  };

  setNav(seg === 'p' ? state.nav : seg === 'order' || seg === 'request' ? 'inbox' : seg);
  if (!keepScroll) {
    window.scrollTo(0, 0);
    view.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  }
  if (seg in OLD_SECTIONS) {
    location.replace(`#/${OLD_SECTIONS[seg]}`);
    return;
  }
  if (!keepScroll) trackPage(seg, arg, state.owner);
  try {
    if (!seg) await viewHome(ctx);
    else if (byKey[seg]) await viewSection(ctx, byKey[seg]);
    else if (seg === 'p' && arg) await viewItem(ctx, decodeURIComponent(arg));
    else if (seg === 'products') await viewProducts(ctx, arg);
    else if (seg === 'print') await viewPrint(ctx);
    else if (seg === 'order') await viewOrder(ctx, arg, arg2);
    else if (seg === 'request') await viewRequest(ctx, arg, arg2);
    else if (seg === 'traffic') viewTraffic(ctx);
    else if (seg === 'calendar') await viewCalendar(ctx);
    else if (seg === 'contact') await viewContact(ctx, arg);
    else if (seg === 'inbox') await viewInbox(ctx, decodeURIComponent(arg));
    else viewNotFound(ctx);
  } catch (e) {
    console.error(e);
    render(ctx, `<div class="empty glass">${icon('x', 'xl')}<h2>Something went wrong</h2><p class="muted">${esc(friendlyError(e))}</p></div>`);
  }
}

// ── Views ───────────────────────────────────────────────────
async function viewHome(ctx) {
  const items = byDate((await api.listItems(null, { includeDrafts: state.owner })).filter((i) => byType[i.type]));
  const p = state.profile;
  const motto = String(p.motto ?? '').trim();
  const nameTag = motto ? 'h2' : 'h1';
  const hero = `
    <section class="hero glass">
      ${motto ? `
        <h1 class="motto" aria-label="${esc(motto)}">${splitMotto(motto)
          .map((line, i) => `<span class="ml" aria-hidden="true"><span style="--d:${i}">${esc(line)}</span></span>`).join('')}</h1>
        <div class="burn" aria-hidden="true"></div>` : '<div style="height:18px"></div>'}
      <div class="hero-body hero-fade">
        ${avatarHTML(p, 'lg')}
        <div class="hero-text">
          <${nameTag} class="hero-name">${esc(p.name)}</${nameTag}>
          ${p.tagline ? `<p class="tagline">${esc(p.tagline)}</p>` : ''}
          ${p.bio ? `<div class="prose">${md(p.bio)}</div>` : ''}
          <div class="row">
            <a class="btn primary" href="#/contact">${icon('mail')} Message me</a>
            <a class="btn" href="#/projects">See my projects</a>
            ${state.owner ? `<button class="btn" data-act="profile">${icon('edit')} Edit profile</button>` : ''}
          </div>
          ${socialHTML(p) || (state.owner ? `<button class="link-btn" data-act="profile" data-focus="instagram" style="margin-top:14px">${icon('instagram')} Add your Instagram and TikTok</button>` : '')}
        </div>
      </div>
    </section>`;

  const EYEBROW = { project: 'Things I build', note: "What I'm learning", photo: 'Out and about', blog: 'Life outside the workshop' };
  let n = 0;
  const blocks = SECTIONS.map((s) => {
    const list = items.filter((i) => i.type === s.type);
    if (!list.length && !state.owner) return '';
    n++;
    return `
      <section class="block">
        <div class="block-head">
          <div>
            <span class="eyebrow">${String(n).padStart(2, '0')} / ${esc(EYEBROW[s.type] || s.label)}</span>
            <h2>${icon(s.icon)} ${s.label}</h2>
          </div>
          ${list.length ? `<a class="more" href="#/${s.key}">See all →</a>` : ''}
        </div>
        ${list.length ? sectionBody(s, list.slice(0, HOME_LIMIT[s.type])) : emptyHTML(s)}
      </section>`;
  }).join('');

  render(ctx, hero + blocks);
}

// Splits the motto into two lines of similar length for the poster headline.
function splitMotto(text) {
  const words = text.split(/\s+/);
  if (words.length < 2) return [text];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}


// Newest first. A project can carry its own `date` (YYYY-MM-DD, e.g. when it
// was finished), which is used instead of the day it was added to the site.
const itemTime = (i) => (i.date && !Number.isNaN(Date.parse(i.date)) ? Date.parse(i.date) : i.createdAt || 0);
const byDate = (list) => [...list].sort((a, b) => itemTime(b) - itemTime(a));

// When the owner opens the site signed in, ready-made projects from the repo
// (content/projects) are added automatically, so nothing has to be tapped.
let autoImporting = false;
async function autoImport() {
  if (autoImporting || !state.owner) return;
  autoImporting = true;
  try {
    const mine = await api.listItems('project', { includeDrafts: true });
    const pending = await pendingImports(mine);
    for (const p of pending) {
      if (!state.owner) break;
      const t = toast(`Adding "${p.title}" to your projects…`, 'info', 0);
      try {
        await importProject(api, p.id, (n, total) => t.update(`Adding "${p.title}": photo ${n} of ${total}…`));
        t.close();
        toast(`"${p.title}" is now on your Projects page`);
      } catch (err) {
        t.close();
        console.error(err);
        toast(`Couldn't add "${p.title}": ${friendlyError(err)}`, 'error');
      }
    }
    // Refresh only pages that list projects, so nothing else (an open editor,
    // the calendar month you're on) gets reset.
    const seg = location.hash.replace(/^#\/?/, '').split('/')[0];
    if (pending.length && (seg === '' || seg === 'projects')) route({ keepScroll: true });
  } finally {
    autoImporting = false;
  }
}

async function viewSection(ctx, s) {
  const items = byDate(await api.listItems(s.type, { includeDrafts: state.owner }));
  const showSearch = s.type !== 'photo' && items.length > 3;
  const ok = render(ctx, `
    <header class="page-head glass">
      <div>
        <h1>${icon(s.icon)} ${s.label}</h1>
        <p class="muted">${s.blurb}</p>
      </div>
      <div class="row">
        ${showSearch ? `<input class="search" type="search" placeholder="Search ${s.label.toLowerCase()}…" aria-label="Search ${s.label.toLowerCase()}">` : ''}
        ${state.owner ? newButton(s) : ''}
      </div>
    </header>
    ${s.type === 'photo' ? '<section class="block strava" aria-label="Latest from Strava"></section>' : ''}
    <div id="list">${items.length ? sectionBody(s, items) : emptyHTML(s)}</div>`);
  if (ok && s.type === 'photo') mountStrava($('.strava', ctx.view), { owner: state.owner, getToken: api.getIdToken });
  if (ok && state.owner && s.type === 'project') {
    const pending = await pendingImports(items);
    if (pending.length && !ctx.stale()) $('#list', ctx.view).insertAdjacentHTML('beforebegin', importCardsHTML(pending));
  }
  if (!ok || !showSearch) return;

  $('.search', ctx.view).addEventListener('input', debounce((e) => {
    const q = e.target.value.trim().toLowerCase();
    const found = items.filter((i) =>
      [i.title, i.summary, i.body, (i.tags || []).join(' ')].join(' ').toLowerCase().includes(q));
    $('#list').innerHTML = found.length
      ? sectionBody(s, found)
      : `<div class="empty glass"><p>Nothing matches “${esc(q)}”.</p></div>`;
  }));
}

// The photos of a dump on its own page: one big photo, or a grid for several.
function dumpPhotosHTML(item) {
  const photos = photoList(item);
  if (!photos.length) return '';
  const alt = esc(item.title || 'Photo');
  if (photos.length === 1) {
    return `<figure class="photo-full"><img ${imgSrc(photos[0].url)} alt="${alt}"></figure>`;
  }
  return `<div class="dump-photos">${photos.map((ph, i) => `
    <button type="button" class="dump-ph" data-act="view-photo" data-full="${esc(ph.url)}" aria-label="View photo ${i + 1} of ${photos.length}">
      <img ${imgSrc(ph.mediumUrl || ph.url)} alt="${alt} (${i + 1} of ${photos.length})" loading="lazy">
    </button>`).join('')}</div>`;
}

async function viewItem(ctx, id) {
  const item = await api.getItem(id);
  // Hide drafts, and old blog posts/photos (those sections were removed), from visitors.
  if (!item || ((!item.published || !byType[item.type]) && !state.owner)) return viewNotFound(ctx);
  const s = byType[item.type] || SECTIONS[0];
  if (!ctx.stale()) setNav(s.key);
  const comments = await api.listComments(id).catch(() => []);
  const link = safeUrl(item.link);
  const img = hasImg(item.imageUrl) ? imgSrc(item.imageUrl) : '';
  const isPhoto = item.type === 'photo';
  const pjd = item.type === 'project' ? projectDetailsHTML(item, state.owner) : null;

  render(ctx, `
    <article class="article glass ${isPhoto ? 'is-photo' : ''}">
      <div class="article-top">
        <a class="back" href="#/${s.key}">${icon('back')} ${s.label}</a>
        ${state.owner ? `<div class="row">
          <button class="btn sm" data-act="edit" data-id="${esc(item.id)}">${icon('edit')} Edit</button>
          <button class="btn sm danger" data-act="delete" data-id="${esc(item.id)}">${icon('trash')} Delete</button>
        </div>` : ''}
      </div>
      ${isPhoto ? dumpPhotosHTML(item) : (img ? `<div class="article-cover"><img ${img} alt=""></div>` : '')}
      <div class="meta"><time>${fmtDate(itemTime(item))}</time> ${draftBadge(item)}</div>
      ${item.title ? `<h1>${esc(item.title)}</h1>` : ''}
      ${item.summary ? `<p class="lead">${esc(item.summary)}</p>` : ''}
      ${tagsHTML(item.tags)}
      ${link ? `<p><a class="btn primary" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('link')} Open project</a></p>` : ''}
      ${pjd ? pjd.top : ''}
      ${item.body ? `<div class="prose">${md(item.body)}</div>` : ''}
      ${pjd ? pjd.bottom : ''}
    </article>
    <section class="comments glass" id="comments">${commentsHTML(item.id, comments)}</section>`);
}

function commentsHTML(itemId, list) {
  const items = list.length ? list.map((c) => `
    <li class="comment ${c.owner ? 'by-owner' : ''}">
      <div class="c-head">
        <span class="avatar xs initials hued" style="--h:${hue(c.name)}" aria-hidden="true">${esc(initials(c.name))}</span>
        <strong>${esc(c.name)}</strong>
        ${c.owner ? '<span class="pill">Author</span>' : ''}
        <time class="meta">${fmtDate(c.createdAt, true)}</time>
        ${state.owner ? `<button class="icon-btn sm" data-act="del-comment" data-item="${esc(itemId)}" data-id="${esc(c.id)}" title="Delete comment" aria-label="Delete comment">${icon('trash')}</button>` : ''}
      </div>
      <p class="c-text">${esc(c.text)}</p>
    </li>`).join('') : '<li class="muted no-comments">No comments yet. Be the first!</li>';

  return `
    <h2>${icon('chat')} Comments <span class="count">${list.length}</span></h2>
    <ul class="comment-list">${items}</ul>
    <form class="comment-form stack" data-item="${esc(itemId)}">
      ${state.owner ? '' : `<input name="name" placeholder="Your name" maxlength="60" required autocomplete="name" value="${esc(store.get('commenter-name') || '')}" aria-label="Your name">`}
      <textarea name="text" placeholder="${state.owner ? 'Reply as the author…' : 'Write a comment…'}" maxlength="2000" rows="3" required aria-label="Comment"></textarea>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="row between">
        <span class="muted small">Comments are public.</span>
        <button class="btn primary" type="submit">Post comment</button>
      </div>
    </form>`;
}

async function reloadComments(itemId) {
  const box = $('#comments');
  if (box) box.innerHTML = commentsHTML(itemId, await api.listComments(itemId));
}

// ── Contact: two-way chat (visitor side) ────────────────────
const CHAT_KEY = 'chat-thread';
const newThreadId = () => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(28));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
};
const validThreadId = (id) => /^[A-Za-z0-9]{20,40}$/.test(id || '');

// Remembers the visitor's chat in several places, so a refresh (or a browser
// that blocks one kind of storage) never loses it: localStorage, this tab's
// sessionStorage, a cookie, and window.name (which survives reloads of the
// same tab even when all storage is blocked).
const WIN_PREFIX = 'hs-chat:';
const chatStore = {
  get() {
    const fromCookie = (document.cookie.match(new RegExp(`(?:^|; )${CHAT_KEY}=([A-Za-z0-9]+)`)) || [])[1];
    const fromWindow = String(window.name || '').startsWith(WIN_PREFIX) ? window.name.slice(WIN_PREFIX.length) : '';
    let fromSession = '';
    try { fromSession = sessionStorage.getItem(CHAT_KEY) || ''; } catch { /* blocked */ }
    const id = [store.get(CHAT_KEY), fromSession, fromCookie, fromWindow].find(validThreadId) || '';
    if (id) chatStore.set(id); // copy it back into any place that lost it
    return id;
  },
  set(id) {
    if (!validThreadId(id)) return;
    store.set(CHAT_KEY, id);
    try { sessionStorage.setItem(CHAT_KEY, id); } catch { /* blocked */ }
    try {
      document.cookie = `${CHAT_KEY}=${id}; Max-Age=31536000; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    } catch { /* blocked */ }
    try { window.name = WIN_PREFIX + id; } catch { /* ignore */ }
  },
  clear() {
    store.set(CHAT_KEY, '');
    try { sessionStorage.removeItem(CHAT_KEY); } catch { /* blocked */ }
    try { document.cookie = `${CHAT_KEY}=; Max-Age=0; Path=/; SameSite=Lax`; } catch { /* blocked */ }
    if (String(window.name || '').startsWith(WIN_PREFIX)) window.name = '';
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let resumedOnce = false;
const shopApi = {
  refresh: async () => setShop(await api.getShop()),
  // A QR changed in Shop settings wins over the picture that comes with the site.
  getQr: async () => (await api.getPayQr()) || new URL('../img/payment-qr.jpg', import.meta.url).href,
  saveQr: (qr) => api.savePayQr(qr),
  save: async (data) => { await api.saveShop(data); setShop(await api.getShop()); },
  send: (o) => placeOrder(o),
};
const checkout = (o) => { resumedOnce = true; return openCheckout({ ...o, ownerName: state.profile.name, api: shopApi }); };

// Products: the keychain designer (keychain.js) and its orders (keychain-order.js).
async function viewProducts(ctx, arg) {
  // Which colours are unlocked. The page still opens if this is slow or fails.
  setShop(await Promise.race([api.getShop().catch(() => null), sleep(3000).then(() => null)]));
  if (!render(ctx, '<div class="products"></div>')) return;
  ctx.cleanup(mountProducts($('.products', ctx.view), {
    arg,
    owner: state.owner,
    onOrder: (design, view, done) => checkout({ design, view, done }),
    onShop: (done) => openShopSettings({ api: shopApi, done }),
    pending: () => { const p = pendingOrder(); return p && p.step === 'pay' ? { no: orderNo(p.id) } : null; },
    onResume: (done) => checkout({ resume: true, done }),
    onCancelPending: cancelPending,
  }));
  // Back from the banking app and the phone reloaded the page: carry on where they were.
  const p = pendingOrder();
  if (!state.owner && !resumedOnce && p && p.step === 'pay') { resumedOnce = true; checkout({ resume: true, done: () => route({ keepScroll: true }) }); }
}

// 3D Print: customers tick how they want their part printed and ask for a price (print-service.js).
async function viewPrint(ctx) {
  setShop(await Promise.race([api.getShop().catch(() => null), sleep(3000).then(() => null)])); // which colours are open
  if (!render(ctx, '<div class="print-page"></div>')) return;
  mountPrint($('.print-page', ctx.view), { owner: state.owner, ownerName: state.profile.name, send: (o) => placeOrder(o) });
}

async function viewContact(ctx, linkId) {
  // Opened from a "continue on another device" link: remember that chat.
  if (validThreadId(linkId)) {
    chatStore.set(linkId);
    startGuestWatch();
    location.replace('#/contact');
    return;
  }
  const p = state.profile;
  if (state.owner) {
    return render(ctx, `
      <section class="contact glass">
        <div class="contact-head">
          <span class="icon-bubble">${icon('chat')}</span>
          <h1>Your chats live in the Inbox</h1>
          <p class="muted">You're signed in as the owner. Visitors start chats with you on this page.
          To see exactly what they see, open your site in a private tab.</p>
        </div>
        <div class="row" style="justify-content:center"><a class="btn primary" href="#/inbox">${icon('inbox')} Open Inbox</a></div>
      </section>`);
  }

  const id = chatStore.get();
  let thread = null;
  let loadError = null;
  if (id) {
    // Right after a refresh the connection may still be starting, so retry a few times.
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        thread = await api.getThread(id);
        loadError = null;
        break;
      } catch (e) {
        loadError = e;
        console.warn('Could not load chat, retrying', e);
        await sleep(700 * (attempt + 1));
        if (ctx.stale()) return;
      }
    }
  }
  if (ctx.stale()) return;

  if (id && loadError) {
    // Keep the saved chat; just offer to try again.
    return render(ctx, `
      <section class="contact glass">
        <div class="contact-head">
          <span class="icon-bubble">${icon('chat')}</span>
          <h1>Reconnecting to your chat…</h1>
          <p class="muted">Your conversation with ${esc(p.name)} is saved, but it couldn't be loaded just now.
          Check your connection and try again.</p>
        </div>
        <div class="row" style="justify-content:center"><button class="btn primary" data-act="retry">Try again</button></div>
      </section>`);
  }

  const closed = id && !thread; // the chat was deleted by the owner
  if (closed) chatStore.clear();

  if (!thread) {
    return render(ctx, `
      <section class="contact glass">
        <div class="contact-head">
          <span class="icon-bubble">${icon('lock')}</span>
          <h1>Chat with ${esc(p.name)}</h1>
          <p class="muted">A private conversation: only you and ${esc(p.name)} can see it.
          Come back to this page any time to read replies and keep chatting.</p>
          ${closed ? `<p class="muted small">Your previous chat was closed by ${esc(p.name)}.</p>` : ''}
        </div>
        <form class="chat-start stack">
          <label>Your name<input name="name" required maxlength="80" autocomplete="name" value="${esc(store.get('commenter-name') || '')}"></label>
          <label>Email <span class="muted">(optional, only ${esc(p.name)} sees it)</span><input name="email" type="email" maxlength="120" autocomplete="email"></label>
          <label>Message<textarea name="text" required maxlength="4000" rows="4" placeholder="Say hello 👋"></textarea></label>
          <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button class="btn primary big" type="submit">${icon('chat')} Start chat</button>
        </form>
        ${socialHTML(p, 'center')}
      </section>`);
  }

  const ok = render(ctx, `
    <section class="chat glass">
      <header class="chat-head">
        ${avatarHTML(p, 'sm')}
        <div class="chat-who">
          <strong>${esc(p.name)}</strong>
          <span class="muted small">Private chat · you're ${esc(thread.name)}</span>
        </div>
        <button class="btn sm" data-act="chat-link" title="Open this chat on another device">${icon('link')} Other device</button>
      </header>
      <div class="chat-mount"></div>
      <p class="chat-foot muted small">Only you and ${esc(p.name)} can see this chat.
        <button class="link-btn small" data-act="chat-new">Start a new chat</button></p>
    </section>`);
  if (!ok) return;
  ctx.cleanup(mountChat($('.chat-mount', ctx.view), {
    api, threadId: thread.id, me: 'guest', emptyText: `Say hello to ${p.name} 👋`,
  }));
}

// Sends an order into the visitor's private chat, starting one if they don't have it yet.
async function placeOrder({ id: orderId, name, text, image, receiptText, receipt }) {
  let id = chatStore.get();
  if (!id || !(await api.getThread(id))) {
    id = newThreadId();
    await api.createThread(id, { name, email: '' });
    chatStore.set(id);
    store.set('commenter-name', name);
    startGuestWatch();
  }
  try {
    await api.sendOrder(id, { orderId, text: text.slice(0, 4000), image, ...(receipt ? { receiptId: receiptId(orderId), receiptText, receipt } : {}) });
  } catch (e) {
    // The connection may have dropped after it was saved. Then it did arrive.
    if (!(await api.getOrder(id, orderId).catch(() => null))) throw e;
  }
}

async function startChat(form) {
  const fd = new FormData(form);
  if (fd.get('website')) return; // bots fill in the hidden field
  const name = String(fd.get('name') || '').trim();
  const email = String(fd.get('email') || '').trim();
  const text = String(fd.get('text') || '').trim();
  if (!name || !text) return toast('Please add your name and a message.', 'error');
  if (email && !form.email.checkValidity()) return toast('That email address doesn’t look right.', 'error');

  await withBusy(form.querySelector('[type=submit]'), 'Starting…', async () => {
    const id = newThreadId();
    await api.createThread(id, { name: name.slice(0, 80), email: email.slice(0, 120) });
    await api.sendChat(id, { from: 'guest', text: text.slice(0, 4000), image: '', sticker: '' });
    chatStore.set(id);
    store.set('commenter-name', name);
  });
  startGuestWatch();
  route({ keepScroll: true });
}

// ── Inbox (owner side) ──────────────────────────────────────
function viewTraffic(ctx) {
  if (!state.owner) {
    return render(ctx, `<div class="empty glass">${icon('lock', 'xl')}<h2>This page is private</h2>
      <p class="muted">Only the owner can see the traffic.</p></div>`);
  }
  if (!render(ctx, '<div class="tr"></div>')) return;
  mountTraffic($('.tr', ctx.view), {
    getToken: api.getIdToken,
    stale: ctx.stale,
    titles: async () => Object.fromEntries((await api.listItems(null, { includeDrafts: true }))
      .map((i) => [i.id, i.title || plain(i.body || '').slice(0, 40) || `Untitled ${(byType[i.type] || {}).one || 'post'}`])),
  });
}

async function viewInbox(ctx, threadId) {
  if (!state.owner) {
    return render(ctx, `<div class="empty glass">${icon('lock', 'xl')}<h2>This page is private</h2>
      <p class="muted">Only the owner can see the inbox.</p></div>`);
  }
  if (threadId) return viewInboxChat(ctx, threadId);

  const legacy = await api.listMessages().catch(() => []);
  if (ctx.stale()) return;
  const ok = render(ctx, `
    <header class="page-head glass">
      <div><h1>${icon('inbox')} Inbox</h1>
      <p class="muted">Chats with visitors. Open one to reply.</p></div>
      <div class="row"><a class="btn" href="#/traffic">${icon('chart')} Traffic</a><button class="btn" data-act="push">${icon('bell')} Notifications</button></div>
    </header>
    <section class="block kc-orders"></section>
    <div class="threads"><div class="loading"><div class="spinner"></div></div></div>
    ${legacy.length ? `
      <section class="block">
        <div class="block-head"><h2>${icon('mail')} Older messages</h2></div>
        <p class="muted small" style="margin:0 4px">Sent before chat existed. Reply by email, or ask them to start a chat on your Contact page.</p>
        <div class="messages">${legacy.map(legacyMsgHTML).join('')}</div>
      </section>` : ''}`);
  if (!ok) return;

  $$('.msg', ctx.view).forEach((d) => d.addEventListener('toggle', async () => {
    if (!d.open || !d.classList.contains('unread')) return;
    try {
      await api.setMessageRead(d.dataset.id, true);
      d.classList.remove('unread');
      $('[data-act=toggle-read]', d).textContent = 'Mark as unread';
      updateUnreadFromDom();
    } catch (e) { console.warn(e); }
  }));

  const showOrders = ordersBox(ctx);
  ctx.cleanup(api.watchThreads((list) => {
    const box = $('.threads', ctx.view);
    if (!box) return;
    showOrders(list);
    box.innerHTML = list.length ? list.map((t) => `
      <a class="thread glass ${t.unreadOwner ? 'unread' : ''}" href="#/inbox/${esc(t.id)}">
        <span class="avatar sm initials hued" style="--h:${hue(t.name)}" aria-hidden="true">${esc(initials(t.name))}</span>
        <span class="thread-main">
          <strong>${esc(t.name)}</strong>
          <span class="muted">${t.lastFrom === 'owner' ? 'You: ' : ''}${esc(t.lastText || 'New chat')}</span>
        </span>
        <span class="thread-side"><time class="meta">${fmtDate(t.lastAt, true)}</time>${t.unreadOwner ? '<span class="dot-new" aria-label="Unread"></span>' : ''}</span>
      </a>`).join('')
      : `<div class="empty glass">${icon('chat', 'xl')}<p>No chats yet. When someone messages you from the Contact page, it shows up here.</p></div>`;
  }));
}

function legacyMsgHTML(m) {
  return `
    <details class="msg glass ${m.read ? '' : 'unread'}" data-id="${esc(m.id)}">
      <summary>
        <span class="dot" aria-hidden="true"></span>
        <strong>${esc(m.name)}</strong>
        <span class="preview muted">${esc(m.text.slice(0, 90))}</span>
        <time class="meta">${fmtDate(m.createdAt, true)}</time>
      </summary>
      <div class="msg-body">
        <p class="muted small">${m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : 'No email given'}</p>
        <p class="msg-text">${esc(m.text)}</p>
        <div class="row">
          ${m.email ? `<a class="btn sm primary" href="mailto:${esc(m.email)}?subject=${encodeURIComponent('Re: your message')}">${icon('mail')} Reply by email</a>` : ''}
          <button class="btn sm" data-act="toggle-read" data-id="${esc(m.id)}">${m.read ? 'Mark as unread' : 'Mark as read'}</button>
          <button class="btn sm danger" data-act="del-msg" data-id="${esc(m.id)}">${icon('trash')} Delete</button>
        </div>
      </div>
    </details>`;
}

// Orders from the Products page, newest first, above the chats.
function ordersBox(ctx) {
  const cache = new Map(); // chat id → { lastAt, list }
  let turn = 0;
  return async (threads) => {
    const mine = ++turn;
    await Promise.all(threads.slice(0, 150).map(async (t) => {
      const c = cache.get(t.id);
      if (c && c.lastAt === t.lastAt) return;
      try { cache.set(t.id, { lastAt: t.lastAt, list: (await api.listOrders(t.id)).filter((m) => validOrderId(m.id) || validRequestId(m.id)).map((m) => (validOrderId(m.id) ? parseOrder(m) : { ...parseRequest(m), print: true })) }); }
      catch (e) { console.warn('Could not load orders', e); }
    }));
    const box = $('.kc-orders', ctx.view);
    if (mine !== turn || ctx.stale() || !box) return;
    const all = threads.flatMap((t) => ((cache.get(t.id) || {}).list || []).map((o) => ({ o, t })));
    const closed = ({ o, t }) => ['done', 'cancelled'].includes((t.orders || {})[o.id]);
    all.sort((a, b) => closed(a) - closed(b) || b.o.createdAt - a.o.createdAt);
    const list = (head, mark, rows, card) => (rows.length ? `
      <div class="block-head"><h2>${icon(mark)} ${head}</h2></div>
      <div class="kc-orderlist">${rows.map(({ o, t }) => card(o, t)).join('')}</div>` : '');
    box.innerHTML = list('3D print requests', 'print', all.filter(({ o }) => o.print), requestCardHTML)
      + list('Orders', 'products', all.filter(({ o }) => !o.print), orderCardHTML);
  };
}

async function viewOrder(ctx, threadId, msgId) {
  if (!state.owner) {
    return render(ctx, `<div class="empty glass">${icon('lock', 'xl')}<h2>This page is private</h2>
      <p class="muted">Only the owner can see orders.</p></div>`);
  }
  const ok = validThreadId(threadId) && validOrderId(msgId);
  const [thread, message] = ok ? await Promise.all([api.getThread(threadId), api.getOrder(threadId, msgId)]) : [];
  const [receipt, shop] = message ? await Promise.all([api.getOrder(threadId, receiptId(msgId)), api.getShop().catch(() => null)]) : [];
  setShop(shop);
  if (!thread || !message) return viewNotFound(ctx);
  if (!render(ctx, '<div class="order-page"></div>')) return;
  ctx.cleanup(mountOrderSheet($('.order-page', ctx.view), {
    message, receipt, thread, tell: (text) => api.sendChat(threadId, { from: 'owner', text }), setStatus: (s) => api.setOrderStatus(threadId, msgId, s),
  }));
}

async function viewRequest(ctx, threadId, msgId) {
  if (!state.owner) {
    return render(ctx, `<div class="empty glass">${icon('lock', 'xl')}<h2>This page is private</h2>
      <p class="muted">Only the owner can see requests.</p></div>`);
  }
  const ok = validThreadId(threadId) && validRequestId(msgId);
  const [thread, message] = ok ? await Promise.all([api.getThread(threadId), api.getOrder(threadId, msgId)]) : [];
  if (!thread || !message) return viewNotFound(ctx);
  if (!render(ctx, '<div class="request-page"></div>')) return;
  mountRequest($('.request-page', ctx.view), {
    message, thread, slicer: slicerSettings, tell: (text) => api.sendChat(threadId, { from: 'owner', text }), setStatus: (s) => api.setOrderStatus(threadId, msgId, s),
  });
}

async function viewInboxChat(ctx, threadId) {
  const t = validThreadId(threadId) ? await api.getThread(threadId) : null;
  if (!t) return viewNotFound(ctx);
  const ok = render(ctx, `
    <section class="chat glass">
      <header class="chat-head">
        <a class="icon-btn" href="#/inbox" title="Back to Inbox" aria-label="Back to Inbox">${icon('back')}</a>
        <span class="avatar sm initials hued" style="--h:${hue(t.name)}" aria-hidden="true">${esc(initials(t.name))}</span>
        <div class="chat-who">
          <strong>${esc(t.name)}</strong>
          <span class="muted small">${t.email ? `<a href="mailto:${esc(t.email)}">${esc(t.email)}</a>` : 'No email given'} · started ${fmtDate(t.createdAt)}</span>
        </div>
        <button class="icon-btn" data-act="del-thread" data-id="${esc(t.id)}" title="Delete chat" aria-label="Delete chat">${icon('trash')}</button>
      </header>
      <div class="chat-mount"></div>
    </section>`);
  if (!ok) return;
  ctx.cleanup(mountChat($('.chat-mount', ctx.view), { api, threadId: t.id, me: 'owner', emptyText: 'No messages yet.' }));
}

function updateUnreadFromDom() {
  state.unreadLegacy = $$('.msg.unread').length;
  updateUnreadTotal();
}

function updateUnreadTotal() {
  state.unread = (state.unreadLegacy || 0) + (state.unreadThreads || 0);
  renderChrome();
}

// Live badges: owner sees unread chats; a visitor sees a dot on Contact when you reply.
let ownerWatch = null;
let guestWatch = null;
function startOwnerWatch() {
  if (ownerWatch) return;
  ownerWatch = api.watchThreads((list) => {
    state.unreadThreads = list.filter((t) => t.unreadOwner).length;
    updateUnreadTotal();
  });
}
function startGuestWatch() {
  if (guestWatch) { guestWatch(); guestWatch = null; }
  const id = chatStore.get();
  if (state.owner || !validThreadId(id)) return;
  guestWatch = api.watchThread(id, (t) => {
    const unread = !!(t && t.unreadGuest);
    if (unread !== state.guestUnread) { state.guestUnread = unread; renderChrome(); }
  });
}
function stopWatches() {
  if (ownerWatch) { ownerWatch(); ownerWatch = null; }
  if (guestWatch) { guestWatch(); guestWatch = null; }
  state.unreadThreads = 0;
  state.guestUnread = false;
}

// ── Calendar ────────────────────────────────────────────────
// Fixed university dates come from calendar-data.js; the owner's own events
// are stored as items with type "event" (date in `start`, optional `end`).
let calEvents = [];
let calFocus = ''; // date to show after adding or editing an event
const toCalEvent = (i) => ({
  id: i.id, type: i.eventType || 'personal', title: i.title, start: i.start, end: i.end || '',
  time: i.time || '', note: i.body || '', private: !i.published,
});

async function viewCalendar(ctx) {
  const mine = await api.listItems('event', { includeDrafts: state.owner }).catch(() => []);
  if (ctx.stale()) return;
  calEvents = [...CAL_EVENTS, ...mine.filter((i) => /^\d{4}-\d\d-\d\d$/.test(i.start || '')).map(toCalEvent)];
  const ok = render(ctx, `
    <header class="page-head glass">
      <div>
        <h1>${icon('calendar')} Calendar</h1>
        <p class="muted">Session 2026/2027 · UTM Johor Bahru · tests, exams, holidays and breaks.</p>
      </div>
      <div class="row">
        <button class="btn" data-act="export-cal" title="Download for Apple or Google Calendar">${icon('calendar')} Add to my calendar</button>
        ${state.owner ? `<button class="btn" data-act="push">${icon('bell')} Reminders</button>
        <button class="btn primary" data-act="new-event">${icon('plus')} New event</button>` : ''}
      </div>
    </header>
    <div class="cal"></div>`);
  if (ok) mountCalendar($('.cal', ctx.view), { events: calEvents, owner: state.owner, focus: calFocus });
  calFocus = '';
}

function openEventEditor(item = null) {
  const it = { title: '', start: '', end: '', time: '', body: '', eventType: 'personal', published: true, ...(item || {}) };
  openModal({
    title: item ? 'Edit event' : 'New event',
    locked: true,
    body: `
      <form class="stack">
        <label>Title<input name="title" maxlength="120" required value="${esc(it.title)}" placeholder="e.g. Group meeting, flying session"></label>
        <div class="row two">
          <label>Date<input name="start" type="date" required value="${esc(it.start)}"></label>
          <label>Until <span class="muted">(optional)</span><input name="end" type="date" value="${esc(it.end)}"></label>
        </div>
        <div class="row two">
          <label>Time <span class="muted">(optional)</span><input name="time" maxlength="40" value="${esc(it.time)}" placeholder="e.g. 3.00 – 5.00 PM"></label>
          <label>Type<select name="eventType">
            ${['personal', 'test', 'holiday', 'break'].map((t) => `<option value="${t}" ${it.eventType === t ? 'selected' : ''}>${CAL_TYPES[t].label}</option>`).join('')}
          </select></label>
        </div>
        <label>Note <span class="muted">(optional)</span><textarea name="body" rows="3">${esc(it.body)}</textarea></label>
        <label class="switch">
          <input type="checkbox" name="published" ${it.published ? 'checked' : ''}>
          <span class="track"></span>
          <span>Visible to visitors <span class="muted">· turn off to keep it private</span></span>
        </label>
        <div class="row between">
          ${item ? `<button type="button" class="btn danger" data-x="delete">${icon('trash')} Delete</button>` : '<span></span>'}
          <div class="row"><button type="button" class="btn" data-x="cancel">Cancel</button>
          <button type="submit" class="btn primary">Save</button></div>
        </div>
      </form>`,
    onMount(el, close) {
      const form = $('form', el);
      $('[data-x=cancel]', el).addEventListener('click', close);
      const del = $('[data-x=delete]', el);
      if (del) del.addEventListener('click', async () => {
        if (!(await confirmDialog('Delete this event?'))) return;
        try { await api.deleteItem(item.id); close(); toast('Event deleted'); route({ keepScroll: true }); } catch (err) { toast(friendlyError(err), 'error'); }
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = form.title.value.trim();
        const start = form.start.value;
        let end = form.end.value;
        if (!title || !start) return toast('Please add a title and a date.', 'error');
        if (end && end < start) return toast('"Until" must be on or after the date.', 'error');
        if (end === start) end = '';
        await withBusy($('[type=submit]', form), 'Saving…', async () => {
          try {
            await api.saveItem(item ? item.id : null, {
              type: 'event', title, start, end, time: form.time.value.trim(), body: form.body.value.trim(),
              eventType: form.eventType.value, published: form.published.checked,
              summary: '', link: '', tags: [], imageUrl: '', imagePath: '',
            });
            close();
            calFocus = start;
            toast(item ? 'Event saved' : 'Event added');
            route({ keepScroll: true });
          } catch (err) {
            toast(friendlyError(err), 'error');
          }
        });
      });
    },
  });
}

function viewNotFound(ctx) {
  render(ctx, `<div class="empty glass">${icon('x', 'xl')}<h2>Not found</h2>
    <p class="muted">That page doesn't exist, or it's private.</p>
    <a class="btn" href="#/">Go home</a></div>`);
}

// ── Forms: comments & private messages ──────────────────────
async function withBusy(btn, label, fn) {
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = label;
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
}

async function submitComment(form) {
  const fd = new FormData(form);
  if (fd.get('website')) return; // bots fill in the hidden field
  const itemId = form.dataset.item;
  const text = String(fd.get('text') || '').trim();
  const name = state.owner ? state.profile.name : String(fd.get('name') || '').trim();
  if (!name || !text) return toast('Please add your name and a comment.', 'error');
  const last = Number(store.get('last-comment-at')) || 0;
  if (!state.owner && Date.now() - last < 15000) return toast('Please wait a few seconds before commenting again.', 'error');

  await withBusy(form.querySelector('[type=submit]'), 'Posting…', async () => {
    await api.addComment(itemId, { name: name.slice(0, 60), text: text.slice(0, 2000), owner: state.owner });
    if (!state.owner) store.set('commenter-name', name);
    store.set('last-comment-at', Date.now());
  });
  await reloadComments(itemId);
  toast('Comment posted');
}

// ── Owner: editor ───────────────────────────────────────────
function openTypePicker() {
  openModal({
    title: 'Add something',
    body: `<div class="picker">${SECTIONS.map((s) => `
      <button type="button" class="pick glass" data-type="${s.type}">${icon(s.icon, 'xl')}<span>${s.type === 'photo' ? 'New activity' : `New ${s.one}`}</span></button>`).join('')}
    </div>`,
    onMount(el, close) {
      $$('.pick', el).forEach((b) => b.addEventListener('click', () => {
        close();
        if (b.dataset.type === 'photo') uploadPhotos();
        else openEditor(b.dataset.type);
      }));
    },
  });
}

function openEditor(type, item = null) {
  if (type === 'photo') return openDumpEditor(item);
  const s = byType[type];
  const has = {
    summary: type === 'project' || type === 'blog',
    link: type === 'project',
    cover: true,
    tags: type !== 'photo',
  };
  const it = { title: '', summary: '', link: '', tags: [], body: '', published: true, imageUrl: '', imagePath: '', thumbUrl: '', mediumUrl: '', mediumPath: '', ...(item || {}) };
  // New projects start from the build-page write-up headings.
  if (!item && type === 'project') it.body = BODY_TEMPLATE;
  const coverPreview = (url) => (hasImg(url)
    ? `<img ${imgSrc(url)} alt="">`
    : `${icon('photos', 'xl')}<span>${type === 'photo' ? 'Choose a photo' : 'Add a cover image (optional)'}</span>`);

  openModal({
    title: item ? `Edit ${s.one}` : `New ${s.one}`,
    wide: true,
    locked: true,
    body: `
      <form class="editor stack" novalidate>
        ${has.cover ? `
          <div class="cover-field">
            <label class="cover-preview ${it.imageUrl ? '' : 'empty'}">
              ${coverPreview(it.thumbUrl || it.imageUrl)}
              <input type="file" name="cover" accept="image/*" hidden>
            </label>
            <button type="button" class="btn sm" data-x="remove-cover" ${it.imageUrl ? '' : 'hidden'}>Remove image</button>
          </div>` : ''}
        <label>${type === 'photo' ? 'Caption' : 'Title'}
          <input name="title" maxlength="140" value="${esc(it.title)}" ${type === 'photo' ? '' : 'required'}></label>
        ${has.summary ? `<label>${type === 'blog' ? 'Excerpt' : 'Short description'}
          <input name="summary" maxlength="280" value="${esc(it.summary)}"></label>` : ''}
        ${has.link ? `<label>Link <span class="muted">(GitHub, live demo…)</span>
          <input name="link" type="url" placeholder="https://" value="${esc(it.link)}"></label>` : ''}
        ${has.tags ? `<label>Tags <span class="muted">(comma separated)</span>
          <input name="tags" value="${esc((it.tags || []).join(', '))}"></label>` : ''}
        ${type === 'project' ? projectFieldsHTML(it) : ''}
        <div class="md-field">
          <div class="md-tabs">
            <button type="button" class="seg active" data-x="write">Write</button>
            <button type="button" class="seg" data-x="preview">Preview</button>
            <span class="spacer"></span>
            <label class="btn sm ghost" title="Upload an image into the text">${icon('photos')} Insert image
              <input type="file" accept="image/*" data-x="inline-img" hidden></label>
          </div>
          <textarea name="body" rows="12" aria-label="Text" placeholder="${type === 'photo'
            ? 'Say something about this photo (optional)'
            : 'Write in Markdown: **bold**, # headings, - lists, [links](https://…)'}">${esc(it.body)}</textarea>
          <div class="prose md-preview" hidden></div>
        </div>
        <label class="switch">
          <input type="checkbox" name="published" ${it.published ? 'checked' : ''}>
          <span class="track"></span>
          <span>Published <span class="muted">· turn off to keep it as a private draft</span></span>
        </label>
        <div class="row end">
          <button type="button" class="btn" data-x="cancel">Cancel</button>
          <button type="submit" class="btn primary">${item ? 'Save changes' : 'Save'}</button>
        </div>
      </form>`,
    onMount(el, close) {
      const form = $('form', el);
      const pj = type === 'project' ? mountProjectFields(el, it, api) : null;
      let coverFile = null;
      let removeCover = false;
      const preview = $('.cover-preview', el);
      const removeBtn = $('[data-x=remove-cover]', el);

      if (preview) {
        form.cover.addEventListener('change', () => {
          const f = form.cover.files[0];
          if (!f) return;
          coverFile = f;
          removeCover = false;
          preview.classList.remove('empty');
          preview.querySelectorAll(':scope > :not(input)').forEach((n) => n.remove());
          preview.insertAdjacentHTML('afterbegin', `<img src="${URL.createObjectURL(f)}" alt="">`);
          removeBtn.hidden = false;
        });
        removeBtn.addEventListener('click', () => {
          coverFile = null;
          removeCover = true;
          form.cover.value = '';
          preview.classList.add('empty');
          preview.querySelectorAll(':scope > :not(input)').forEach((n) => n.remove());
          preview.insertAdjacentHTML('afterbegin', coverPreview(''));
          removeBtn.hidden = true;
        });
      }

      // Write / preview tabs
      const ta = form.body;
      const pv = $('.md-preview', el);
      $$('.seg', el).forEach((b) => b.addEventListener('click', () => {
        const showPreview = b.dataset.x === 'preview';
        $$('.seg', el).forEach((x) => x.classList.toggle('active', x === b));
        ta.hidden = showPreview;
        pv.hidden = !showPreview;
        if (showPreview) pv.innerHTML = md(ta.value) || '<p class="muted">Nothing to preview.</p>';
      }));

      // Upload an image straight into the text
      $('[data-x=inline-img]', el).addEventListener('change', async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const t = toast('Uploading image…', 'info', 0);
        try {
          const up = await api.uploadImage(await resizeImage(f, 2400, 0.95));
          const alt = f.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
          ta.setRangeText(`\n![${alt}](${up.url})\n`, ta.selectionStart, ta.selectionEnd, 'end');
          ta.focus();
          t.close();
          toast('Image added');
        } catch (err) {
          t.close();
          toast(friendlyError(err), 'error');
        }
      });

      $('[data-x=cancel]', el).addEventListener('click', close);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = form.title.value.trim();
        let link = has.link ? form.link.value.trim() : '';
        if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
        if (type !== 'photo' && !title) { form.title.focus(); return toast('Please add a title.', 'error'); }
        if (link && !safeUrl(link)) return toast('That link doesn’t look right.', 'error');
        if (type === 'photo' && !coverFile && (removeCover || !it.imageUrl)) return toast('Please choose a photo.', 'error');

        const submit = $('[type=submit]', form);
        await withBusy(submit, 'Saving…', async () => {
          try {
            let imageUrl = removeCover ? '' : it.imageUrl;
            let imagePath = removeCover ? '' : it.imagePath;
            let thumbUrl = removeCover ? '' : (it.thumbUrl || '');
            let mediumUrl = removeCover ? '' : (it.mediumUrl || '');
            let mediumPath = removeCover ? '' : (it.mediumPath || '');
            if (coverFile) {
              const up = await api.uploadImage(await resizeImage(coverFile, 2400, 0.95), { medium: true });
              imageUrl = up.url;
              imagePath = up.path;
              thumbUrl = up.thumbUrl || '';
              mediumUrl = up.mediumUrl || '';
              mediumPath = up.mediumPath || '';
            }
            const data = {
              type,
              title,
              summary: has.summary ? form.summary.value.trim() : '',
              link,
              tags: has.tags ? form.tags.value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean).slice(0, 12) : [],
              body: ta.value,
              published: form.published.checked,
              imageUrl,
              imagePath,
              thumbUrl,
              mediumUrl,
              mediumPath,
            };
            let removed = [];
            if (pj) {
              const photos = await pj.uploadPhotos((n, total) => { submit.textContent = `Uploading photo ${n} of ${total}…`; });
              Object.assign(data, pj.collect(), { photos });
              removed = pj.removedPaths(photos);
              submit.textContent = 'Saving…';
            }
            const id = await api.saveItem(item ? item.id : null, data);
            removed.forEach((p) => api.deleteUpload(p).catch(() => {}));
            if (it.imagePath && it.imagePath !== imagePath) api.deleteUpload(it.imagePath).catch(() => {});
            if (it.mediumPath && it.mediumPath !== mediumPath) api.deleteUpload(it.mediumPath).catch(() => {});
            close();
            toast(item ? 'Saved' : `${s.one[0].toUpperCase() + s.one.slice(1)} added`);
            const target = `#/p/${encodeURIComponent(id)}`;
            if (location.hash === target) route({ keepScroll: true });
            else location.hash = target;
          } catch (err) {
            console.error(err);
            toast(friendlyError(err), 'error');
          }
        });
      });
    },
  });
}

// ── Photo dumps ─────────────────────────────────────────────
// A dump is one post with one or more photos, a title and a description.
// Every photo keeps its full and medium versions in the database; only the
// cover (the first photo) also keeps a tiny inline preview for the gallery tile.
const MAX_DUMP_PHOTOS = 20;

function photoList(item) {
  if (Array.isArray(item.photos) && item.photos.length) return item.photos;
  return hasImg(item.imageUrl)
    ? [{ url: item.imageUrl, thumbUrl: item.thumbUrl || '', mediumUrl: item.mediumUrl || '', path: item.imagePath || '', mediumPath: item.mediumPath || '' }]
    : [];
}

// Small previews, made one after another so a phone isn't decoding many big
// camera photos at the same time.
let previewQueue = Promise.resolve();
function makePreview(file) {
  const job = previewQueue.then(async () => URL.createObjectURL(await resizeImage(file, 360, 0.72, 0, true)));
  previewQueue = job.catch(() => {});
  return job;
}

// The picker input is kept in the page until a choice is made: iPhone and iPad
// Safari can drop a detached input, so the photos you chose never arrive.
function pickPhotos(cb) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.className = 'hp';
  input.setAttribute('aria-hidden', 'true');
  document.body.appendChild(input);
  const done = () => setTimeout(() => input.remove(), 0);
  input.addEventListener('change', () => {
    const files = [...input.files];
    done();
    if (files.length) cb(files);
  });
  input.addEventListener('cancel', done);
  input.click();
}

function uploadPhotos() {
  pickPhotos((files) => openDumpEditor(null, files));
}

function openDumpEditor(item = null, initialFiles = []) {
  // Each entry is a photo already in the dump ("old") or a newly picked file ("new").
  const entries = item ? photoList(item).map((photo) => ({ kind: 'old', photo })) : [];
  let redraw = () => {};
  const addFiles = (files) => {
    let skipped = 0;
    for (const f of files) {
      if (entries.length >= MAX_DUMP_PHOTOS) { toast(`An activity can have up to ${MAX_DUMP_PHOTOS} photos.`, 'error'); break; }
      if (!isImageFile(f)) { skipped++; continue; }
      const entry = { kind: 'new', file: f, preview: '' };
      entries.push(entry);
      // Small preview, made one at a time, instead of showing full-size camera photos.
      makePreview(f).then((url) => { entry.preview = url; redraw(); }).catch(() => { entry.preview = 'error'; redraw(); });
    }
    if (skipped) toast(`${skipped} file${skipped > 1 ? 's' : ''} skipped: not a photo.`, 'error');
  };
  addFiles(initialFiles);
  const it = item || { title: '', body: '', published: true };
  const submitLabel = item ? 'Save changes' : 'Post activity';
  let busy = false;

  openModal({
    title: item ? 'Edit activity' : 'New activity',
    wide: true,
    locked: true,
    body: `
      <form class="dump-form stack" novalidate>
        <div class="dump-previews"></div>
        <p class="muted small dump-hint">The first photo is the cover (tap ★ on another photo to make it the cover). Up to ${MAX_DUMP_PHOTOS} photos.</p>
        <label>Title <span class="muted">(optional)</span>
          <input name="title" maxlength="140" placeholder="e.g. Weekend at the flying field" value="${esc(it.title || '')}"></label>
        <label>Description <span class="muted">(optional)</span>
          <textarea name="body" rows="4" placeholder="What's this activity about?">${esc(it.body || '')}</textarea></label>
        <label class="switch">
          <input type="checkbox" name="published" ${it.published ? 'checked' : ''}>
          <span class="track"></span>
          <span>Published <span class="muted">· turn off to keep it as a private draft</span></span>
        </label>
        <div class="row end">
          <button type="button" class="btn" data-x="cancel">Cancel</button>
          <button type="submit" class="btn primary">${submitLabel}</button>
        </div>
      </form>`,
    onMount(el, close) {
      const form = $('form', el);
      const grid = $('.dump-previews', el);
      const submit = $('[type=submit]', form);

      const draw = () => {
        grid.innerHTML = entries.map((e, i) => `
          <div class="dp">
            ${e.kind === 'new'
              ? (e.preview && e.preview !== 'error' ? `<img src="${esc(e.preview)}" alt="">` : `<span class="dp-wait">${e.preview === 'error' ? '!' : '<span class="spinner"></span>'}</span>`)
              : `<img ${imgSrc(e.photo.thumbUrl || e.photo.mediumUrl || e.photo.url)} alt="">`}
            ${i === 0 ? '<span class="dp-cover">Cover</span>' : `<button type="button" class="dp-star" data-i="${i}" title="Make this the cover" aria-label="Make this the cover">★</button>`}
            <button type="button" class="dp-x" data-i="${i}" title="Remove" aria-label="Remove photo">${icon('x')}</button>
          </div>`).join('')
          + (entries.length < MAX_DUMP_PHOTOS
            ? `<label class="dp dp-add">${icon('plus')}<span>Add photos</span><input type="file" accept="image/*" multiple hidden></label>`
            : '');
        const input = $('.dp-add input', grid);
        if (input) input.addEventListener('change', () => { addFiles([...input.files]); input.value = ''; draw(); });
      };
      draw();
      redraw = () => { if (grid.isConnected && !busy) draw(); };

      grid.addEventListener('click', (e) => {
        if (busy) return;
        const x = e.target.closest('.dp-x');
        const star = e.target.closest('.dp-star');
        if (x) {
          const [gone] = entries.splice(Number(x.dataset.i), 1);
          if (gone && gone.preview) URL.revokeObjectURL(gone.preview);
          draw();
        } else if (star) {
          const [moved] = entries.splice(Number(star.dataset.i), 1);
          entries.unshift(moved);
          draw();
        }
      });

      $('[data-x=cancel]', el).addEventListener('click', () => { if (!busy) close(); });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!entries.length) return toast('Add at least one photo.', 'error');
        busy = true;
        submit.disabled = true;
        form.classList.add('busy');
        const newCount = entries.filter((x) => x.kind === 'new').length;
        let n = 0;
        let failed = 0;
        let firstError = null;
        try {
          const photos = [];
          for (const entry of entries) {
            if (entry.kind === 'old') { photos.push(entry.photo); continue; }
            n++;
            submit.textContent = `Uploading ${n} of ${newCount}…`;
            try {
              const up = await api.uploadImage(await resizeImage(entry.file, 2400, 0.95), { medium: true });
              photos.push({ url: up.url, thumbUrl: up.thumbUrl || '', mediumUrl: up.mediumUrl || '', path: up.path, mediumPath: up.mediumPath || '' });
            } catch (err) {
              console.error(err);
              failed++;
              if (!firstError) firstError = err;
            }
          }
          if (!photos.length) throw firstError || new Error('None of the photos could be uploaded.');
          // Only the cover keeps its tiny inline preview, so the post stays small.
          const slim = photos.map((ph, i) => ({ ...ph, thumbUrl: i === 0 ? (ph.thumbUrl || '') : '' }));
          const cover = slim[0];
          submit.textContent = 'Saving…';
          const id = await api.saveItem(item ? item.id : null, {
            type: 'photo', title: form.title.value.trim(), summary: '', link: '', tags: [],
            body: form.body.value, published: form.published.checked,
            imageUrl: cover.url, thumbUrl: cover.thumbUrl, mediumUrl: cover.mediumUrl,
            imagePath: cover.path, mediumPath: cover.mediumPath, photos: slim,
          });
          // Delete photos that were taken out of the dump.
          if (item) {
            const keep = new Set(slim.flatMap((p) => [p.path, p.mediumPath]));
            photoList(item).forEach((p) => [p.path, p.mediumPath].forEach((path) => {
              if (path && !keep.has(path)) api.deleteUpload(path).catch(() => {});
            }));
          }
          entries.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
          busy = false;
          close();
          if (failed) toast(`Posted, but ${failed} photo${failed > 1 ? 's' : ''} couldn't be uploaded: ${friendlyError(firstError)}`, 'error');
          else toast(item ? 'Activity saved' : 'Activity posted');
          const target = `#/p/${encodeURIComponent(id)}`;
          if (location.hash === target) route({ keepScroll: true });
          else location.hash = target;
        } catch (err) {
          console.error(err);
          toast(friendlyError(err), 'error');
          busy = false;
          submit.disabled = false;
          submit.textContent = submitLabel;
          form.classList.remove('busy');
        }
      });
    },
  });
}

function openProfileEditor(focus) {
  const p = state.profile;
  openModal({
    title: 'Edit profile',
    locked: true,
    body: `
      <form class="stack">
        <div class="avatar-field">
          <label class="avatar-pick" title="Change photo">
            ${avatarHTML(p, 'lg')}
            <input type="file" name="avatar" accept="image/*" hidden>
            <span class="avatar-hint">Change photo</span>
          </label>
        </div>
        <label>Big headline <span class="muted">(top of the home page, leave empty to hide)</span>
          <input name="motto" maxlength="60" value="${esc(p.motto || '')}"></label>
        <label>Name<input name="name" maxlength="80" required value="${esc(p.name)}"></label>
        <label>Tagline<input name="tagline" maxlength="160" value="${esc(p.tagline)}"></label>
        <label>About you <span class="muted">(Markdown)</span><textarea name="bio" rows="6">${esc(p.bio)}</textarea></label>
        ${SOCIALS.map((x) => `<label>${x.label} <span class="muted">(username or profile link, leave empty to hide)</span>
          <input name="${x.key}" maxlength="200" placeholder="@yourname" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(p[x.key] || '')}"></label>`).join('')}
        <div class="row end">
          <button type="button" class="btn" data-x="cancel">Cancel</button>
          <button type="submit" class="btn primary">Save profile</button>
        </div>
      </form>`,
    onMount(el, close) {
      const form = $('form', el);
      if (focus && form[focus]) setTimeout(() => form[focus].focus(), 60);
      let file = null;
      form.avatar.addEventListener('change', () => {
        file = form.avatar.files[0] || null;
        if (!file) return;
        const pick = $('.avatar-pick', el);
        pick.querySelector('.avatar').outerHTML = `<img class="avatar lg" src="${URL.createObjectURL(file)}" alt="">`;
      });
      $('[data-x=cancel]', el).addEventListener('click', close);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = form.name.value.trim();
        if (!name) return toast('Please add your name.', 'error');
        const social = {};
        for (const x of SOCIALS) {
          social[x.key] = socialName(x.key, form[x.key].value);
          if (social[x.key] === null) { form[x.key].focus(); return toast(`That doesn't look like your ${x.label} username. Type it like @yourname.`, 'error'); }
        }
        await withBusy($('[type=submit]', form), 'Saving…', async () => {
          try {
            const data = { motto: form.motto.value.trim(), name, tagline: form.tagline.value.trim(), bio: form.bio.value, ...social };
            if (file) {
              const up = await api.uploadImage(await resizeImage(file, 600));
              data.avatarUrl = up.thumbUrl || up.url; // the small version is plenty for an avatar
              data.avatarPath = up.path;
            }
            await api.saveProfile(data);
            if (file && p.avatarPath) api.deleteUpload(p.avatarPath).catch(() => {});
            state.profile = { ...state.profile, ...data };
            close();
            renderChrome();
            route({ keepScroll: true });
            toast('Profile saved');
          } catch (err) {
            console.error(err);
            toast(friendlyError(err), 'error');
          }
        });
      });
    },
  });
}

async function deleteItemFlow(id) {
  const item = await api.getItem(id);
  if (!item) return;
  const s = byType[item.type];
  if (!(await confirmDialog(`Delete this ${s.one} and its comments? This can't be undone.`))) return;
  await api.deleteItem(id);
  toast(`${s.one[0].toUpperCase() + s.one.slice(1)} deleted`);
  location.hash = `#/${s.key}`;
}

// ── Notifications (owner) ───────────────────────────────────
const PUSH_WHAT = `
  <ul class="push-list">
    <li>🔑 New keychain orders, once the receipt is sent</li>
    <li>🖨️ New 3D print requests</li>
    <li>💬 New chat messages from visitors</li>
    <li>📝 8 AM: tests today and tomorrow, and your own events</li>
    <li>⏰ 2 hours before each test</li>
  </ul>`;

async function openPushPanel() {
  const status = await pushStatus().catch(() => 'unsupported');
  const body = {
    install: `
      <p>On iPad and iPhone, notifications only work in the Home Screen app.</p>
      <ol class="push-list">
        <li>In Safari, tap <strong>Share → Add to Home Screen</strong>.</li>
        <li>Open <strong>Husni O.</strong> from your Home Screen.</li>
        <li>Sign in there, then tap <strong>Notifications</strong> again.</li>
      </ol>`,
    unsupported: `<p>This browser can't show notifications. On iPad or iPhone, update to iPadOS / iOS 16.4 or later and use the Home Screen app.</p>`,
    denied: `<p>Notifications are blocked for this site.</p>
      <p class="muted">iPad / iPhone: <strong>Settings → Notifications → Husni O. → Allow Notifications</strong>.
      On a computer, allow them in the site settings (the icon left of the address bar). Then come back here.</p>`,
    off: `<p>Get notified on this device:</p>${PUSH_WHAT}
      <div class="row end"><button class="btn primary" data-p="on">${icon('bell')} Turn on notifications</button></div>`,
    on: `<p><strong>✅ On for this device.</strong></p>${PUSH_WHAT}
      <div class="row end">
        <button class="btn" data-p="off">Turn off</button>
        <button class="btn primary" data-p="test">${icon('bell')} Send a test</button>
      </div>`,
  }[status];

  openModal({
    title: 'Notifications',
    body,
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-p]');
        if (!b) return;
        b.disabled = true;
        try {
          if (b.dataset.p === 'on') {
            await enablePush(api.getIdToken); // asks for permission first, while it's still a tap
            close();
            await testPush(api.getIdToken);
            toast('Notifications are on. A test notification is on its way.');
          } else if (b.dataset.p === 'test') {
            const r = await testPush(api.getIdToken);
            toast(r.sent ? `Test sent to ${r.sent} device${r.sent > 1 ? 's' : ''}.` : 'No device got it. Try turning notifications off and on again.', r.sent ? 'ok' : 'error');
          } else if (b.dataset.p === 'off') {
            await disablePush(api.getIdToken);
            close();
            toast('Notifications are off on this device.');
          }
        } catch (err) {
          console.error(err);
          toast(friendlyError(err), 'error');
        } finally {
          b.disabled = false;
        }
      });
    },
  });
}

// ── Global events ───────────────────────────────────────────
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-social]');
  if (a) trackClick(a.dataset.social, state.owner);
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  try {
    switch (act) {
      case 'signin': {
        const t = toast('Opening Google sign-in…', 'info', 0);
        try {
          await api.signIn();
          t.close();
        } catch (err) {
          t.close();
          if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
            toast('Sign-in was closed before it finished.', 'info');
          } else throw err;
        }
        break;
      }
      case 'signout':
        await api.signOut();
        toast('Signed out');
        break;
      case 'new': openTypePicker(); break;
      case 'new-type': openEditor(el.dataset.type); break;
      case 'upload-photos': uploadPhotos(); break;
      case 'import-project':
        await withBusy(el, 'Importing…', async () => {
          const newId = await importProject(api, id, (n, total) => { el.textContent = `Uploading photo ${n} of ${total}…`; });
          toast('Project imported');
          location.hash = `#/p/${encodeURIComponent(newId)}`;
        });
        break;
      case 'view-photo':
        openModal({ title: 'Photo', wide: true, body: `<img class="photo-view" ${imgSrc(el.dataset.full)} alt="Photo">` });
        break;
      case 'profile': openProfileEditor(el.dataset.focus); break;
      case 'edit': {
        const it = await api.getItem(id);
        if (it) openEditor(it.type, it);
        break;
      }
      case 'delete': await deleteItemFlow(id); break;
      case 'del-comment':
        if (await confirmDialog('Delete this comment?')) {
          await api.deleteComment(el.dataset.item, id);
          await reloadComments(el.dataset.item);
          toast('Comment deleted');
        }
        break;
      case 'toggle-read': {
        const d = el.closest('.msg');
        const markRead = d.classList.contains('unread');
        await api.setMessageRead(id, markRead);
        d.classList.toggle('unread', !markRead);
        el.textContent = markRead ? 'Mark as unread' : 'Mark as read';
        updateUnreadFromDom();
        break;
      }
      case 'del-msg':
        if (await confirmDialog('Delete this message?')) {
          await api.deleteMessage(id);
          el.closest('.msg').remove();
          updateUnreadFromDom();
          toast('Message deleted');
          if (!$('.msg')) route({ keepScroll: true });
        }
        break;
      case 'chat-link': {
        const link = `${location.origin}${location.pathname}#/contact/${chatStore.get()}`;
        openModal({
          title: 'Continue on another device',
          body: `<p class="muted" style="margin-top:0">Open this link on your other phone, tablet or computer to keep chatting there.
            Keep it private: anyone with the link can read this chat.</p>
            <input readonly value="${esc(link)}" aria-label="Chat link" onfocus="this.select()">
            <div class="row end" style="margin-top:14px"><button class="btn primary" data-act="copy" data-text="${esc(link)}">Copy link</button></div>`,
        });
        break;
      }
      case 'retry':
        route({ keepScroll: true });
        break;
      case 'chat-new':
        if (await confirmDialog('Start a new chat? This browser will stop showing your current conversation (it isn’t deleted).', { ok: 'Start new chat', danger: false })) {
          chatStore.clear();
          startGuestWatch();
          state.guestUnread = false;
          renderChrome();
          route({ keepScroll: true });
        }
        break;
      case 'del-thread':
        if (await confirmDialog('Delete this whole chat, including all its messages and photos?')) {
          await api.deleteThread(id);
          toast('Chat deleted');
          location.hash = '#/inbox';
        }
        break;
      case 'export-cal':
        downloadIcs(calEvents.length ? calEvents : CAL_EVENTS);
        toast('Calendar file downloaded. Open it to add the dates to your calendar.');
        break;
      case 'push': openPushPanel(); break;
      case 'new-event': openEventEditor(); break;
      case 'edit-event': {
        const it = await api.getItem(id);
        if (it) openEventEditor(it);
        break;
      }
      case 'copy':
        await navigator.clipboard.writeText(el.dataset.text);
        toast('Copied');
        break;
      default: break;
    }
  } catch (err) {
    console.error(err);
    toast(friendlyError(err), 'error');
  }
});

// "Add photos" on a project page: upload the picked photos and append them to its gallery.
document.addEventListener('change', async (e) => {
  const input = e.target.closest('[data-add-photos]');
  if (!input || !input.files.length) return;
  const files = [...input.files].filter((f) => isImageFile(f));
  input.value = '';
  const id = input.dataset.addPhotos;
  const t = toast('Uploading photos…', 'info', 0);
  try {
    const item = await api.getItem(id);
    if (!item) throw new Error('This project no longer exists.');
    const photos = Array.isArray(item.photos) ? item.photos : [];
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) toast(`Up to ${MAX_PHOTOS} build photos, so only ${room} more fit.`, 'error');
    let added = 0;
    for (const f of files.slice(0, room)) {
      t.update(`Uploading photo ${added + 1} of ${Math.min(files.length, room)}…`);
      const up = await api.uploadImage(await resizeImage(f, 2400, 0.95), { medium: true });
      photos.push({ url: up.url, thumbUrl: '', mediumUrl: up.mediumUrl || '', path: up.path, mediumPath: up.mediumPath || '' });
      added++;
    }
    if (added) {
      await api.saveItem(id, { photos });
      toast(`${added} photo${added > 1 ? 's' : ''} added`);
      route({ keepScroll: true });
    }
  } catch (err) {
    console.error(err);
    toast(friendlyError(err), 'error');
  } finally {
    t.close();
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  const handler = form.matches('.comment-form') ? submitComment : form.matches('.chat-start') ? startChat : null;
  if (!handler) return;
  e.preventDefault();
  handler(form).catch((err) => { console.error(err); toast(friendlyError(err), 'error'); });
});

// ── Images stored in the database ───────────────────────────
// Anything rendered with data-fsimg="<id>" gets its picture fetched once.
const imageCache = new Map();
function resolveImages() {
  $$('img[data-fsimg]').forEach((img) => {
    const id = fsImageId(`#fsimg-${img.dataset.fsimg}`);
    img.removeAttribute('data-fsimg');
    if (!id) return;
    if (!imageCache.has(id)) imageCache.set(id, api.getImage(id));
    imageCache.get(id)
      .then((src) => { if (safeUrl(src)) img.src = src; })
      .catch((e) => { console.warn('Image failed to load', id, e); imageCache.delete(id); });
  });
}
// Sharp versions for cards and galleries, loaded as each picture nears the screen.
async function upgradeImage(img) {
  const hi = img.dataset.hires;
  img.removeAttribute('data-hires');
  try {
    const id = fsImageId(hi);
    let src = '';
    if (id) {
      if (!imageCache.has(id)) imageCache.set(id, api.getImage(id));
      src = await imageCache.get(id);
    } else {
      src = safeUrl(hi);
    }
    if (!safeUrl(src) || !img.isConnected) return;
    const pre = new Image();
    pre.src = src;
    await pre.decode().catch(() => {});
    img.src = src;
    img.classList.add('hires');
  } catch (e) {
    console.warn('Sharp image failed to load', e);
  }
}
const hiresWatcher = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    hiresWatcher.unobserve(en.target);
    upgradeImage(en.target);
  }), { rootMargin: '400px 0px' })
  : null;
function watchHires() {
  $$('img[data-hires]:not([data-watching])').forEach((img) => {
    img.dataset.watching = '1';
    if (hiresWatcher) hiresWatcher.observe(img); else upgradeImage(img);
  });
}

new MutationObserver(() => { resolveImages(); watchHires(); }).observe(document.body, { childList: true, subtree: true });

// ── Boot ────────────────────────────────────────────────────
try {
  const p = await api.getProfile();
  if (p) state.profile = { ...DEFAULT_PROFILE, ...p };
} catch (e) {
  console.warn('Could not load profile', e);
}
renderChrome();
registerSW();
stravaReturnToast();

let firstAuth = true;
api.onAuthChange(async (user) => {
  state.user = user;
  state.owner = !!(user && user.isOwner);
  stopWatches();
  if (state.owner) startOwnerWatch(); else startGuestWatch();
  await refreshUnread();
  renderChrome();
  renderBanner();
  route({ keepScroll: !firstAuth });
  firstAuth = false;
  if (state.owner) autoImport();
});
window.addEventListener('hashchange', () => route());
