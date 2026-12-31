// POST /api/visit  { page, today, isNew, source, device }  or  { click }
// Called by visitors' browsers. Adds to the day's totals (see lib/traffic.mjs).
import { handle, json, readJson, admin, HttpError } from '../lib/push.mjs';
import { cleanVisit, addVisit, dayOf, isBot, placeName } from '../lib/traffic.mjs';

// A simple brake on floods. Generous, because a whole campus can share one address.
// Addresses are only held in memory for a minute and never saved.
const LIMIT = 300;
let minute = 0;
let seen = new Map();
function tooMany(ip) {
  const now = Math.floor(Date.now() / 60e3);
  if (now !== minute) { minute = now; seen = new Map(); }
  const n = (seen.get(ip) || 0) + 1;
  seen.set(ip, n);
  return n > LIMIT;
}

export default handle(async (req, ctx) => {
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, 'Not from this site.');
  const v = cleanVisit(await readJson(req), placeName(ctx && ctx.geo));
  if (!v) throw new HttpError(400, 'Bad visit.');
  if (isBot(req.headers.get('user-agent'))) return json(200, { skipped: 'bot' });
  if (tooMany((ctx && ctx.ip) || '')) throw new HttpError(429, 'Too many.');

  const { db } = admin();
  const ref = db.doc(`traffic/${dayOf(Date.now())}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    tx.set(ref, addVisit(s.exists ? s.data() : null, v));
  });
  return json(200, { ok: true });
});

export const config = { path: '/api/visit' };
