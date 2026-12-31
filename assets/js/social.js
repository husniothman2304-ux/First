// The owner's social media links (About me, Contact and the bottom of every page).
// Only the account name is stored, in the profile; the link is built from it here.
import { esc, icon } from './ui.js';

export const SOCIALS = [
  { key: 'instagram', label: 'Instagram', url: (n) => `https://www.instagram.com/${n}/`, ok: /^[A-Za-z0-9._]{1,30}$/, host: /(^|\.)instagram\.com$/ },
  { key: 'tiktok', label: 'TikTok', url: (n) => `https://www.tiktok.com/@${n}`, ok: /^[A-Za-z0-9._]{2,24}$/, host: /(^|\.)tiktok\.com$/ },
];
const NOT_NAMES = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'share', 't', 'video', 'tag']);

// Accepts "name", "@name" or a pasted profile link. Returns the name, '' for empty, or null if it isn't one.
export function socialName(key, text) {
  const s = SOCIALS.find((x) => x.key === key);
  let t = String(text || '').trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t) || /^(www\.)?(instagram|tiktok)\.com\//i.test(t)) {
    let u;
    try { u = new URL(/^https?:/i.test(t) ? t : `https://${t}`); } catch { return null; }
    if (!s.host.test(u.hostname)) return null;
    t = u.pathname.split('/')[1] || '';
    if (key === 'tiktok' && !t.startsWith('@')) return null; // a short share link hides the name
    if (NOT_NAMES.has(t.toLowerCase())) return null;
  }
  t = t.replace(/^@/, '');
  return s.ok.test(t) ? t : null;
}

export function socialHTML(p, cls = '') {
  const list = SOCIALS.map((s) => ({ s, name: socialName(s.key, p[s.key]) })).filter((x) => x.name);
  if (!list.length) return '';
  return `<div class="socials ${cls}">${list.map(({ s, name }) => `
    <a class="social" href="${esc(s.url(name))}" target="_blank" rel="noopener me" data-social="${s.key}" aria-label="${s.label}: @${esc(name)}">
      ${icon(s.key)}<span>@${esc(name)}</span></a>`).join('')}</div>`;
}
