// POST /api/traffic  { token, days: 7 | 30 | 90 }
// Owner only. Returns the daily totals for that period and the one before it.
import { FieldPath } from 'firebase-admin/firestore';
import { handle, json, readJson, requireOwner, admin } from '../lib/push.mjs';
import { dayOf, addDays } from '../lib/traffic.mjs';

export default handle(async (req) => {
  const { token, days } = await readJson(req);
  await requireOwner(token);
  const n = [7, 30, 90].includes(days) ? days : 7;
  const today = dayOf(Date.now());
  const { db } = admin();
  const byDay = FieldPath.documentId();
  const col = db.collection('traffic');
  const [snap, first] = await Promise.all([
    col.where(byDay, '>=', addDays(today, 1 - 2 * n)).get(),
    col.orderBy(byDay).limit(1).get(),
  ]);
  return json(200, {
    today,
    since: first.empty ? null : first.docs[0].id,
    days: Object.fromEntries(snap.docs.map((d) => [d.id, d.data()])),
  });
});

export const config = { path: '/api/traffic' };
