// What stands behind a firm's logo, so it is shown whole with no white frame around it (the owner, 28 December 2026: "fix the logos like we did for .ai"):
//  - a logo with a background of its own fills its badge, and the badge takes that colour;
//  - a light drawing with no background (white letters) goes on charcoal: on white it cannot be seen;
//  - a photograph used as a logo fills the badge;
//  - every other logo stays on white.
// Known from a scan of the pictures (scripts/scan-logos.mjs), by the picture's address, so a firm that gets a new logo never keeps the old one's colour. A logo uploaded after the scan is
// looked at in the browser (logo-fit.js, which has the same list).
import { LOGO_COLORS, COVER_COLORS } from './logo-colors.generated.js';

// the short name of a picture's address in the lists (FNV-1a, 32 bits; the same function is in logo-fit.js)
export function logoKey(address) {
  const s = String(address || '').replace(/^https:\/\/lawdb\.ca(?=\/)/, '').replace(/^\/+/, '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return s ? (h >>> 0).toString(36) : '';
}
const find = (list, address) => { const k = logoKey(address); return k && Object.hasOwn(list, k) ? list[k] : 0; };

export const CHARCOAL = '#2a2a2a';
// { bg: '' or a colour, full: the logo brings that colour itself, photo: it is a photograph }
export function logoLook(f) {
  if (/^#[0-9a-fA-F]{6}$/.test(f?.logoBg || '')) return { bg: f.logoBg, full: true, photo: false }; // saved on the firm: this one wins
  const v = find(LOGO_COLORS, f?.src);
  if (v === 1 || (!v && f?.dark === true)) return { bg: CHARCOAL, full: false, photo: false };
  return v === 2 ? { bg: '', full: false, photo: true } : { bg: v ? `#${v}` : '', full: !!v, photo: false };
}
// A cover picture that is a flat graphic (a logo on one colour) is shown whole on that colour, never cut off like a photo: its colour, or '' for a photo.
export const coverLook = (address) => { const v = find(COVER_COLORS, address); return v ? `#${v}` : ''; };
export const coverStyle = (address) => { const c = coverLook(address); return c ? `object-fit:contain;background:${c};` : ''; }; // the same, as the style of an <img> that fills its box
export const bgStyle = (l) => (l.bg ? ` style="background:${l.bg}"` : '');
