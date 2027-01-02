// Demo backend: keeps everything in this browser's localStorage so the site
// can be tried before Firebase is set up. Nothing here is shared or private.
import { resizeImage, blobToDataUrl } from './ui.js';

export const mode = 'demo';

const KEY = 'site-demo-v1';
const AUTH_KEY = 'site-demo-owner';
const DAY = 864e5;
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clone = (x) => JSON.parse(JSON.stringify(x));

function seed() {
  const now = Date.now();
  const items = [
    {
      id: 'welcome', type: 'note', published: true, createdAt: now - DAY,
      title: 'Hello, world',
      summary: 'Why I made this little corner of the internet.',
      tags: ['personal'],
      body: "This is the first post on my new website.\n\nI'll use this place to share **projects** I'm working on, **notes** on things I'm learning, longer **blog posts**, and **photos**.\n\n> Leave a comment below, or send me a private message from the Contact page.",
    },
    {
      id: 'this-site', type: 'project', published: true, createdAt: now - 2 * DAY,
      title: 'This website',
      summary: 'A glassy personal site in plain HTML, CSS and JavaScript, powered by Firebase.',
      link: 'https://github.com/husniothman2304-ux/First',
      tags: ['html', 'css', 'javascript', 'firebase'],
      body: "## Features\n\n- Projects and course notes\n- Only the owner can add, edit and upload\n- Visitors can leave comments and send private messages\n- Frosted-glass design with light and dark mode",
    },
    {
      id: 'markdown', type: 'note', published: true, createdAt: now - 3 * DAY,
      title: 'Markdown cheat sheet',
      tags: ['reference'],
      body: "Posts and notes are written in Markdown.\n\n```\n# Heading\n**bold**  *italic*  `code`\n- list item\n[link](https://example.com)\n![image](https://…)\n```",
    },
  ];
  return {
    profile: null,
    items: Object.fromEntries(items.map((i) => [i.id, { summary: '', link: '', imageUrl: '', imagePath: '', updatedAt: i.createdAt, ...i }])),
    comments: {
      welcome: [{ id: newId(), name: 'A friendly visitor', text: 'Congrats on the new site!', owner: false, createdAt: now - DAY / 2 }],
    },
    messages: [],
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const db = load() || seed();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    throw new Error('Browser storage is full. Demo mode keeps everything in this browser. Connect Firebase to store more.');
  }
}

// ── Auth ────────────────────────────────────────────────────
const DEMO_USER = { uid: 'demo-owner', name: 'Demo owner', email: '', photo: '', isOwner: true };
const listeners = new Set();
let current = null;
try { current = localStorage.getItem(AUTH_KEY) === '1' ? DEMO_USER : null; } catch { /* storage blocked */ }

const emit = () => listeners.forEach((cb) => cb(current));

export function onAuthChange(cb) {
  listeners.add(cb);
  cb(current);
  return () => listeners.delete(cb);
}

export async function signIn() {
  current = DEMO_USER;
  try { localStorage.setItem(AUTH_KEY, '1'); } catch { /* ignore */ }
  emit();
}

export async function getIdToken() {
  return ''; // demo mode has no notification server
}

export async function signOut() {
  current = null;
  try { localStorage.removeItem(AUTH_KEY); } catch { /* ignore */ }
  emit();
}

// ── Profile ─────────────────────────────────────────────────
export async function getProfile() { return db.profile ? clone(db.profile) : null; }
export async function saveProfile(data) { db.profile = { ...(db.profile || {}), ...data }; persist(); }

export async function getShop() { return db.shop ? clone(db.shop) : null; }
export async function saveShop(data) { db.shop = { ...(db.shop || {}), ...data }; persist(); }

export async function getPayQr() { return db.payQr || ''; }
export async function savePayQr(qr) { db.payQr = qr; persist(); }

// ── Items ───────────────────────────────────────────────────
export async function listItems(type, { includeDrafts = false } = {}) {
  return clone(Object.values(db.items)
    .filter((i) => (!type || i.type === type) && (includeDrafts || i.published))
    .sort((a, b) => b.createdAt - a.createdAt));
}

export async function getItem(id) {
  const i = db.items[id];
  if (!i || (!i.published && !current)) return null;
  return clone(i);
}

export async function saveItem(id, data) {
  const now = Date.now();
  if (id && db.items[id]) {
    db.items[id] = { ...db.items[id], ...data, id, updatedAt: now };
  } else {
    id = newId();
    db.items[id] = { ...data, id, createdAt: now, updatedAt: now };
  }
  persist();
  return id;
}

export async function deleteItem(id) {
  delete db.items[id];
  delete db.comments[id];
  persist();
}

