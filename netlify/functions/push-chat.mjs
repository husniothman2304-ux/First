// POST /api/push/chat  { threadId }
// Called by a visitor's browser right after they send a chat message.
// The function reads the chat itself, so a caller can't choose what the
// notification says, and each message is notified at most once.
import { handle, json, readJson, admin, sendToOwner, HttpError } from '../lib/push.mjs';

export default handle(async (req) => {
  const { threadId } = await readJson(req);
  if (typeof threadId !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(threadId)) throw new HttpError(400, 'Bad chat id.');

  const { db } = admin();
  const snap = await db.doc(`threads/${threadId}`).get();
  if (!snap.exists) return json(200, { skipped: 'no chat' });
  const t = snap.data();
  const lastAt = t.lastAt && t.lastAt.toMillis ? t.lastAt.toMillis() : 0;
  if (t.lastFrom !== 'guest' || !t.unreadOwner || Date.now() - lastAt > 5 * 60e3) return json(200, { skipped: 'nothing new' });

  // Only once per message.
  const sentRef = db.doc(`push/owner/sent/${threadId}`);
  const fresh = await db.runTransaction(async (tx) => {
    const s = await tx.get(sentRef);
    if (s.exists && s.data().lastAt >= lastAt) return false;
    tx.set(sentRef, { lastAt });
    return true;
  });
  if (!fresh) return json(200, { skipped: 'already sent' });

  // Keychain orders start with a key (keychain-order.js), 3D print requests with a printer (print-request.js).
  // Tapping the notification opens that order or request.
  let order = '';
  const [, sign, kind, page, title] = [['🔑', 'order', 'order', '🔑 New order from'], ['🖨', 'print', 'request', '🖨️ 3D print request from']]
    .map((k) => [String(t.lastText).startsWith(k[0]), ...k]).find(([hit]) => hit) || [];
  if (sign) {
    const last = await db.collection(`threads/${threadId}/msgs`).orderBy('createdAt', 'desc').limit(4).get();
    order = (last.docs.find((d) => new RegExp(`^${kind}-[A-Z0-9]{5,30}$`).test(d.id)) || {}).id || '';
  }

  const r = await sendToOwner({
    title: `${order ? title : '💬'} ${String(t.name || 'Someone').slice(0, 60)}`,
    body: t.lastText || 'New message',
    url: order ? `#/${page}/${threadId}/${order}` : `#/inbox/${threadId}`,
    tag: order || `chat-${threadId}`,
  });
  return json(200, r);
});

export const config = { path: '/api/push/chat' };
