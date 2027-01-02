// Visitor counting for the owner's Traffic page.
//
// Only daily totals are kept, one Firestore document per day (Malaysia time):
//   traffic/{YYYY-MM-DD}  { visitors, newPeople, views, pages, sources, places, devices, clicks }
// No names, IP addresses, cookies or visitor IDs are stored. The traffic
// collection has no rule in firestore.rules, so browsers can't read or write it.

const MYT = 8 * 3600e3;
const MAX_KEYS = 200; // per list and day, so junk requests can't bloat a document
const PAGES = new Set(['home', 'projects', 'course', 'activities', 'lifestyle', 'products', 'print', 'calendar', 'contact']);
const DEVICES = new Set(['Phone', 'Tablet', 'Computer']);
const CLICKS = new Set(['instagram', 'tiktok']);
const BOT = /(?<!cu)bot\b|crawl|spider|slurp|headless|lighthouse|facebookexternalhit/i;

export const dayOf = (ms) => new Date(ms + MYT).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const isBot = (ua) => !ua || BOT.test(ua);

export function placeName(geo) {
  const country = (geo && geo.country && geo.country.name) || '';
  const city = (geo && geo.city) || '';
  return [city, country].filter(Boolean).join(', ').slice(0, 60) || 'Unknown';
}

// Turns what the browser sent into something safe to count, or null.
export function cleanVisit(body, place) {
  if (!body || typeof body !== 'object') return null;
  if (body.click !== undefined) return CLICKS.has(body.click) ? { click: body.click } : null;
  const page = String(body.page || '');
  if (!PAGES.has(page) && !/^p:[A-Za-z0-9_-]{1,60}$/.test(page)) return null;
  const v = { page };
  if (body.today === true) {
    v.today = true;
    v.isNew = body.isNew === true;
    v.source = /^[A-Za-z0-9][\w .&-]{0,39}$/.test(body.source) ? body.source : 'Direct';
    v.device = DEVICES.has(body.device) ? body.device : 'Computer';
    v.place = place || 'Unknown';
  }
  return v;
}

function bump(map, key) {
  const out = { ...(map || {}) };
  const k = Object.hasOwn(out, key) || Object.keys(out).length < MAX_KEYS ? key : 'Other';
  out[k] = (Object.hasOwn(out, k) ? out[k] : 0) + 1;
  return out;
}

// Adds one visit to a day's totals and returns the new totals.
export function addVisit(day, v) {
  const d = { visitors: 0, newPeople: 0, views: 0, ...(day || {}) };
  if (v.click) return { ...d, clicks: bump(d.clicks, v.click) };
  d.views += 1;
  d.pages = bump(d.pages, v.page);
  if (v.today) {
    d.visitors += 1;
    if (v.isNew) d.newPeople += 1;
    d.sources = bump(d.sources, v.source);
    d.devices = bump(d.devices, v.device);
    d.places = bump(d.places, v.place);
  }
  return d;
}
