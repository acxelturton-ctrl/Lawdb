// A firm card for the Featured firms strip on the home page (src/routes/home-firms.js). One template, so every card looks the same.
import { PROVINCES } from './firm-page.js';
import { firmPath } from '../lib/firm-handle.js';
import { logoLook, coverStyle, bgStyle } from '../lib/logo-look.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const phone = (p) => { const m = String(p || '').match(/^\+?1?(\d{3})(\d{3})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(p || ''); };
// a picture's address as the home page needs it: from the root of the site (the files are "images/..." or "img/<id>", the owner's uploads)
const src = (p) => { const s = String(p || ''); return !s ? '' : /^(https?:)?\/\//.test(s) || s.startsWith('/') ? s : '/' + s; };

// f: a firm record { slug, handle, name, tags, rating, count, city, province, phone, src (logo), heroImage (cover) }. Every card says "Featured": it is the firm's paid placement, never a ranking.
// A part the firm does not have is left out, not drawn empty: no cover, no logo, no reviews yet (no "0.0 from 0 reviews"), no phone, no practice area.
export function homeFirmCard(f) {
  const href = esc(firmPath(f));
  const cover = src(f.heroImage), logo = src(f.src);
  const tel = f.phone ? '<a class="lc-call" href="tel:' + esc(String(f.phone).replace(/[^+\d]/g, '')) + '">Call now</a>' : '';
  const rated = Number(f.rating) > 0 && Number(f.count) > 0;
  const place = [f.city, PROVINCES[f.province] || f.province].filter(Boolean).join(', ');
  return '<article class="lc"' + (f.first ? ' data-first="1"' : '') + '>' +
    '<a class="lc-media" href="' + href + '" tabindex="-1" aria-hidden="true">' + (cover ? '<img src="' + esc(cover) + '" alt="" loading="lazy"' + (coverStyle(cover) ? ' style="' + coverStyle(cover) + '"' : '') + '>' : '') + '<span class="lc-feat">Featured</span>' +
    (logo ? '<span class="lc-logo"' + bgStyle(logoLook(f)) + '><img src="' + esc(logo) + '" alt="' + esc(f.name) + ' logo" loading="lazy"></span>' : '') + '</a>' +
    '<div class="lc-body">' +
    ((f.tags || [])[0] ? '<span class="lc-cat">' + esc(f.tags[0]) + '</span>' : '') +
    '<h3><a href="' + href + '">' + esc(f.name) + '</a></h3>' +
    (rated ? '<p class="lc-rate"><b>&#9733; ' + Number(f.rating).toFixed(1) + '</b> from ' + Number(f.count).toLocaleString('en-CA') + ' Google ' + (Number(f.count) === 1 ? 'review' : 'reviews') + '</p>' : '') +
    (place ? '<p class="lc-serves">' + esc(place) + '</p>' : '') +
    (f.phone ? '<p class="lc-phone">' + esc(phone(f.phone)) + '</p>' : '') +
    '<div class="lc-btns"><a class="lc-view" href="' + href + '">See profile</a>' + tel + '</div>' +
    '</div></article>';
}