// ── Comments ────────────────────────────────────────────────
export async function listComments(itemId) { return clone(db.comments[itemId] || []); }

export async function addComment(itemId, { name, text, owner = false }) {
  (db.comments[itemId] ||= []).push({ id: newId(), name, text, owner: !!owner, createdAt: Date.now() });
  persist();
}

export async function deleteComment(itemId, commentId) {
  db.comments[itemId] = (db.comments[itemId] || []).filter((c) => c.id !== commentId);
  persist();
}

// ── Messages ────────────────────────────────────────────────
export async function sendMessage({ name, email = '', text }) {
  db.messages.push({ id: newId(), name, email, text, read: false, createdAt: Date.now() });
  persist();
}

export async function listMessages() {
  return clone([...db.messages].sort((a, b) => b.createdAt - a.createdAt));
}

export async function setMessageRead(id, read) {
  const m = db.messages.find((x) => x.id === id);
  if (m) { m.read = !!read; persist(); }
}

export async function deleteMessage(id) {
  db.messages = db.messages.filter((m) => m.id !== id);
  persist();
}

// ── Uploads (stored as small data URLs) ─────────────────────
export async function uploadImage(blob) {
  const url = await blobToDataUrl(await resizeImage(blob, 1100, 0.8, 150e3));
  return { url, path: 'demo/' + newId(), thumbUrl: '', mediumUrl: '', mediumPath: '' };
}

export async function getImage() { return ''; }

export async function deleteUpload() { /* data URLs live inside the items */ }

// ── Chats ───────────────────────────────────────────────────
// Stored with everything else in localStorage. Listeners fire on every
// change, and also when another tab of this browser changes the data.
const chatListeners = new Set();
const chatPreview = ({ text, image, sticker }) => (text ? text.slice(0, 120) : image ? '📷 Photo' : sticker ? 'Sticker' : '');

function threads() { return (db.threads ||= {}); }
function emitChats() { chatListeners.forEach((fn) => fn()); }
function listen(fn) { chatListeners.add(fn); fn(); return () => chatListeners.delete(fn); }

window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try { Object.assign(db, JSON.parse(e.newValue)); emitChats(); } catch { /* ignore */ }
});

const meta = (t) => { if (!t) return null; const { msgs, ...m } = t; return clone(m); };

export async function createThread(id, { name, email = '' }) {
  const now = Date.now();
  threads()[id] = { id, name, email, createdAt: now, lastAt: now, lastText: '', lastFrom: 'guest', unreadOwner: false, unreadGuest: false, msgs: [] };
  persist();
  emitChats();
}

export async function getThread(id) { return meta(threads()[id]); }
export function watchThread(id, cb) { return listen(() => cb(meta(threads()[id]))); }
export function watchMessages(id, cb) { return listen(() => cb(clone((threads()[id] || {}).msgs || []))); }

export async function sendChat(id, { from, text = '', image = '', sticker = '', msgId = '' }) {
  const t = threads()[id];
  if (!t) throw new Error('This conversation no longer exists.');
  const now = Date.now();
  t.msgs.push({ id: msgId || newId(), from, text, image, sticker, createdAt: now });
  Object.assign(t, { lastAt: now, lastText: chatPreview({ text, image, sticker }), lastFrom: from });
  if (from === 'owner') t.unreadGuest = true; else t.unreadOwner = true;
  persist();
  emitChats();
}

export async function markThreadRead(id, who) {
  const t = threads()[id];
  if (!t) return;
  if (who === 'owner') t.unreadOwner = false; else t.unreadGuest = false;
  persist();
  emitChats();
}

export function watchThreads(cb) {
  return listen(() => cb(Object.values(threads()).map(meta).sort((a, b) => b.lastAt - a.lastAt)));
}

export async function listOrders(id) { return clone(((threads()[id] || {}).msgs || []).filter((m) => /^(order|print)-/.test(m.id))); }
export async function sendOrder(id, { orderId, text, image, receiptId, receiptText, receipt }) {
  if (receiptId) await sendChat(id, { from: 'guest', text: receiptText, image: receipt, msgId: receiptId });
  await sendChat(id, { from: 'guest', text, image, msgId: orderId });
}
export async function getOrder(id, msgId) { return clone(((threads()[id] || {}).msgs || []).find((m) => m.id === msgId) || null); }
export async function setOrderStatus(id, msgId, status) { const t = threads()[id]; (t.orders ||= {})[msgId] = status; persist(); emitChats(); }

export async function deleteThread(id) {
  delete threads()[id];
  persist();
  emitChats();
}
