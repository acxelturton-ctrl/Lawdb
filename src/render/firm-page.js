// Renders a firm profile page from a database record: the one page every firm has. Built from the same chunks as the saved copies of the pages
// (see scripts/extract-firm-template.mjs), so a rendered page looks like the originals.
import { payOf, payLabel } from '../lib/pay.js';
import { logoLook, coverStyle, bgStyle } from '../lib/logo-look.js';
import { PROV_NAMES, officeAt, officeList, officeName, officesTitle } from '../lib/offices.js';
import { cleanDetails } from '../lib/details.js';
import { guideHtml } from '../lib/firm-guide.js';
import { lawyersOf, lawyerHasPage, lawyerLead, inPractice } from '../lib/lawyers.js';
import { firmPath } from '../lib/firm-handle.js';
import { firmTitle } from '../lib/seo-titles.js';
import { LAWDB_RATINGS } from '../lib/features.js';
import { considerLawyer } from '../lib/why-consider.js';
import { FIRM_PRICE, LAWYER_PRICE, FIRM_LAWYER_PAGES } from '../lib/plans.js';
import { cleanComments } from '../lib/comments.js';
import { LAW_SOCIETIES, searchLink } from '../lib/verification.js';
import { AVAILABILITY } from '../lib/profile-strength.js';
import * as C from './firm-chunks.generated.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { renderArticlesList } from './blog-cards.js';
import { articlesTabOn } from '../lib/articles.js';
import { jobsTabOn } from '../lib/jobs.js';
import { jobsTabHtml, JOBS_CSS } from './jobs-page.js';
import { profilesBox, hasLinkedIn } from './profiles.js';
import { CITY_HUBS } from './city-hubs.generated.js';
import { PRACTICE } from '../lib/practice.js';
import { linkTags } from '../lib/lawyer-tags.js';

export const PROVINCES = { ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba', SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', PE: 'Prince Edward Island' };
const TZ = { ON: 'America/Toronto', QC: 'America/Toronto', BC: 'America/Vancouver', AB: 'America/Edmonton', MB: 'America/Winnipeg', SK: 'America/Regina', NS: 'America/Halifax', NB: 'America/Moncton', NL: 'America/St_Johns', PE: 'America/Halifax' };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const fill = (tpl, map) => tpl.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
const jsonForHtml = (o) => JSON.stringify(o, null, 2).replace(/</g, '\\u003c');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// Hours come in two shapes in the source data: "08:30" strings, or minutes after midnight (510 = 8:30).
const hm = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return `${String(Math.floor(v / 60) % 24).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
  const [h, m = '00'] = String(v).split(':');
  return `${String(Number(h) || 0).padStart(2, '0')}:${String(Number(m) || 0).padStart(2, '0')}`;
};

// "08:30" -> "8:30 am", "17:00" -> "5 pm"
function t12(hhmm) {
  const [h, m] = hm(hhmm).split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`;
}

export function hoursCard(hours, province) {
  if (!hours || typeof hours !== 'object') return '';
  const rows = DAYS.map((name, i) => {
    const ivs = Array.isArray(hours[String(i + 1)]) ? hours[String(i + 1)] : [];
    if (!ivs.length) return `<li data-d="${i + 1}" data-iv=""><span class="hd">${name}</span><span class="ht closed">Closed</span></li>`;
    const iv = ivs.map(([a, b]) => `${hm(a)}-${hm(b)}`).join(';');
    const label = ivs.map(([a, b]) => `${t12(a)} – ${t12(b)}`).join(', ');
    return `<li data-d="${i + 1}" data-iv="${iv}"><span class="hd">${name}</span><span class="ht">${label}</span></li>`;
  });
  if (!hours || !Object.values(hours).some((v) => Array.isArray(v) && v.length)) return '';
  return fill(C.HOURS_HEAD, { TZ: TZ[province] || 'America/Toronto' }) + '<ul class="hc-list">' + rows.join('') + '</ul>' + C.HOURS_TAIL.replace('Hours as shown on the firm&rsquo;s Google listing.', 'Hours as provided by the firm.');
}

function monogram(f) {
  const ini = esc((f.initials || f.name || '?').slice(0, 3).toUpperCase());
  const col = '#3a3a3a'; // one navy for every monogram (a firm's own colour is not used)
  return `<svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${ini}"><rect width="60" height="60" rx="10.8" fill="${col}"/><text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="24.0" fill="#ffffff" letter-spacing="0.02em">${ini}</text></svg>`;
}

// Image URLs we are willing to put in a page: our own paths, or https.
export const safeUrl = (u) => (typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/?[A-Za-z0-9_\-./]+$/.test(u)) ? u : '');
const localImg = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `../${u}`);

function logoSpan(f) {
  const src = safeUrl(f.src);
  const remote = safeUrl(f.logoUrl);
  const l = logoLook(f);
  if (src) return `<span class="li-logo${l.full ? ' li-logo-full' : l.photo ? ' li-logo-photo' : ''}"${bgStyle(l)}><img src="${esc(localImg(src))}" alt="${esc(f.name)} logo" width="96" height="96"></span>`;
  if (remote) return `<span class="li-logo">${monogram(f)}<img src="${esc(remote)}" alt="${esc(f.name)} logo" width="96" height="96" referrerpolicy="no-referrer" onerror="this.remove()"></span>`;
  return `<span class="li-logo">${monogram(f)}</span>`;
}

// Which part of a picture the banner shows, e.g. "center 25%" (default: the middle).
const coverPos = (p) => (/^(?:center|\d{1,3}%)(?: (?:center|top|bottom|\d{1,3}%))?$/.test(p || '') ? p : 'center');

// The LawDB mark at the top right of the cover (the owner's order, December 2026: it replaces the "Featured on LawDB" text on a Featured firm's profile). Tap or click it and a small
// box says what it stands for: "Featured on LawDB" for a Featured firm, "Verified by LawDB" (a lawyer of the firm was checked against the law society; links to the box) and "Managed by
// the firm" (someone from the firm has an approved LawDB account for it). It is a <details>, so it opens and closes with no script (BADGE_JS only closes it on an outside tap or Escape).
// b: null (no badge) or { featured, managed, verified }.
function statusBadge(b) {
  if (!b || !(b.featured || b.managed || b.verified)) return '';
  const label = b.featured ? 'Featured on LawDB' : b.verified ? 'Verified by LawDB' : 'Managed by the firm';
  const lines = [
    b.featured ? '<p class="bp-line">Featured on LawDB</p>' : '',
    b.verified ? '<p class="bp-line"><a href="#verified" title="A lawyer of the firm was checked against the law society">Verified by LawDB</a></p>' : '',
    b.managed ? '<p class="bp-line" title="This profile is run by the firm itself through its LawDB account">Managed by the firm</p>' : '',
  ].join('');
  const logo = '<img src="/images/logo-badge.svg" alt="" width="30" height="30" decoding="async">'; // solid shapes with a white leaf and a thin white edge, so it is sharp and readable on any photo
  return `<details class="li-badge"><summary title="${label}" aria-label="${label}: tap for details">${logo}</summary><div class="li-badge-pop" role="status">${lines}</div></details>`;
}
const BADGE_JS = "<script>(function(){var d=document.querySelector('details.li-badge');if(!d)return;document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false});document.addEventListener('keydown',function(e){if(e.key==='Escape')d.open=false})})();</script>";
function coverDiv(f, badge = null) {
  const hero = safeUrl(f.heroImage);
  if (hero) return `<div class="li-cover"><img src="${esc(localImg(hero))}" alt="${esc(f.name)}" style="${coverStyle(hero) || `object-position:${coverPos(f.heroPos)};`}">${statusBadge(badge)}</div>`;
  return `<div class="li-cover gen"><span class="li-cover-city">${esc(f.city)}, ${esc(f.province)}</span>${statusBadge(badge)}</div>`;
}

function carouselCard(n) {
  const feat = n.featured ? '<span class="lc-feat">Featured</span>' : '';
  const hero = safeUrl(n.heroImage), src = safeUrl(n.src), remote = safeUrl(n.logoUrl);
  let cover, logo = '';
  if (hero) cover = `<div class="lc-cover"><img src="${esc(localImg(hero))}" alt="" loading="lazy"${coverStyle(hero) ? ` style="${coverStyle(hero)}"` : ''}></div>`;
  else if (src) { const { bg } = logoLook(n); cover = `<div class="lc-cover brand${n.dark ? ' dark' : ''}"${bg ? ` style="background:${bg};border-bottom-color:${bg}"` : ''}><img src="${esc(localImg(src))}" alt="${esc(n.name)} logo" loading="lazy"></div>`; }
  else if (remote) cover = `<div class="lc-cover brand${n.dark ? ' dark' : ''}"><img src="${esc(remote)}" alt="${esc(n.name)} logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></div>`;
  else {
    cover = `<div class="lc-cover gen"><span>${esc(n.city)}</span></div>`;
    logo = `<span class="lc-logo mono">${esc((n.initials || n.name || '?').slice(0, 3).toUpperCase())}</span>`;
  }
  const rate = num(n.rating) > 0 && num(n.count) > 0 ? `<span class="lc-rate"><b>&#9733; ${num(n.rating).toFixed(1)}</b> <i>(${num(n.count)})</i></span>` : '';
  const tags = (n.tags || []).slice(0, 2).map((t) => `<span>${esc(t)}</span>`).join('');
  const call = n.phone ? `<a class="lc-call" href="tel:${esc(n.phone)}">Call</a>` : '';
  return `<article class="lc">${feat}${cover}${logo}<div class="lc-body"><h3><a href="${esc(firmPath(n))}">${esc(n.name)}</a></h3>${rate}<div class="lc-addr">${esc(n.address || '')}</div><div class="lc-tags">${tags}</div><div class="lc-btns">${call}<a class="lc-view" href="${esc(firmPath(n))}">View profile</a></div></div></article>`;
}

function carousel(f, nearby) {
  if (!nearby || !nearby.length) return '';
  return (
    `<section class="lw-car" aria-label="Lawyers in ${esc(f.city)}"><div class="lw-car-head"><h2>Browse other lawyers in ${esc(f.city)}</h2><div class="lw-car-nav"><button type="button" class="lw-prev" aria-label="Previous">&#8249;</button><button type="button" class="lw-next" aria-label="Next">&#8250;</button></div></div><div class="lw-track" tabindex="0">` +
    nearby.map(carouselCard).join('') +
    '</div></section>'
  );
}

function tagline(f) {
  const prov = PROVINCES[f.province] || PROV_NAMES[f.province] || f.province;
  if (!prov) return `${esc((f.tags || []).filter(Boolean).slice(0, 2).join(' and ')) || 'Law'}${(f.tags || []).filter(Boolean).length ? ' lawyers' : ' firm'} in ${esc(f.city)}.`;
  const tags = (f.tags || []).filter(Boolean).slice(0, 2);
  if (!tags.length) return `Law firm serving ${esc(f.city)}, ${esc(prov)}.`;
  return `${esc(tags.join(' and '))} lawyers serving ${esc(f.city)}, ${esc(prov)}.`;
}

// The search-result description is the first sentence of the firm's own written profile when that sentence reads as a summary
// (50 to 160 characters); otherwise the generic line below is used.
export function metaFromAbout(about) {
  // A full stop after St., Ste., Inc., Ltd. and similar abbreviations, or after a single initial ("Jennifer L. MacDonald"), does not end the sentence.
  const first = String(about || '').trim().split(/(?<!\b(?:St|Ste|Mt|Dr|Mr|Mrs|Ms|Inc|Ltd|Co|Corp|No|vs|Prof|[A-Z])\.)(?<=[.!?])\s+(?=[A-Z"“])/)[0] || '';
  return first.length >= 50 && first.length <= 160 && !/[\n<>]/.test(first) ? first : '';
}

function description(f) {
  const prov = PROVINCES[f.province] || f.province;
  const lead = `${f.name} is a law firm in ${f.city}, ${prov}`;
  const rated = num(f.rating) > 0 && num(f.count) > 0;
  return rated
    ? `${lead} with a ${num(f.rating).toFixed(1)}-star Google rating from ${num(f.count)} reviews. Practice areas, address, phone, directions and reviews on LawDB.`
    : `${lead}. Practice areas, address, phone and directions on LawDB.`;
}

const PHOTO_CSS = '<style>.photos{margin:22px 0}.photos h2{font-size:18px;margin:0 0 10px}.photo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.photo-grid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;display:block;background:#f7f1e0}</style>';
const BLOCK_CSS = '<style>.article-photo{width:100%;height:auto;border-radius:6px;margin:12px 0;display:block}</style>';

// A small hand-written block under the description ("From the Firm", "Related reading"): headline, teaser, optional picture, one link.
// It comes from the hand-built page this firm used to have (data/firm-blocks.json); every part is checked before it is shown.
const okLink = (u) => typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/[A-Za-z0-9_\-./]*$/.test(u));
function blockHtml(b) {
  if (!b || typeof b !== 'object' || !b.title || !b.teaser || !okLink(b.href)) return '';
  const img = safeUrl(b.image);
  const ext = /^https:/.test(b.href);
  return `\n    <div class="from-firm"><h2>${esc(String(b.heading || 'From the Firm').slice(0, 60))}</h2><div class="post-title">${esc(String(b.title).slice(0, 220))}</div>` +
    (img ? `<img class="article-photo" src="${esc(localImg(img))}" alt="${esc(String(b.alt || '').slice(0, 200))}" loading="lazy">` : '') +
    `<p class="article-teaser">${esc(String(b.teaser).slice(0, 500))}</p><a class="read-link" href="${esc(b.href)}"${ext ? ' target="_blank" rel="noopener nofollow"' : ''}>${esc(String(b.linkText || 'Read more').slice(0, 120))}</a></div>`;
}

const PRACTICE_CSS = '<style>.pa-wrap{margin-bottom:20px}.pa-wrap h2{font-family:\'Source Serif 4\',serif;font-size:16px;margin:0 0 10px}.pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}.pa-card{display:block;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--brass);border-radius:8px;padding:14px 16px;text-decoration:none;color:var(--ink)}.pa-card:hover{border-color:var(--brass);box-shadow:0 2px 10px rgba(42,42,42,0.08)}.pa-card b{display:block;font-size:15px;margin-bottom:4px}.pa-card span{display:block;font-size:12.5px;color:var(--ink-soft);line-height:1.45}.pa-card em{display:block;font-style:normal;font-size:12.5px;font-weight:700;color:var(--brass-deep);margin-top:8px}.pa-tags{list-style:none;margin:0 0 12px;padding:0;display:flex;flex-wrap:wrap;gap:8px}.pa-tags li{background:#f4ecd8;border:1px solid #e6d4a4;border-radius:999px;padding:6px 14px;font:600 13.5px Inter,system-ui,sans-serif;color:#2a2a2a}</style>';

// The "Practice areas" block, right under the description: the areas the firm practises as pills (its own list, or the categories it is filed under when it
// has none), then cards to the province practice pages for its case types (only pages that exist), with how many firms each page compares.
function practiceHtml(f, cards) {
  const tags = (f.tags || []).filter(Boolean);
  const areas = tags.length ? tags : (f.caseTypes || []).map((t) => (PRACTICE[t] ? PRACTICE[t][1] : '')).filter(Boolean);
  if (!areas.length && !cards.length) return '';
  const prov = PROVINCES[f.province] || f.province;
  const list = areas.length ? `<ul class="pa-tags">${areas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  const grid = cards.length ? `<div class="pa-grid">${cards.map((c) => `<a class="pa-card" href="${esc(c.href)}"><b>${esc(c.label)}</b><span>${c.count} ${c.count === 1 ? 'firm' : 'firms'} listed across ${esc(prov)}, compared by real Google ratings.</span><em>Compare all &rarr;</em></a>`).join('')}</div>` : '';
  return `\n    <div class="pa-wrap"><h2>Practice areas</h2>${list}${grid}</div>`;
}

const TICK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// "Verified by LawDB": what the admin checked, when, and a way to look for yourself: the lawyer's own page on the law society's website, else a directory search, else the
// directory. It never prints the lawyer's name; the law society number is printed only when the firm agreed. It says plainly that it is a check made on a date, not an
// endorsement (see src/lib/verification.js).
const VERIFIED_CSS = '<style>' +
  '.verified{position:relative;margin:24px 0;padding:24px 24px 20px;border:1px solid #e6d4a4;border-top:4px solid #c9a050;border-radius:20px;background:#fff;color:#2a2a2a;box-shadow:0 18px 40px -30px rgba(42,42,42,.4)}' +
  '.vf-head{display:flex;align-items:center;gap:14px;margin:0 0 18px}.vf-badge{flex:none;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:#f4ecd8;border:1.5px solid #c9a050;color:#2a2a2a}.vf-badge svg{width:26px;height:26px}' +
  '.verified h2{margin:0;font-size:22px;line-height:1.2}.verified p.vf-when{display:inline-block;margin:6px 0 0;padding:3px 11px;border-radius:999px;background:#f7f1e0;border:1px solid #ece6d3;color:#5f5f5f;font-size:12.5px;font-weight:600;line-height:1.5}' +
  '.vf-list{margin:0;padding:0;list-style:none;display:grid;gap:12px}.vf-list li{display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:1.5}.vf-tick{flex:none;display:grid;place-items:center;width:24px;height:24px;margin-top:1px;border-radius:50%;background:#c9a050;color:#2a2a2a}.vf-tick svg{width:13px;height:13px}' +
  '.verified p.vf-look{margin:20px 0 0;padding:14px 16px;border-radius:14px;background:#fffdf8;border:1px solid #ece6d3}.vf-lead{display:block;margin:0 0 8px;font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5f5f5f}' +
  '.verified .vf-look a{display:inline-block;max-width:100%;box-sizing:border-box;min-height:44px;padding:10px 16px;border:1.5px solid #c9a050;border-radius:12px;background:#fff;color:#2a2a2a;font-size:14.5px;font-weight:700;line-height:1.35;text-decoration:none}.verified .vf-look a:hover{background:#f4ecd8}.verified .vf-look a::first-letter{text-transform:uppercase}.verified .vf-look a::after{content:"\\2197";margin-left:8px;font-size:16px}' +
  '.verified .vf-look+p:not(.vf-note){margin:14px 0 0;font-size:14.5px;line-height:1.5;color:#3a3a3a}.verified .vf-look+p:not(.vf-note) b{display:inline-block;margin-left:4px;padding:2px 10px;border-radius:8px;background:#f4ecd8;border:1px solid #e6d4a4;color:#2a2a2a;letter-spacing:.04em}' +
  '.verified p.vf-note{margin:16px 0 0;padding-top:14px;border-top:1px solid #ece6d3;font-size:13px;line-height:1.55;color:#5f5f5f}@media(max-width:520px){.verified{padding:20px 18px 18px}.verified h2{font-size:20px}}</style>';
// The link in the Verified box. The lawyer's own page when the address was pasted, else (British Columbia and Québec) a search of the directory for them, else the directory.
function verifyLink(v) {
  const a = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener nofollow">${esc(text)}</a>`;
  if (v.profileUrl) return a(v.profileUrl, `the lawyer\u2019s page on the ${v.society.name}\u2019s website`);
  if (v.searchUrl) return a(v.searchUrl, `search for the lawyer in the ${v.society.name} directory`);
  return a(v.society.directory, `${v.society.name} directory`);
}
function verifiedHtml(v) {
  if (!v) return '';
  let when = v.at;
  try { const d = new Date(`${v.at}T12:00:00Z`); if (!Number.isNaN(d.getTime())) when = d.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { /* keep the plain date */ }
  const items = [
    v.checked.identity && 'The person who manages this profile is who they say they are',
    v.checked.registration && `The lawyer is listed in the ${v.society.name}\u2019s public directory`,
    v.checked.office && 'The office address and phone number match',
  ].filter(Boolean);
  const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/></svg>';
  return `\n    <section class="verified" id="verified" aria-label="Verified by LawDB"><div class="vf-head"><span class="vf-badge" aria-hidden="true">${SHIELD}</span><div><h2>Verified by LawDB</h2><p class="vf-when">Checked in ${esc(when)}</p></div></div>` +
    `<ul class="vf-list">${items.map((i) => `<li><span class="vf-tick" aria-hidden="true">${TICK_SVG}</span><span>${esc(i)}</span></li>`).join('')}</ul>` +
    `<p class="vf-look"><span class="vf-lead">Look for yourself</span>${verifyLink(v)}</p>` +
    (v.number ? `<p class="vf-num">${esc(v.society.name)} number: <b>${esc(v.number)}</b></p>` : '') +
    '<p class="vf-note">This is a check that was made on that date. It is not an endorsement of the firm or its lawyers, and a lawyer\u2019s status can change, so check the directory before you hire anyone.</p></section>';
}
const GLANCE_CSS = '<style>.glance{margin:22px 0}.glance h2{font-size:18px;margin:0 0 10px}.glance dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-size:15px;line-height:1.5}.glance dt{font-weight:700;color:#5f5f5f}.glance dd{margin:0}.glance ul{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px 14px}@media(max-width:520px){.glance dl{grid-template-columns:1fr;gap:2px}.glance dd{margin-bottom:8px}}</style>';
const CHEV_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>';
const OFFICES_CSS = "<style>.offices h1,.offices h2{font:700 18px/1.3 'Inter',system-ui,sans-serif;margin:0;padding:15px 16px 13px;color:#2a2a2a}.offices h1{font-size:20px}.offices .pf-map .firm-map{height:250px;cursor:default}.offices ul{margin:0;padding:0;list-style:none}.offices li,.offices .of-full{border-top:1px solid #ece6d3}.offices .of-row{display:flex;align-items:center;gap:14px;min-height:56px;padding:12px 14px 12px 16px;color:#2a2a2a;text-decoration:none;-webkit-tap-highlight-color:transparent}.offices .of-row:active{background:#f4ecd8}@media(hover:hover){.offices .of-row:hover{background:#fffdf8}.offices .of-row:hover svg{transform:translateX(3px)}}.offices .of-row:focus-visible{outline:2px solid #c9a050;outline-offset:-3px;border-radius:12px}.offices .of-row svg{flex:none;width:20px;height:20px;color:#c9a050;transition:transform .15s}.offices .of-t{flex:1 1 auto;min-width:0}.offices .of-full{min-height:50px;font:600 14.5px/1.35 'Inter',system-ui,sans-serif}.offices .office-name{font:700 15.5px/1.35 'Inter',system-ui,sans-serif;color:#2a2a2a}.offices .of-a{display:block;margin-top:2px;font:400 14px/1.45 'Inter',system-ui,sans-serif;color:#5f5f5f}.offices .of-a span,.offices .pf-addr b span{white-space:nowrap}.offices .of-near{display:inline-block;margin-left:8px;padding:1px 8px;border:1px solid #c9a050;border-radius:999px;font:600 12px/1.5 'Inter',system-ui,sans-serif;color:#2a2a2a;white-space:nowrap;vertical-align:1px}.offices .of-more{border-top:1px solid #ece6d3}.offices .of-more>summary{display:flex;align-items:center;justify-content:center;min-height:48px;font:600 14.5px/1 'Inter',system-ui,sans-serif;color:#2a2a2a;cursor:pointer;list-style:none}.offices .of-more>summary::-webkit-details-marker{display:none}.offices .of-more[open]>summary{display:none}.offices .of-more li:first-child{border-top:0}.offices .pf-pin{width:28px;height:38px}.offices .pf-pin.is-dot{height:28px}.offices .pf-pin b{font-size:12px;padding:3px 8px}.offices .pf-pin.no-label b{display:none}.offices .pf-pin.is-sel b{display:flex}.offices-note{margin:0;padding:12px 16px 14px;border-top:1px solid #ece6d3;font-size:14px;color:#5f5f5f}@media(min-width:700px){.offices h1,.offices h2{padding:16px 20px 14px}.offices .of-row{padding:13px 18px 13px 20px}.offices .pf-map .firm-map{height:290px}.offices-note{padding:12px 20px 14px}}</style>";
const COMMENTS_CSS = `<style>
.cm{position:relative;margin:26px 0;padding:28px 26px 22px;border-radius:22px;overflow:hidden;color:#2a2a2a;background:#fff;border:1px solid #ece6d3;box-shadow:0 18px 40px -30px rgba(42,42,42,.35)}
.cm::before{content:"\\201C";position:absolute;right:18px;top:-30px;font:700 230px/1 Georgia,serif;color:#f4ecd8;pointer-events:none}
.cm-head{position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:20px}
.cm-eyebrow{margin:0 0 6px;font:700 11px/1.2 Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c9a050}
.cm h2{margin:0;font-size:26px;line-height:1.15;color:#2a2a2a}
.cm-ctl{display:none;gap:10px;flex:none}
.cm-ar{width:42px;height:42px;padding:0;border-radius:50%;border:1.5px solid #c9a050;background:#fff;color:#2a2a2a;display:grid;place-items:center;cursor:pointer;transition:background .2s,color .2s}
.cm-ar:hover:not([disabled]){background:#c9a050;color:#2a2a2a}
.cm-ar[disabled]{opacity:.35;cursor:default}
.cm-track{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.cm-track.n2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cm-track.n1{grid-template-columns:minmax(0,1fr)}
.cm-track.n1 blockquote{max-width:46em}
.cm-card{position:relative;margin:0;padding:26px 20px 18px;border-radius:16px;background:#fffdf8;border:1px solid #ece6d3;display:flex;flex-direction:column;gap:14px;transition:transform .25s,border-color .25s}
.cm-card:hover{transform:translateY(-3px);border-color:#c9a050}
.cm-card::before{content:"";position:absolute;left:20px;top:-1px;width:44px;height:3px;border-radius:0 0 3px 3px;background:#c9a050}
.cm-card blockquote{margin:0;font:400 16px/1.6 "Source Serif 4",Georgia,serif;color:#2a2a2a}
.cm-card blockquote::before{content:"\\201C";color:#c9a050;font-size:1.35em;line-height:0;margin-right:3px;vertical-align:-.25em}
.cm-js .cm-card:not(.open) blockquote{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:8;line-clamp:8;overflow:hidden}
.cm-foot{margin-top:auto;display:flex;flex-direction:column;align-items:flex-start;gap:10px}
.cm-more{display:none;padding:0 0 1px;border:0;border-bottom:1px solid #c9a050;background:none;color:#2a2a2a;font:600 13.5px Inter,sans-serif;cursor:pointer}
.cm-js .cm-card.cut .cm-more{display:inline-block}
.cm-more:hover{color:#5f5f5f}
.cm-by{font:600 13px Inter,sans-serif;color:#5f5f5f}
.cm-by::before{content:"\\2014\\00a0"}
.cm-dots{display:none;justify-content:center;gap:8px;margin-top:16px}
.cm-dots button{width:8px;height:8px;padding:0;border:0;border-radius:99px;background:#ece6d3;cursor:pointer;transition:width .3s,background .3s}
.cm-dots button[aria-current="true"]{width:26px;background:#c9a050}
.cm-note{position:relative;margin:18px 0 0;font-size:12.5px;line-height:1.55;color:#5f5f5f}
.cm-note a{color:#2a2a2a;font-weight:600}
.cm-track:focus-visible,.cm-ar:focus-visible,.cm-more:focus-visible,.cm-dots button:focus-visible{outline:2px solid #c9a050;outline-offset:3px}
@media(max-width:760px){
.cm{padding:24px 16px 20px}
.cm h2{font-size:22px}
.cm-ctl{display:flex}
.cm-dots{display:flex}
.cm-track,.cm-track.n2,.cm-track.n1{display:flex;align-items:flex-start;overflow-x:auto;scroll-snap-type:x mandatory;gap:12px;padding:4px 2px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.cm-track::-webkit-scrollbar{display:none}
.cm-card{flex:0 0 88%;scroll-snap-align:center}
.cm-js .cm-card:not(.open) blockquote{-webkit-line-clamp:7;line-clamp:7}
.cm-track.n1 .cm-card{flex-basis:100%}
.cm-card:hover{transform:none}
}
@media(prefers-reduced-motion:reduce){.cm-card,.cm-ar,.cm-dots button{transition:none}}
</style>`;
// The behaviour of the section: "See more" on a comment that is cut short, and on phones the strip (swipe, arrows, dots and arrow keys move the same strip).
// Without JavaScript nothing is cut short and the cards simply show the whole comment.
const COMMENTS_JS = "<script>(function(){var s=document.currentScript.parentNode,t=s.querySelector('.cm-track'),c=t.children,p=s.querySelector('[data-cm=prev]'),n=s.querySelector('[data-cm=next]'),d=s.querySelectorAll('.cm-dots button'),rm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches,q=0;s.classList.add('cm-js');" +
  "function fit(){var k,e,b;for(k=0;k<c.length;k++){e=c[k];if(e.classList.contains('open'))continue;b=e.querySelector('blockquote');e.classList.toggle('cut',b.scrollHeight>b.clientHeight+1)}}" +
  "function at(){var m=t.scrollLeft+t.clientWidth/2,b=0,x=1e9,k,y;for(k=0;k<c.length;k++){y=Math.abs(c[k].offsetLeft+c[k].offsetWidth/2-m);if(y<x){x=y;b=k}}return b}" +
  "function go(i){i=Math.max(0,Math.min(c.length-1,i));t.scrollTo({left:c[i].offsetLeft+c[i].offsetWidth/2-t.clientWidth/2,behavior:rm?'auto':'smooth'})}" +
  "function sync(){q=0;var i=at(),k;for(k=0;k<d.length;k++)d[k].setAttribute('aria-current',k===i?'true':'false');if(p)p.disabled=i===0;if(n)n.disabled=i===c.length-1}" +
  "s.addEventListener('click',function(e){var m=e.target.closest&&e.target.closest('.cm-more');if(!m)return;var card=m.closest('.cm-card'),o=card.classList.toggle('open');m.textContent=o?'See less':'See more';m.setAttribute('aria-expanded',o?'true':'false');if(!o)fit()});" +
  "t.addEventListener('scroll',function(){if(!q)q=requestAnimationFrame(sync)},{passive:true});" +
  "if(p)p.addEventListener('click',function(){go(at()-1)});if(n)n.addEventListener('click',function(){go(at()+1)});" +
  "d.forEach(function(b,k){b.addEventListener('click',function(){go(k)})});" +
  "t.addEventListener('keydown',function(e){if(e.key==='ArrowLeft'){e.preventDefault();go(at()-1)}else if(e.key==='ArrowRight'){e.preventDefault();go(at()+1)}});" +
  "window.addEventListener('resize',function(){fit();sync()});window.addEventListener('load',fit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);fit();sync()})()</script>";
// "What clients say": up to three comments the firm itself publishes on its own website (see src/lib/comments.js), chosen to be about the same length.
// Three cards side by side on a wide screen; a swipeable strip with arrows and dots on a phone. A comment that is longer than a few lines is cut with
// "See more". Only a reviewer's name (first name and last initial) is shown, never a label like "A client"; one link under the section goes to the page the
// firm published them on. A firm whose record says commentsOff shows none. LawDB has not verified the comments, and the section says so.
export function commentsHtml(f) {
  if (f.commentsOff === true) return '';
  const list = cleanComments(f.comments, { website: f.website });
  if (!list) return '';
  const many = list.length > 1;
  const cards = list.map((c, i) => `<figure class="cm-card" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${list.length}"><blockquote>${esc(c.text)}</blockquote><div class="cm-foot"><button type="button" class="cm-more" aria-expanded="false">See more</button>${c.author ? `<figcaption class="cm-by">${esc(c.author)}</figcaption>` : ''}</div></figure>`).join('');
  const arrow = (dir, label, d) => `<button type="button" class="cm-ar" data-cm="${dir}" aria-label="${label}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`;
  const ctl = many ? `<div class="cm-ctl">${arrow('prev', 'Previous comment', 'M15 5l-7 7 7 7')}${arrow('next', 'Next comment', 'M9 5l7 7-7 7')}</div>` : '';
  const dots = many ? `<div class="cm-dots">${list.map((_, i) => `<button type="button" aria-label="Show comment ${i + 1}" aria-current="${i === 0}"></button>`).join('')}</div>` : '';
  return `\n    <section class="cm" aria-labelledby="cmH" aria-roledescription="carousel"><div class="cm-head"><div><p class="cm-eyebrow">Client comments</p><h2 id="cmH">What clients say</h2></div>${ctl}</div><div class="cm-track n${list.length}" tabindex="0" role="group" aria-label="Client comments">${cards}</div>${dots}<p class="cm-note">Shown as the firm published them. LawDB has not verified these comments. <a href="${esc(list[0].url)}" target="_blank" rel="nofollow noopener">Read more on the firm&rsquo;s website &#8599;</a> &middot; Firm owner? <a href="/contact">Ask us to change or remove this</a>.</p>${COMMENTS_JS}</section>`;
}
const IMG_ID = /^[0-9a-f]{24}$/;

// Facts the firm's own website states (see src/lib/details.js): shown as a plain list, never as claims of our own.
function glanceHtml(f) {
  const d = cleanDetails(f.details) || {};
  const row = (label, html) => `<dt>${label}</dt><dd>${html}</dd>`;
  const rows = [
    num(f.rating) > 0 && num(f.count) > 0 ? row('Google rating', `<span><b>${num(f.rating).toFixed(1)}</b> from ${num(f.count)} Google reviews</span>`) : '',
    Object.hasOwn(AVAILABILITY, f.availability) ? row('Availability', esc(AVAILABILITY[f.availability])) : '',
    f.virtual === true ? row('Virtual consultations', 'Available') : '',
    payOf(f.pay).length ? row('Ways to pay', esc(payOf(f.pay).map(payLabel).join(', '))) : '', // only what the firm itself ticked
    d.founded ? row('Founded', String(d.founded)) : '',
    d.lawyers ? row('Lawyers named by the firm', `<ul>${d.lawyers.map((l) => `<li>${esc(l.name)}${l.title ? ` <span style="color:#5f5f5f">(${esc(l.title)})</span>` : ''}</li>`).join('')}</ul>`) : '',
    d.languages ? row('Languages', esc(d.languages.join(', '))) : '',
    d.serving ? row('Places served', esc(d.serving.join(', '))) : '',
    d.areas ? row('Areas of law listed', `<ul>${d.areas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`) : '',
  ].filter(Boolean);
  return rows.length ? `\n    <section class="glance" aria-label="${esc(f.name)} at a glance"><h2>At a glance</h2><dl>${rows.join('')}</dl></section>` : '';
}

// The offices of a firm with more than one, in ONE card in place of the location card (the owner, 25 December 2026: MSPdatabase's list of locations, "come up with a better design", then "remove
// the call and directions buttons and make them all clickable, linking to the office pages"): a map with a pin and the city's name for every office, and under it a row per office with its
// address. Every pin and every row is a link to that office's page. A visitor who already shared their location sees which office is nearest. More than five: the rest are behind "Show N more".
const shortAddress = (a) => esc(a.replace(/,?\s*Canada\s*$/i, '')).replace(/\b([A-Z]\d[A-Z] ?\d[A-Z]\d)$/, '<span>$1</span>'); // no "Canada" at the end, and the postal code is never split over two lines
function officeRows(list) {
  const rows = list.map((o) => `<li data-office="${o.i}"><a class="of-row" href="${esc(o.href)}"><span class="of-t"><span class="office-name">${esc(o.city)}</span>${o.address ? `<span class="of-a">${shortAddress(o.address)}</span>` : ''}</span>${CHEV_SVG}</a></li>`);
  const cut = rows.length > 5 ? 4 : rows.length;
  return `<ul>${rows.slice(0, cut).join('')}</ul>` + (rows.length > cut ? `<details class="of-more"><summary>Show ${rows.length - cut} more offices</summary><ul>${rows.slice(cut).join('')}</ul></details>` : '');
}
function officesHtml(f, all) {
  const list = all.map((o, i) => ({ ...o, i }));
  const note = f.appointmentOnly ? '<p class="offices-note">All offices are by appointment only.</p>' : '';
  return `<section class="pf-loc offices" id="pfOffices" aria-label="Offices of ${esc(f.name)}">\n      <h2>${officesTitle(list)}</h2>${officesMapHtml(f, list)}${officeRows(list)}${note}\n    </section>`;
}

// One office's page, /<handle>/offices/<city>: where it is on the map, its address with directions, and the firm's other offices. Its phone and website are in the profile card above and the bar
// at the bottom, which are filled in for this office (officeFirm). What is known only for the firm as a whole (hours, rating, description) is not repeated as if it were this office's.
function officePageHtml(f, office, all) {
  const others = all.map((o, i) => ({ ...o, i })).filter((o) => o.key !== office.key || o.slug);
  const dir = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(office.address).replace(/%20/g, '+')}`;
  return `<section class="pf-loc offices" aria-label="${esc(officeName(office))} of ${esc(f.name)}">\n      <h1>${esc(officeName(office))}</h1>${officesMapHtml(f, [{ ...office, i: 0, href: '' }])}` +
    `<div class="pf-addr">${C.ICONS.pin}<span><b>${shortAddress(office.address)}</b></span><a class="pf-btn pf-sm pf-dir" href="${esc(dir)}" target="_blank" rel="noopener">Directions</a></div>` +
    `<a class="of-row of-full" href="${esc(firmPath(f))}"><span class="of-t">See the full ${esc(f.name)} profile</span>${CHEV_SVG}</a>\n    </section>\n    ` +
    `<section class="pf-loc offices" id="pfOffices" aria-label="Other offices of ${esc(f.name)}">\n      <h2>${others.length === 1 ? 'Other office' : 'Other offices'}</h2>${officeRows(others)}\n    </section>`;
}
// The firm as this office's page shows it: the office's own place, phone and website; the firm's where the office gave none.
function officeFirm(f, o) {
  return { ...f, city: o.town || o.city, province: o.province || '', region: '', address: o.address, phone: o.phone || f.phone, website: o.website || f.website, lat: o.lat, lng: o.lng, approxCoords: o.approx || undefined, rating: 0, count: 0 };
}

// "199 Bay St #5300, Toronto, ON M5L 1B9" -> street, and postal code, the way schema.org wants them.
function postal(f) {
  const a = String(f.address || '');
  const m = a.match(/^(.*?),\s*([^,]+?),\s*([A-Z]{2})\s+([A-Z]\d[A-Z][ -]?\d[A-Z]\d)\s*$/i);
  const street = m && m[3].toUpperCase() === f.province ? m[1] : a;
  return { '@type': 'PostalAddress', streetAddress: street, addressLocality: f.city, addressRegion: f.province, ...(m && m[3].toUpperCase() === f.province ? { postalCode: m[4].toUpperCase().replace(/^(\w{3})-?(\w{3})$/, '$1 $2') } : {}), addressCountry: 'CA' };
}

// The Location card on a profile, right under the contact card ("Contact <firm>" / Send message): the map (MapLibre, drawn in the same green, Google-style look as the Find page
// map: map-style.js) and under it the address with a Directions link. The owner wanted it like the maps in a chat answer (3 December 2026): this firm as a rating pill with its
// name under it, the nearest few firms as smaller pills, and a card along the bottom with the firm's picture, name, rating, kind of firm and whether it is open now. It is a
// still picture (a thumb scrolling the page never moves it), and one tap anywhere on it opens the firm's city page with the firm selected and zoomed to (?firm=<slug>, which
// the city page already reads). A city with no page of its own sends the tap to the LawDB map (the Find page, which also reads ?firm=<slug>) opened on the firm. The behaviour is in /firm-map.js (tested: scripts/test-profile-map.mjs).
// The site has no Google Maps key, so the map is drawn here. A firm with no usable coordinates (or only approximate ones) still gets the address row.
const KM = (a, b) => {
  const r = (d) => (d * Math.PI) / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
// Where a tap on the map leads: the firm's city page when its city has one; otherwise the LawDB map (the Find page) opened on the firm, so every firm's map leads somewhere.
const FIND_MAP = '/find-lawyers';
const hubOf = (n) => { const ps = PROV_SLUG[n.province], cs = citySlug(n.city); return ps && CITY_HUBS.has(`${ps}/${cs}`) ? `/${ps}/${cs}/` : FIND_MAP; };
const ratingOf = (n) => (num(n.rating) > 0 && num(n.count) > 0 ? Math.round(num(n.rating) * 10) / 10 : 0);
// Opening hours as minutes after midnight per day (1 = Monday ... 7 = Sunday), the shape /firm-map.js reads.
function hoursMinutes(hours) {
  const out = {};
  if (!hours || typeof hours !== 'object') return out;
  for (let d = 1; d <= 7; d++) {
    const rows = (Array.isArray(hours[String(d)]) ? hours[String(d)] : []).map(([a, b]) => {
      const [ah, am] = hm(a).split(':').map(Number), [bh, bm] = hm(b).split(':').map(Number);
      return [ah * 60 + am, bh * 60 + bm];
    }).filter(([a, b]) => b > a);
    if (rows.length) out[d] = rows;
  }
  return out;
}
// The picture in the card: the cover photo, else the logo, else the initials.
function mapCardImg(f) {
  const hero = safeUrl(f.heroImage), src = safeUrl(f.src), remote = safeUrl(f.logoUrl);
  if (hero) return `<span class="pmc-img"><img src="${esc(localImg(hero))}" alt="" width="56" height="56"${coverStyle(hero) ? ` style="${coverStyle(hero)}"` : ''}></span>`;
  if (src) { const l = logoLook(f); return `<span class="pmc-img${l.photo ? '' : ' pmc-logo'}"${bgStyle(l)}><img src="${esc(localImg(src))}" alt="" width="56" height="56"></span>`; }
  const ini = esc((f.initials || f.name || '?').slice(0, 2).toUpperCase());
  // a logo from the firm's own website sits over the initials, so if it does not load the tile is not blank
  if (remote) return `<span class="pmc-img pmc-mono" aria-hidden="true">${ini}<img src="${esc(remote)}" alt="" width="56" height="56" referrerpolicy="no-referrer" onerror="this.remove()"></span>`;
  return `<span class="pmc-img pmc-mono" aria-hidden="true">${ini}</span>`;
}
const SVG_ATTR = 'viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const EXPAND_SVG = `<svg ${SVG_ATTR}><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>`;
const GO_SVG = `<svg ${SVG_ATTR}><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;

function firmMapHtml(f, { hours = null, nearby = [] } = {}) {
  const me = { lat: Number(f.lat), lng: Number(f.lng) };
  const hub = hubOf(f);
  // this firm, then up to six of the nearest others that have a real position, within 6 km (firm-map.js shows the three nearest that fit around this firm, which is always in the middle)
  const near = (nearby || []).filter((n) => n && n.slug !== f.slug && num(n.lat) && num(n.lng) && !n.approxCoords)
    .map((n) => ({ n, d: KM(me, { lat: Number(n.lat), lng: Number(n.lng) }) })).filter((x) => x.d <= 6).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.n);
  const pin = (n, sel) => ({ s: String(n.slug || ''), n: String(n.name || ''), r: ratingOf(n), lat: Number(n.lat), lng: Number(n.lng), h: hubOf(n), ...(n.featured ? { f: 1 } : {}), ...(sel ? { sel: 1 } : {}) });
  // JSON in a script block that is not run: only a closing tag has to be kept out of it
  const data = JSON.stringify({ tz: TZ[f.province] || 'America/Toronto', hours: hoursMinutes(hours), pins: [pin(f, true), ...near.map((n) => pin(n))] }).replace(/</g, '\\u003c');
  const cat = (f.tags || []).filter(Boolean)[0] || (f.caseTypes || []).map((t) => (PRACTICE[t] ? PRACTICE[t][1] : '')).filter(Boolean)[0] || 'Law firm';
  const rated = ratingOf(f);
  const link = (cls, inner, extra = '') => (hub ? `<a class="${cls}" href="${esc(hub)}" data-hub="${esc(hub)}" data-slug="${esc(f.slug)}"${extra}>${inner}</a>` : `<div class="${cls}">${inner}</div>`);
  const card = link('pmc', `${mapCardImg(f)}<span class="pmc-txt"><span class="pmc-name">${esc(f.name)}</span><span class="pmc-sub">${rated ? `<s>&#9733;</s> ${rated.toFixed(1)} &middot; ` : ''}${esc(cat)}</span><span class="pmc-st" id="pfMapSt" hidden><b></b><i></i></span></span>${hub ? `<span class="pmc-go" aria-hidden="true">${GO_SVG}</span>` : ''}`);
  // a labelled button in the corner, so it is clear that the map leads somewhere: the city page with this firm selected
  const cityPage = hub !== FIND_MAP;
  const expand = hub ? link('pmc-expand', `${EXPAND_SVG}<span>${cityPage ? `View on ${esc(f.city)} map` : 'View on the map'}</span>`, ` title="${cityPage ? `Open the ${esc(f.city)} page with ${esc(f.name)} selected` : `Open the LawDB map with ${esc(f.name)} selected`}"`) : '';
  return `<div class="pf-map${hub ? '' : ' no-link'}" id="pfMap">\n      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.css">\n` +
    '      <script src="/map-style.js?v=2" defer></script>\n' +
    `      <div id="firmMap" class="firm-map" role="img" aria-label="Map of ${esc(f.name)} and the firms near it"></div>\n` +
    `      ${expand}${card}\n` +
    `      <script type="application/json" id="pfMapData">${data}</script>\n` +
    '      <script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.js" defer></script>\n' +
    '      <script src="/firm-map.js?v=6" defer></script>\n    </div>';
}

// The map of the offices: the same still map as above, one pin per office with its city under it, each a link to that office's page (firm-map.js, `offices` in the data block).
function officesMapHtml(f, list) {
  const pins = list.map((o, i) => (o.lat ? { i: o.i ?? i, n: String(o.city || ''), h: o.href || '', lat: o.lat, lng: o.lng, ...(o.approx ? { a: 1 } : {}), ...(f.featured ? { f: 1 } : {}) } : null)).filter(Boolean);
  if (!pins.length) return '';
  const data = JSON.stringify({ offices: 1, pins }).replace(/</g, '\\u003c');
  return `<div class="pf-map no-link" id="pfMap">\n      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.css">\n` +
    '      <script src="/map-style.js?v=2" defer></script>\n' +
    `      <div id="firmMap" class="firm-map" role="img" aria-label="Map of the offices of ${esc(f.name)}"></div>\n` +
    `      <script type="application/json" id="pfMapData">${data}</script>\n` +
    '      <script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.js" defer></script>\n' +
    '      <script src="/firm-map.js?v=6" defer></script>\n    </div>';
}

function locationHtml(f, { dir, withMap, hours, nearby, offices = [] }) {
  if (offices.length) return officesHtml(f, offices);
  const addr = f.address ? `<div class="pf-addr">${C.ICONS.pin}<span><b>${esc(f.address)}</b></span><a class="pf-btn pf-sm pf-dir" href="${esc(dir)}" target="_blank" rel="noopener">Directions</a></div>` : '';
  const map = withMap ? firmMapHtml(f, { hours, nearby }) : '';
  if (!map && !addr) return '';
  return `<section class="pf-loc" aria-label="Location of ${esc(f.name)}">\n      ${map}${addr}\n    </section>`;
}

// ---- the page frame, as on MSPdatabase: a breadcrumb above the card, and a "firms you may like" column beside the page on a wide screen ----
const PROV_SLUG = { ON: 'ontario', QC: 'quebec', BC: 'british-columbia', AB: 'alberta', MB: 'manitoba' };
const citySlug = (c) => String(c).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// +14168268610 -> (416) 826-8610 for display; the tel: link keeps the stored number. Anything that is not a plain North American number is shown as stored.
const showPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); const m = d.length === 11 && d[0] === '1' ? d.slice(1) : d; return m.length === 10 ? `(${m.slice(0, 3)}) ${m.slice(3, 6)}-${m.slice(6)}` : String(p || ''); };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const rootImg = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `/${u}`);
const SVG = (inner) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const IC = {
  link: SVG('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  msg: SVG('<path d="M4 5.5h16v11H9.5L5 20.5v-4H4z"/>'),
  out: SVG('<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>'),
};

function breadcrumb(f, prov, extra = []) {
  const ps = PROV_SLUG[f.province];
  const cs = citySlug(f.city);
  const sep = '<span class="sep" aria-hidden="true">&rsaquo;</span>';
  return '<nav class="pf-crumb" aria-label="Breadcrumb">' +
    `<a class="pf-crumb-home" href="/" aria-label="LawDB home"><img src="/images/logo-icon.png" alt="" width="20" height="20"></a>${sep}` +
    (prov ? `<a href="/find-lawyers">Canada</a>${sep}` + (ps ? `<a href="/${ps}/">${esc(prov)}</a>` : `<span>${esc(prov)}</span>`) + sep : '') + // an office outside Canada: only its city
    (ps && CITY_HUBS.has(`${ps}/${cs}`) ? `<a href="/${ps}/${cs}/">${esc(f.city)}</a>` : `<span>${esc(f.city)}</span>`) +
    (extra.length ? sep + `<a href="${esc(firmPath(f))}">${esc(f.name)}</a>` + extra.map(([label, href]) => sep + (href ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span>${esc(label)}</span>`)).join('') : '') +
    '</nav>';
}

// "Firms you may like": three nearby firms with a Follow button. Beside the page on a wide screen; on a phone the "other lawyers" row at the bottom does this job.
function likeAside(nearby) {
  const rows = (nearby || []).slice(0, 3).map((n) => {
    const src = safeUrl(n.src), remote = safeUrl(n.logoUrl);
    const av = src ? `<img src="${esc(rootImg(src))}" alt="" loading="lazy">` : remote ? `<img src="${esc(remote)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : monogram(n);
    const sub = (n.tags || []).filter(Boolean)[0] || 'Law practice';
    return `<div class="pf-like-row"><a class="pf-like-av" href="${esc(firmPath(n))}" tabindex="-1" aria-hidden="true">${av}</a><div class="pf-like-t"><a href="${esc(firmPath(n))}"><b>${esc(n.name)}</b></a><span>${esc(sub)} &middot; ${esc(n.city)}</span><button class="lw-fbtn pf-btn pf-sm" type="button" data-follow="${esc(n.slug)}">+ Follow</button></div></div>`;
  }).join('');
  return rows ? `\n   <aside class="pf-aside" aria-label="Firms you may like"><section class="pf-like"><h2>Firms you may like</h2>${rows}</section></aside>` : '';
}

// Every button that leads to the contact form also opens it, so nobody has to press Send message as well (the owner, 27 December 2026): the header card's Request a consultation, the
// phone bar's Contact (it comes after this script in the page, so the click is listened for on the whole page), and a visitor who arrives at /<firm>#contact from anywhere else (the map's
// Request consultation, a lawyer's page, another tab, a case page, LawDB AI). The button then says Close, as when it is pressed (setOpen in site.js).
// A visitor who arrives from LawDB AI's "Request consultation" button has a short, neutral note about the need put in the message box.
export const CONTACT_JS = "<script>(function(){var d=document,s=d.querySelector('.lead-slim');if(!s)return;function open(){s.classList.add('open');var t=s.querySelector('.ls-toggle');if(t){t.setAttribute('aria-expanded','true');t.textContent='Close';}}function hash(){if(location.hash==='#contact')open();}d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href$=\"#contact\"]');if(a&&a.pathname===location.pathname)open();});window.addEventListener('hashchange',hash);hash();var q=new URLSearchParams(location.search),a=(q.get('ask')||'').slice(0,240),m=s.querySelector('textarea[name=message]');if(a&&m){if(!m.value)m.value=(q.get('lang')==='fr'?'Bonjour, j\\u2019ai trouv\\u00e9 votre cabinet gr\\u00e2ce \\u00e0 LawDB AI. (J\\u2019\\u00e9cris en fran\\u00e7ais.) ':'Hello, I found your firm through LawDB AI. ')+a;open();}})();</script>";


// On a phone a bar comes up at the bottom once the visitor has scrolled past the top of the profile (the logo, the cover, the name and the buttons, which are already in reach until then),
// like bestlawyers.com (the owner, 14 December 2026): the round picture of who the page is about (the firm's logo, or the lawyer's own photo on a lawyer's page), Call and Request a
// consultation. The round picture takes the visitor back to the top. Another tab of the firm sends the button to the contact form on the Overview. With no JavaScript the bar is simply always there.
// the letters of a firm's name when it has none of its own: the first two words that are not "Law", "LLP" and the like (Smith Jones LLP -> SJ)
const nameLetters = (n) => { const w = String(n || '').replace(/[^\p{L} ]/gu, ' ').split(/\s+/).filter((x) => x && !/^(the|and|of|law|llp|lp|pc|inc|ltd)$/i.test(x)); return ((w[0] || String(n || '?'))[0] + ((w[1] || '')[0] || '')).toUpperCase(); };
function stickyAvatar(f, lawyer) {
  const mono = (t) => `<b>${esc(t)}</b>`;
  if (lawyer) return lawyer.photo ? `<img src="${esc(lawyer.photo)}" alt="" width="46" height="46" referrerpolicy="no-referrer" decoding="async">` : mono(initialsOf(lawyer.name));
  const src = safeUrl(f.src), remote = safeUrl(f.logoUrl), ini = (f.initials || nameLetters(f.name)).slice(0, 3).toUpperCase();
  if (src) return `<img src="${esc(localImg(src))}" alt="" width="46" height="46" decoding="async">`;
  if (remote) return mono(ini) + `<img src="${esc(remote)}" alt="" width="46" height="46" referrerpolicy="no-referrer" decoding="async" onerror="this.remove()">`;
  return mono(ini);
}
const STICKY_JS = "<script>(function(){var b=document.querySelector('.pf-sticky'),s=b&&document.querySelector(b.getAttribute('data-watch'));if(!b||!s||!('IntersectionObserver' in window))return;var d=document.body.classList;b.classList.add('sk-js');d.add('sk-bar-js');new IntersectionObserver(function(e){var r=e[0],on=!r.isIntersecting&&r.boundingClientRect.bottom<=0;b.classList.toggle('sk-on',on);d.toggle('sk-bar-on',on);},{threshold:0}).observe(s);var a=b.querySelector('.sk-av');if(a)a.addEventListener('click',function(ev){ev.preventDefault();window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});});})();</script>";
function stickyBar(f, tab, lawyer) {
  const who = lawyer ? lawyer.name : f.name, look = lawyer ? {} : logoLook(f), bg = look.bg || '';
  const av = `<a class="sk-av${lawyer && lawyer.photo ? ' sk-av-photo' : ''}${bg ? ' sk-av-full' : look.photo ? ' sk-av-photo' : ''}"${bg ? ` style="background:${bg}"` : ''} href="#top" aria-label="Back to the top of ${esc(who)}">${stickyAvatar(f, lawyer)}</a>`;
  // The buttons, as on bestlawyers.com (the owner picked these on 14 December 2026): Website, Contact, and the phone number as a link. The lawyer's own website when a lawyer's page has one,
  // else the firm's; a button that has nothing to open is left out.
  const own = lawyer && /^https:\/\/[^\s"'<>]+$/.test(lawyer.site || '') ? lawyer.site : '';
  const site = own || (/^https?:\/\/[^\s"'<>]+$/i.test(f.website || '') ? f.website : '');
  const web = site ? `<a class="sk-web" href="${esc(site)}" target="_blank" rel="${f.featured ? 'noopener sponsored' : 'noopener nofollow'}">Website</a>` : '';
  const ask = tab === 'overview' ? '<a class="sk-msg" href="#contact" data-open-contact>Contact</a>' : `<a class="sk-msg" href="${esc(firmPath(f))}#contact">Contact</a>`;
  const call = f.phone ? `<a class="sk-call" href="tel:${esc(f.phone)}" aria-label="Call ${esc(f.name)}">${C.ICONS.phone}<span>${esc(showPhone(f.phone)).replace('-', '&#8209;')}</span></a>` : ''; // a hyphen that does not break: the number wraps after the area code, not in the middle
  return `<div class="pf-sticky" data-watch="${lawyer ? '.lp-head' : '.pf-card .pf-actions'}">${av}${web}${ask}${call}</div>\n  ${STICKY_JS}\n  `;
}
// ---- the tabs of a firm's profile: Overview (the firm's own address) and Lawyers (/lawyers), and a page for each lawyer with enough to say (/lawyers/<lawyer>) ----
const TABS_CSS = '<style>.pf-tabs{display:flex;gap:4px;margin:0 0 20px;border-bottom:1px solid #ece6d3;overflow-x:auto;scrollbar-width:none}.pf-tabs::-webkit-scrollbar{display:none}.pf-tabs a{flex:none;display:inline-flex;align-items:center;gap:7px;padding:12px 16px;font:600 15px Inter,sans-serif;color:#5f5f5f;text-decoration:none;border-bottom:3px solid transparent;margin-bottom:-1px;white-space:nowrap}.pf-tabs a:hover{color:#2a2a2a}.pf-tabs a[aria-current="page"]{color:#2a2a2a;border-bottom-color:#c9a050}.pf-tabs .n{font:700 12px Inter,sans-serif;background:#f4ecd8;color:#c9a050;border-radius:999px;padding:2px 8px}' +
  '.pf-h1{margin:0 0 8px;font:700 clamp(24px,3vw,32px)/1.15 "Source Serif 4",Georgia,serif;color:#2a2a2a}.pf-lede{margin:0 0 18px;color:#5f5f5f;font-size:15.5px;line-height:1.55}.pf-note{margin:6px 0 24px;font-size:13.5px;line-height:1.5;color:#5f5f5f}.pf-note a{color:#c9a050;font-weight:600}' +
  '.lw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin:0 0 18px}.lw-person{display:flex;gap:14px;align-items:flex-start;background:#fff;border:1px solid #ece6d3;border-radius:14px;padding:14px}.lw-av{flex:none;width:64px;height:64px;border-radius:50%;background:#2a2a2a;color:#e2bd6a;display:grid;place-items:center;font:700 20px "Source Serif 4",Georgia,serif;overflow:hidden}.lw-av img{width:100%;height:100%;object-fit:cover;display:block}.lw-av-lg{width:96px;height:96px;font-size:30px}' +
  '.lw-person b{display:block;font:700 16px/1.25 Inter,sans-serif;color:#2a2a2a}.lw-person b a{color:inherit;text-decoration:none}.lw-person b a:hover{text-decoration:underline;text-decoration-color:#c9a050;text-underline-offset:3px}.lw-person span.t{display:block;margin-top:3px;font:500 13.5px/1.4 Inter,sans-serif;color:#5f5f5f}.lw-person span.f{display:block;margin-top:5px;font:500 12.5px/1.4 Inter,sans-serif;color:#5f5f5f}.lw-person .lw-feat{display:inline-block;margin:0 0 5px;font:700 10.5px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;background:#c9a050;color:#2a2a2a;border-radius:999px;padding:2px 9px}.lw-person .call{display:block;margin-top:6px;font:700 13.5px Inter,sans-serif;color:#2a2a2a;text-decoration:none}.lw-person a.call:hover{color:#c9a050}.lw-person .go{display:inline-block;margin-top:8px;font:700 13px Inter,sans-serif;color:#c9a050;text-decoration:none}' +
  '.pf-lawyers{margin:22px 0}.pf-lawyers h2{font-size:18px;margin:0 0 10px}.pf-lawyers ul{margin:0 0 10px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}.pf-lawyers li a,.pf-lawyers li span{display:inline-block;padding:7px 12px;border:1px solid #ece6d3;border-radius:999px;background:#fff;font:600 14px Inter,sans-serif;color:#2a2a2a;text-decoration:none}.pf-lawyers li a:hover{border-color:#c9a050}.pf-lawyers .all{font:700 14px Inter,sans-serif;color:#c9a050;text-decoration:none}' +
  '.lp-head{display:flex;gap:18px;align-items:center;margin:0 0 16px}.lp-head .pf-h1{margin:0}.lp-head .t{margin:4px 0 0;color:#5f5f5f;font:500 15.5px/1.4 Inter,sans-serif}.lp-facts{margin:18px 0;display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-size:15px;line-height:1.5}.lp-facts dt{font-weight:700;color:#5f5f5f}.lp-facts dd{margin:0}.lp-links{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 22px}.lp-back{margin:0 0 18px}.lp-back a{font:700 14px Inter,sans-serif;color:#c9a050;text-decoration:none}@media(max-width:520px){.lp-facts{grid-template-columns:1fr;gap:2px}.lp-facts dd{margin-bottom:8px}.lp-head{flex-direction:column;align-items:flex-start}}.lc-box{margin:26px 0;background:#fff;border:1px solid #ece6d3;border-radius:18px;overflow:hidden;scroll-margin-top:84px}.lc-bar{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;justify-content:space-between;padding:18px 22px;background:#f7f1e0}.lc-bar h2{margin:0;font:700 20px/1.25 "Source Serif 4",Georgia,serif;color:#2a2a2a}.lc-bar .pf-btn{flex:none}.lc-panel{padding:20px 22px 22px;border-top:1px solid #ece6d3}.lc-panel[hidden]{display:none}.lc-intro{margin:0 0 14px;font:500 14.5px/1.55 Inter,sans-serif;color:#5f5f5f}.lc-status{display:flex;gap:10px;align-items:flex-start;margin:0 0 16px;padding:12px 14px;border:1px solid #ece6d3;border-radius:12px;background:#fffdf8;font:500 13.5px/1.5 Inter,sans-serif;color:#5f5f5f}.lc-status.ok{border-color:#e6d4a4;background:#f7f1e0;color:#3a3a3a}.lc-status i{flex:none;width:10px;height:10px;margin-top:5px;border-radius:50%;background:#bdbdbd}.lc-status.ok i{background:#c9a050}.lc-status b{color:#2a2a2a}.lc-status a,.lc-intro a{color:#c9a050;font-weight:700}.lc-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 12px}.lc-panel label{display:block;font:600 12.5px Inter,sans-serif;color:#5f5f5f}.lc-panel input,.lc-panel select{display:block;width:100%;margin-top:5px;padding:12px;border:1px solid #ece6d3;border-radius:10px;background:#fffdf8;font:500 15px Inter,sans-serif;color:#2a2a2a;box-sizing:border-box}.lc-panel input:focus,.lc-panel select:focus{outline:2px solid #e6d4a4;outline-offset:1px;border-color:#c9a050}.lc-panel .pf-btn{width:100%;justify-content:center}.lc-fine{margin:10px 0 0;font:500 12.5px/1.5 Inter,sans-serif;color:#8c8c8c}.lc-msg{margin:10px 0 0;min-height:1.4em;font:600 14px/1.5 Inter,sans-serif;color:#5f5f5f}.lc-msg.err{color:#2a2a2a}.lc-done{padding:20px 22px;border:1px solid #e6d4a4;border-radius:14px;background:#f7f1e0}.lc-done h3{margin:0 0 8px;font:700 19px/1.25 "Source Serif 4",Georgia,serif;color:#2a2a2a}.lc-done p{margin:0 0 8px;font:500 14.5px/1.55 Inter,sans-serif;color:#3a3a3a}.lc-done p:last-child{margin:0}@media(max-width:560px){.lc-row{grid-template-columns:1fr}.lc-bar{padding:16px}.lc-bar .pf-btn{width:100%;justify-content:center}.lc-panel{padding:18px 16px 20px}}' +
  // "Verified by LawDB" on a lawyer: a small gold tick line on the Lawyers page, and a box on the lawyer's own page
  '.lw-ver{display:flex;align-items:center;gap:6px;margin:3px 0 0;font:600 12.5px/1.3 Inter,sans-serif;color:#2a2a2a}.lw-ver svg{flex:none;width:16px;height:16px;padding:2px;box-sizing:border-box;border-radius:50%;background:#e2bd6a;color:#2a2a2a}' +
  '.lp-bio{margin:0 0 18px}.lp-bio h2{margin:0 0 8px;font:700 20px/1.25 "Source Serif 4",Georgia,serif}.lp-bio p{margin:0 0 12px;font:400 16px/1.7 Inter,sans-serif;color:#3a3a3a}.lp-bio p:last-child{margin-bottom:0}' +
  '.lp-ver{display:flex;gap:14px;align-items:flex-start;margin:0 0 18px;padding:16px 18px;border:1px solid #e6d4a4;border-left:4px solid #c9a050;border-radius:14px;background:#fff}.lp-ver-ic{flex:none;width:34px;height:34px;border-radius:50%;background:#e2bd6a;color:#2a2a2a;display:grid;place-items:center}.lp-ver-ic svg{width:20px;height:20px}' +
  '.lp-ver h2{margin:0 0 4px;font:700 18px/1.25 "Source Serif 4",Georgia,serif}.lp-ver p{margin:0 0 8px;font:400 15px/1.55 Inter,sans-serif;color:#2a2a2a}.lp-ver a{font-weight:600;color:#2a2a2a}.lp-ver .lp-ver-note{margin:8px 0 0;font-size:13px;color:#5f5f5f}</style>';

// first letter of the first name and of the last name ("Martin Y. St-Onge" -> MS, not MY)
const initialsOf = (n) => { const w = String(n).split(/\s+/).filter((x) => /^\p{Lu}/u.test(x)); return ((w[0] || '')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
function lawyerAvatar(l, big) {
  return `<span class="lw-av${big ? ' lw-av-lg' : ''}">${l.photo ? `<img src="${esc(l.photo)}" alt="${esc(l.name)}" loading="lazy" referrerpolicy="no-referrer" width="96" height="96">` : esc(initialsOf(l.name))}</span>`;
}
const joinAnd = (a) => a.join(', ').replace(/, ([^,]*)$/, ' and $1');

// The pages of a firm's profile: the Overview first, then each page the firm has (Lawyers, Articles; the Jobs page shows only while the firm has a live job). The bar shows only
// when there is more than one. Each tab is a plain link to its own page.
function profileTabs(f, lw, articles, jobs = []) {
  const base = firmPath(f);
  return [
    { k: 'overview', label: 'Overview', href: base },
    ...(lw.length ? [{ k: 'lawyers', label: 'Lawyers', n: lw.length, href: `${base}/lawyers` }] : []),
    ...(articlesTabOn(articles) ? [{ k: 'articles', label: 'Articles', n: articles.length, href: `${base}/articles` }] : []),
    ...(jobsTabOn(jobs) ? [{ k: 'jobs', label: 'Jobs', n: jobs.length, href: `${base}/jobs` }] : []),
  ];
}
function tabsHtml(f, tabs, tab) {
  if (tabs.length < 2) return '';
  const here = tab === 'lawyer' ? 'lawyers' : tab; // a lawyer's own page is under the Lawyers tab
  return `<nav class="pf-tabs" aria-label="${esc(f.name)} sections">${tabs.map((t) => `<a href="${esc(t.href)}"${t.k === here ? ' aria-current="page"' : ''}>${esc(t.label)}${t.n ? ` <span class="n">${t.n}</span>` : ''}</a>`).join('')}</nav>`;
}

// On the Overview: the lawyers by name, linking to the Lawyers page and to each lawyer's own page.
function lawyersTeaser(f, lw) {
  if (!lw.length) return '';
  const shown = lw.slice(0, 8).map((l) => `<li>${lawyerHasPage(l) ? `<a href="/${esc(l.addr)}">${esc(l.name)}</a>` : `<span>${esc(l.name)}</span>`}</li>`).join('');
  return `\n    <section class="pf-lawyers" aria-label="Lawyers at ${esc(f.name)}"><h2>Lawyers at ${esc(f.name)}</h2><ul>${shown}</ul><a class="all" href="${esc(firmPath(f, 'lawyers'))}">${lw.length > 8 ? `See all ${lw.length} lawyers` : 'See the lawyers page'} &rarr;</a></section>`;
}

// "Verified by LawDB" on a lawyer's own page: what LawDB checked, when, and a link to look for yourself on the society's public directory. It says what it is not, like the firm's box does.
function lawyerVerifiedHtml(l) {
  const v = l.verified, soc = v && Object.prototype.hasOwnProperty.call(LAW_SOCIETIES, v.society) ? LAW_SOCIETIES[v.society] : null;
  if (!soc) return '';
  let when = v.at;
  try { const d = new Date(`${v.at}T12:00:00Z`); if (!Number.isNaN(d.getTime())) when = d.toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { /* keep the plain date */ }
  const look = searchLink(v.society, l.name) || soc.directory;
  return `\n    <section class="lp-ver" id="verified" aria-label="Verified by LawDB"><span class="lp-ver-ic" aria-hidden="true">${TICK_SVG}</span><div><h2>This lawyer is verified by LawDB</h2><p>On ${esc(when)}, LawDB checked that ${esc(l.name)} is listed in the ${esc(soc.name)}\u2019s public directory.</p><p><a href="${esc(look)}" target="_blank" rel="noopener nofollow">Look ${esc(l.name.split(' ')[0])} up yourself in the directory</a></p><p class="lp-ver-note">A check made on that date. It is not an endorsement, and it does not say the lawyer is in good standing today.</p></div></section>`;
}

// What the page says about where the facts come from: the firm confirmed them, or they were read from its own website. Neither is checked with the law society, except for the lawyers marked Verified by LawDB.
function lawyerNote(list) {
  const tell = 'Something to correct or remove? <a href="/contact">Tell us</a>.';
  const nv = list.filter((x) => x.verified).length;
  if (nv) return `${nv === list.length ? 'Every lawyer here is' : nv === 1 ? 'One lawyer here is' : `${nv} lawyers here are`} verified by LawDB: we checked ${nv === 1 ? 'them' : 'each of them'} in the law society\u2019s public directory on the date shown on ${nv === 1 ? 'their' : 'each'} page. The other details are ${list.some((x) => x.confirmed) ? 'confirmed by the firm or ' : ''}taken from the firm\u2019s own website. ${tell}`;
  if (list.length && list.every((x) => x.confirmed)) return `Confirmed by the firm and not checked with the law society. ${tell}`;
  if (list.some((x) => x.confirmed)) return `Some details were confirmed by the firm; the rest are taken from its own website. None is checked with the law society. ${tell}`;
  return `Taken from the firm's own website and not checked with the law society. ${tell}`;
}

// "Things to consider" on a lawyer's page (src/lib/why-consider.js): the lawyer's background, each fact once and only when we have it; no section when there is nothing to say.
function considerHtml(l) {
  const { facts, achievements } = considerLawyer(l);
  if (!facts.length && !achievements.length) return '';
  const title = `Things to consider about ${l.name}`;
  return `\n    <section class="pf-why" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${facts.length ? `<ul>${facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${achievements.length ? `<h3>Awards and achievements</h3><ul>${achievements.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>`;
}
const callLink = (l, cls) => (l.phone ? `<a class="${cls}" href="tel:${esc(l.phone)}">Call ${esc(showPhone(l.phone))}</a>` : '');

function lawyersTabHtml(f, lw, prov) {
  const cards = lw.map((l) => {
    const has = lawyerHasPage(l);
    const p = inPractice(l.callYear);
    const facts = [p ? (p.years >= 2 ? `${p.years} years in practice` : `In practice ${p.text}`) : '', l.languages ? joinAnd(l.languages) : ''].filter(Boolean).join(' · ');
    return `<li class="lw-person">${lawyerAvatar(l)}<div>${l.featured ? '<span class="lw-feat">Featured</span>' : ''}<b>${has ? `<a href="/${esc(l.addr)}">${esc(l.name)}</a>` : esc(l.name)}</b>${l.verified ? `<span class="lw-ver">${TICK_SVG}Verified by LawDB</span>` : ''}${l.title ? `<span class="t">${esc(l.title)}</span>` : ''}${facts ? `<span class="f">${esc(facts)}</span>` : ''}${callLink(l, 'call')}${has ? `<a class="go" href="/${esc(l.addr)}">View profile &rarr;</a>` : ''}</div></li>`;
  }).join('');
  // no lead sentence: the heading, the tab's count and the firm's own page already say who the lawyers are and what the firm does
  return `\n    <h1 class="pf-h1">Lawyers at ${esc(f.name)}</h1>\n    <ul class="lw-grid" style="list-style:none;padding:0">${cards}</ul>${claimHtml(f, lw)}\n    <p class="pf-note">${lawyerNote(lw)}</p>`;
}

// "Are you a lawyer at ...?": one heading and one button under the lawyers, and nothing else on the page (a block of the same sentences on every firm's page would be
// repeated text for search engines). The form is built by /lawyer-claim.js when the button is pressed, from the data on the section: the firm, its lawyers (for the "which
// lawyer are you?" list), whether it is Featured and the two prices. Without JavaScript the button is a link to the lawyers section of For Law Firms. The request goes to
// the admin (form "lawyer-claim"), who checks the person against the law society before anything changes.
function claimHtml(f, lw) {
  const data = esc(JSON.stringify(lw.map((l) => [l.slug, l.name])));
  return `\n    <section class="lc-box" id="claim-lawyer" data-claim-box data-firm="${esc(f.slug)}" data-firm-name="${esc(f.name)}" data-featured="${f.featured ? 1 : 0}" data-firm-price="${FIRM_PRICE}" data-lawyer-price="${LAWYER_PRICE}" data-firm-pages="${FIRM_LAWYER_PAGES}" data-lawyers="${data}"><div class="lc-bar"><h2>Are you a lawyer at ${esc(f.name)}?</h2><a class="pf-btn pf-primary" href="/for-firms#lawyers" data-claim-open aria-expanded="false" aria-controls="lc-panel">Claim your listing</a></div><div class="lc-panel" id="lc-panel" hidden></div><script src="/lawyer-claim.js" defer></script></section>`;
}

function articlesPageHtml(f, articles, prov) {
  return `\n    <h1 class="pf-h1">Articles by ${esc(f.name)}</h1>\n    <p class="pf-lede">${articles.length} recent articles by ${esc(f.name)}, a firm in ${esc(f.city)}, ${esc(prov)}. Each shows the headline and a short preview the firm published; the full article is on ${esc(f.name)}'s own website.</p>\n    ${renderArticlesList({ firmName: f.name, articles })}\n    <p class="pf-note">The articles belong to ${esc(f.name)}. LawDB shows the headline and a short preview and links to the firm's own page. This is general information, not legal advice.</p>`;
}

// The Jobs page: the firm's live jobs, each linking to its own page (where the firm's way to apply is). Only while there is at least one (see jobsTabOn).
function jobsPageHtml(f, jobs, prov) {
  return `\n    <h1 class="pf-h1">Jobs at ${esc(f.name)}</h1>\n    <p class="pf-lede">${jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`} at ${esc(f.name)}, a firm in ${esc(f.city)}, ${esc(prov)}. Each opens on its own page, with how to apply. <a href="/jobs">See jobs at other firms</a>.</p>\n    ${jobsTabHtml(jobs)}`;
}

// The description the firm (or the admin) wrote for the lawyer (src/lib/lawyers.js cleanBio): plain text, paragraphs split on blank lines, escaped.
const bioHtml = (l) => (l.bio ? `\n    <section class="lp-bio" aria-label="About ${esc(l.name)}"><h2>About ${esc(l.name)}</h2>${l.bio.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</section>` : '');
function lawyerPageHtml(f, lw, l, prov) {
  const others = lw.filter((x) => x.slug !== l.slug).slice(0, 6).map((x) => `<li>${lawyerHasPage(x) ? `<a href="/${esc(x.addr)}">${esc(x.name)}</a>` : `<span>${esc(x.name)}</span>`}</li>`).join('');
  const links = callLink(l, 'pf-btn') + (l.linkedin ? `<a class="pf-btn" href="${esc(l.linkedin)}" target="_blank" rel="noopener nofollow">LinkedIn</a>` : '') + (l.site ? `<a class="pf-btn" href="${esc(l.site)}" target="_blank" rel="noopener nofollow">On the firm's website</a>` : '') + `<a class="pf-btn pf-primary" href="/firms/${esc(f.slug)}#contact">Request a consultation</a>`;
  // The heading already says who the lawyer is and where they work, so the page does not say it again: what follows is only what is not already on the page.
  return `\n    <p class="lp-back"><a href="${esc(firmPath(f, 'lawyers'))}">&larr; All lawyers at ${esc(f.name)}</a></p>\n    <div class="lp-head">${lawyerAvatar(l, true)}<div><h1 class="pf-h1">${esc(l.name)}</h1>${l.title ? `<p class="t">${esc(l.title)} at <a href="${esc(firmPath(f))}" style="color:inherit">${esc(f.name)}</a>, ${esc(f.city)}, ${esc(prov)}</p>` : ''}</div></div>${bioHtml(l)}${lawyerVerifiedHtml(l)}${considerHtml(l)}\n    <div class="lp-links">${links}</div>\n    ${others ? `<section class="pf-lawyers" aria-label="More lawyers at ${esc(f.name)}"><h2>More lawyers at ${esc(f.name)}</h2><ul>${others}</ul><a class="all" href="${esc(firmPath(f, 'lawyers'))}">See all lawyers &rarr;</a></section>` : ''}\n    <p class="pf-note">${lawyerNote([l])}</p>`;
}

export function renderFirmPage({ firm: f, hours, images = [], articles = [], jobs = [], nearby = [], locations = [], origin = 'https://lawdb.ca', stats = null, verified = null, view = null, managed = false }) {
  // One office's page (/<handle>/offices/<city>): from here on the page is about that office's place, phone and website. An office the firm does not have has no page.
  const allOffices = officeList(f, locations);
  const office = view && view.tab === 'office' ? officeAt(f, locations, view.office) : null;
  if (view && view.tab === 'office' && !office) return null;
  if (office) f = officeFirm(f, office);
  const prov = PROVINCES[f.province] || PROV_NAMES[f.province] || f.province;
  const customCover = /^img\/[0-9a-f]{24}$/.test(f.heroImage || '');
  const ogImage = customCover ? `${origin}/${f.heroImage}` : `${origin}/images/og-lawdb.jpg`;
  // Which page of the profile: the Overview, the Lawyers page, or one lawyer's page. null when that page has nothing to show (the route answers 404, never an empty page).
  const lw = lawyersOf(f).map((l) => ({ ...l, addr: (view && view.lawyerAddr && view.lawyerAddr[l.slug]) || l.slug.replace(/-/g, '') })); // addr: the lawyer's own page is /<addr>
  const tabs = profileTabs(f, lw, articles, jobs);
  const tab = view && view.tab === 'lawyers' ? 'lawyers' : view && view.tab === 'lawyer' ? 'lawyer' : view && view.tab === 'articles' ? 'articles' : view && view.tab === 'jobs' ? 'jobs' : office ? 'office' : 'overview';
  const lawyer = tab === 'lawyer' ? lw.find((x) => x.slug === view.lawyer) : null;
  if ((tab === 'lawyers' && !lw.length) || (tab === 'lawyer' && !(lawyer && lawyerHasPage(lawyer))) || (tab === 'articles' && !articlesTabOn(articles)) || (tab === 'jobs' && !jobsTabOn(jobs))) return null;
  const base = `${origin}${firmPath(f)}`;
  const url = tab === 'overview' ? base : tab === 'lawyers' ? `${base}/lawyers` : tab === 'articles' ? `${base}/articles` : tab === 'jobs' ? `${base}/jobs` : tab === 'office' ? `${origin}${office.href}` : `${origin}/${lawyer.addr}`;
  const about = typeof f.about === 'string' ? f.about.trim() : '';
  // @tags of lawyers in the description (src/lib/lawyer-tags.js): the page shows each lawyer's name, linked to their page when they have one; search descriptions and structured data get plain names
  const tagLawyers = lw.map((l) => ({ slug: l.slug, addr: l.addr, name: l.name, hasPage: lawyerHasPage(l) }));
  const aboutPlain = linkTags(about, tagLawyers);
  // The search result shows about 155 characters: as many names as fit, then "and N more".
  const lawyersDesc = () => {
    const where = `${f.name} in ${f.city}, ${PROVINCES[f.province] || f.province}`;
    if (lw.length === 1) return `${lw[0].name}${lw[0].title ? `, ${lw[0].title}` : ''}, at ${where}. Role and years in practice on LawDB.`.slice(0, 160);
    const build = (k) => `${lw.length} lawyers at ${where}: ${joinAnd(lw.slice(0, k).map((l) => l.name))}${lw.length > k ? ` and ${lw.length - k} more` : ''}. Titles and details on LawDB.`;
    let k = Math.min(4, lw.length);
    while (k > 1 && build(k).length > 158) k--;
    const d = build(k);
    return d.length <= 160 ? d : `The ${lw.length} lawyers at ${where}, with their titles and details, on LawDB.`.slice(0, 160);
  };
  // the longest of these that fits a search result
  const lawyerDesc = () => {
    const prov = PROVINCES[f.province] || f.province;
    // the first paragraph of the lawyer's description, as much of it as fits (whole sentences when it can)
    const para = (lawyer.bio || '').split(/\n{2,}/)[0].replace(/\s+/g, ' ').trim();
    const fromBio = !para ? '' : para.length <= 160 ? para : ((para.slice(0, 160).match(/^.*[.!?](?=\s|$)/) || [''])[0].length >= 80 ? para.slice(0, 160).match(/^.*[.!?](?=\s|$)/)[0] : para.slice(0, 157).replace(/\s+\S*$/, '') + '\u2026');
    const tries = [...(fromBio ? [fromBio] : []), `${lawyerLead(lawyer, f, prov)} See the profile on LawDB.`, lawyerLead(lawyer, f, prov), `${lawyer.name}${lawyer.title ? `, ${lawyer.title}` : ''} at ${f.name} in ${f.city}, ${prov}.`, `${lawyer.name} at ${f.name} in ${f.city}, ${prov}.`];
    return tries.find((d) => d.length <= 160) || tries[tries.length - 1].slice(0, 160);
  };
  // as many headlines as fit in a search result, then fewer
  const articlesDesc = () => {
    const where = `${f.name} in ${f.city}, ${PROVINCES[f.province] || f.province}`;
    const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '\u2026' : t);
    const stop = (t) => (/[.!?\u2026]$/.test(t) ? t : t + '.'); // a headline that ends in ? or ! needs no full stop after it
    const heads = articles.slice(0, 2).map((a) => cut(a.title, 55));
    const tries = [`${articles.length} recent articles by ${where}: ${heads.map((h, i) => (i < heads.length - 1 ? h.replace(/[.!?]$/, '') : h)).join('; ')}`, `${articles.length} recent articles by ${where}: ${heads[0]}`, `Recent articles by ${where}`].map((d) => `${stop(d)} Previews on LawDB.`);
    return tries.find((d) => d.length <= 160) || tries[2].slice(0, 160);
  };
  const jobsDesc = () => {
    const where = `${f.name} in ${f.city}, ${PROVINCES[f.province] || f.province}`;
    const names = jobs.slice(0, 2).map((j) => j.title.length > 50 ? j.title.slice(0, 49).trimEnd() + '\u2026' : j.title);
    const tries = [`${jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`} at ${where}: ${names.join('; ')}. Apply on the firm's site.`, `${jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`} at ${where}. Apply on the firm's site.`, `Jobs at ${where}.`];
    return tries.find((d) => d.length <= 160) || tries[2].slice(0, 160);
  };
  const officeDesc = () => {
    const who = `The ${officeName(office)} of ${f.name}`;
    const tries = [`${who}: ${office.address}.${office.phone ? ` Phone ${showPhone(office.phone)}.` : ''} Map, directions and the firm's other offices on LawDB.`, `${who}: ${office.address}. Map and directions on LawDB.`, `${who}. Map and directions on LawDB.`];
    return tries.find((d) => d.length <= 160) || tries[2].slice(0, 160);
  };
  const desc = tab === 'office' ? officeDesc() : tab === 'overview' ? metaFromAbout(aboutPlain) || description(f) : tab === 'lawyers' ? lawyersDesc() : tab === 'articles' ? articlesDesc() : tab === 'jobs' ? jobsDesc() : lawyerDesc();
  const title = tab === 'office' ? `${esc(f.name)} \u2013 ${esc(officeName(office))} | LawDB` : tab === 'overview' ? esc(firmTitle(f)) : tab === 'lawyers' ? `${esc(f.name)} \u2013 Lawyers in ${esc(f.city)} | LawDB` : tab === 'articles' ? `${esc(f.name)} \u2013 Articles from ${esc(f.city)} | LawDB` : tab === 'jobs' ? `${esc(f.name)} \u2013 Jobs in ${esc(f.city)} | LawDB` : `${esc(lawyer.name)}${lawyer.title ? ` \u2013 ${esc(lawyer.title)}` : ''} at ${esc(f.name)} | LawDB`;
  const website = /^https?:\/\/[^\s"'<>]+$/i.test(f.website || '') ? f.website : '';
  const dir = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(f.address || `${f.name} ${f.city}`).replace(/%20/g, '+')}`;

  const glance = cleanDetails(f.details);
  // The same trail as the visible breadcrumb (Canada, province, city when it has a page, the firm), so search engines can show it under the result.
  const ps = PROV_SLUG[f.province], cs = citySlug(f.city);
  const trail = [['LawDB', `${origin}/`], ['Canada', `${origin}/find-lawyers`], ...(ps ? [[prov, `${origin}/${ps}/`]] : []), ...(ps && CITY_HUBS.has(`${ps}/${cs}`) ? [[f.city, `${origin}/${ps}/${cs}/`]] : []), [f.name, base], ...(tab === 'lawyers' || tab === 'lawyer' ? [['Lawyers', `${base}/lawyers`]] : tab === 'articles' ? [['Articles', `${base}/articles`]] : tab === 'jobs' ? [['Jobs', `${base}/jobs`]] : tab === 'office' ? [[officeName(office), url]] : []), ...(tab === 'lawyer' ? [[lawyer.name, url]] : [])];
  const crumbLd = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  // No aggregateRating here on purpose: the rating on the page is Google's, collected on Google, and Google's structured data rules say ratings that are
  // marked up must come from the site itself (a business's own reviews of itself are not eligible either). The visible Google rating stays, named as Google's.
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'LegalService',
    name: f.name,
    description: tab === 'office' ? desc : aboutPlain || desc,
    address: tab === 'office' && !f.province ? f.address : postal(f),
    ...(f.phone ? { telephone: f.phone } : {}),
    ...(num(f.lat) && num(f.lng) && !f.approxCoords ? { geo: { '@type': 'GeoCoordinates', latitude: f.lat, longitude: f.lng } } : {}),
    url: tab === 'office' ? url : base,
    ...(tab === 'office' ? { parentOrganization: { '@type': 'LegalService', name: f.name, url: base } } : {}),
    ...(customCover ? { image: ogImage } : {}),
    ...(tab === 'lawyers' ? { employee: lw.map((l) => ({ '@type': 'Person', name: l.name, ...(l.title ? { jobTitle: l.title } : {}), ...(lawyerHasPage(l) ? { url: `${origin}/${l.addr}` } : {}) })) } : {}),
    ...(website ? { sameAs: [website] } : {}),
    ...(glance && tab !== 'office' ? { ...(glance.founded ? { foundingDate: String(glance.founded) } : {}), ...(glance.languages ? { knowsLanguage: glance.languages } : {}), ...(glance.serving ? { areaServed: glance.serving } : {}) } : {}),
  };

  // The Articles page is a list of the firm's articles (their LawDB story pages)
  const collectionLd = tab === 'articles' ? {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: `Articles by ${f.name}`, url,
    about: { '@type': 'LegalService', name: f.name, url: base },
    mainEntity: { '@type': 'ItemList', itemListElement: articles.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origin}${a.storyHref}`, name: a.title })) },
  } : null;
  const personLd = tab === 'lawyer' ? {
    '@context': 'https://schema.org', '@type': 'Person', name: lawyer.name, ...(lawyer.title ? { jobTitle: lawyer.title } : {}), url,
    worksFor: { '@type': 'LegalService', name: f.name, url: base },
    ...([lawyer.linkedin, lawyer.site].filter(Boolean).length ? { sameAs: [lawyer.linkedin, lawyer.site].filter(Boolean) } : {}),
    ...(lawyer.bio ? { description: lawyer.bio.replace(/\s*\n+\s*/g, ' ') } : {}),
    ...(lawyer.languages ? { knowsLanguage: lawyer.languages } : {}), ...(lawyer.photo ? { image: lawyer.photo.startsWith('/') ? origin + lawyer.photo : lawyer.photo } : {}),
  } : null;

  // Buttons, as on lawdb.ai: Request a consultation (the main one, opens the contact form), the phone number, Book a call (the Worker puts it in the slot) and Follow.
  // The website is in the icon row and Directions is on the location card.
  const actions =
    '<div class="li-actions pf-actions">' +
    `<a class="pf-btn pf-primary" href="${tab === 'overview' ? '#contact' : `${esc(firmPath(f))}#contact`}"${tab === 'overview' ? ' data-open-contact' : ''}>${IC.msg}<span>Request a consultation</span></a>` +
    (f.phone ? `<a class="pf-btn" href="tel:${esc(f.phone)}">${C.ICONS.phone}<span>${esc(showPhone(f.phone))}</span></a>` : '') +
    '<span class="pf-slot" data-slot="book"></span>' +
    `<button class="lw-fbtn pf-btn pf-follow" type="button" data-follow="${esc(f.slug)}">+ Follow</button>` +
    '</div>';

  const planLine = f.featured
    ? ''
    : '<p class="li-meta pf-plan">Basic listing &middot; <a href="/list-your-firm">Own this firm? Get featured</a></p>';

  // The icon row up top is only where the firm is and its website (the Google rating, availability and virtual consultations live in "At a glance"; the follow button is in the actions below, and no follower count is shown anywhere).
  const meta =
    `<div class="pf-meta"><span class="pf-mi">${C.ICONS.pin}${prov ? `${esc(f.city)}, ${esc(prov)}, Canada` : esc(f.city)}</span>` +
    (website ? `<a class="pf-mi" href="${esc(website)}" target="_blank" rel="${f.featured ? 'noopener sponsored' : 'noopener nofollow'}">${IC.link}${esc(hostOf(website))}</a>` : '') +
    // The LawDB member rating, apart from the Google one: the Worker's script (follow.js) fills in the average and count, or invites the first rating. Hidden for now (src/lib/features.js).
    (LAWDB_RATINGS ? `<a class="pf-mi pf-lrate" href="#rate" data-lawdb-rating="${esc(f.slug)}">${C.ICONS.star}<span>Rate this firm on LawDB</span></a>` : '') +
    '</div>';

  const card =
    `<section class="li-card pf-card" aria-label="${esc(f.name)} profile">\n      ${coverDiv(f, { featured: !!f.featured, managed: !!managed, verified: !!verified })}\n      <div class="li-body">\n        ${logoSpan(f)}\n` +
    `        <${tab === 'overview' ? 'h1' : 'p'} class="li-name">${esc(f.name)}${f.featured ? ' ' + C.TICK : ''}</${tab === 'overview' ? 'h1' : 'p'}>\n        <p class="pf-handle">@${esc(f.handle || f.slug)}</p>\n        <p class="li-tag">${tagline(f)}</p>\n` +
    `        ${meta}\n        ${actions}${planLine ? '\n        ' + planLine : ''}\n      </div>\n    </section>${f.featured || managed || verified ? BADGE_JS : ''}`;

  const aboutHtml = about ? `\n    <div class="article">${linkTags(about, tagLawyers, { html: true, esc }).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>')}</div>` : '';
  // The Profiles box (the firm's social icons) sits right under the description; a firm without one still has it where the description would be.
  const profilesHtml = profilesBox(f.social, f.name);
  // A picture that does not suit the cover goes under the description, like a bio or blog picture.
  const bio = safeUrl(f.bioImage);
  const bioHtml = bio ? `\n    <figure style="margin:0 0 18px;"><img src="${esc(localImg(bio))}" alt="${esc(f.name)}, ${esc(f.city)}" loading="lazy" style="display:block;width:100%;max-width:520px;height:auto;border-radius:12px;"></figure>` : '';
  const photoTags = images.filter((i) => IMG_ID.test(i.id)).map((i) => `<img src="/img/${i.id}" alt="${esc(i.alt || `${f.name} photo`)}" loading="lazy" width="320" height="240">`);
  const photosHtml = photoTags.length ? `\n    <div class="photos"><h2>Photos</h2><div class="photo-grid">${photoTags.join('')}</div></div>` : '';
  const cards = stats?.practice || [];
  const hoursHtml = hoursCard(hours, f.province);
  // The firm's own FAQs, from its own website (src/lib/firm-guide.js): the only guide block left. Nothing that is the same on every firm is added to the page.
  const guide = guideHtml(f);

  const toks = { NAME: esc(f.name), SLUG: esc(f.slug), LAT: esc(f.lat), LNG: esc(f.lng) };
  const locHtml = locationHtml(f, { dir, withMap: !!(num(f.lat) && num(f.lng) && !f.approxCoords), hours, nearby, offices: allOffices });
  // The lead script is JavaScript, so the name goes in as a JS-safe string, not HTML.
  const jsName = String(f.name).replace(/[\\'"<>&\n\r]/g, ' ');
  const leadScript = fill(C.LEAD_SCRIPT, { SLUG: String(f.slug).replace(/[^a-z0-9-]/g, ''), NAME: jsName });

  const overviewRest = '\n    <span id="contact" class="pf-anchor"></span>' + fill(C.LEAD_SLIM, toks) + (locHtml ? '\n    ' + locHtml : '') + (LAWDB_RATINGS ? '\n    <span class="pf-rate-slot" data-slot="rate"></span>' : '') + profilesHtml + bioHtml + verifiedHtml(verified) + glanceHtml(f) + blockHtml(f.block) + photosHtml + (hoursHtml ? '\n    ' + hoursHtml : '') + (guide ? '\n    ' + guide : '');
  const out = [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + C.FAVICONS + '\n' + ADSENSE_HEAD + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${title}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:title" content="${esc(f.name)}, ${esc(f.city)}, ${esc(f.province)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    '<meta property="og:type" content="website">',
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    '<meta property="og:site_name" content="LawDB.ca">\n<meta property="og:locale" content="en_CA">',
    `<meta property="og:image" content="${ogImage}">${customCover ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'}`,
    `<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${esc(f.name)}, ${esc(f.city)}, ${esc(f.province)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">\n<meta name="twitter:image" content="${ogImage}">`,
    ...[tab === 'lawyer' ? personLd : ld, ...(collectionLd ? [collectionLd] : []), crumbLd].map((o) => `<script type="application/ld+json">\n${jsonForHtml(o)}\n</script>`),
    C.STYLE + (tab === 'jobs' ? JOBS_CSS : '') + (tab === 'overview' ? PHOTO_CSS + GLANCE_CSS : '') + ((tab === 'overview' && allOffices.length) || tab === 'office' ? OFFICES_CSS : '') + (tabs.length > 1 ? TABS_CSS : '') + (tab === 'overview' && commentsHtml(f) ? COMMENTS_CSS : '') + (verified ? VERIFIED_CSS : '') + (tab === 'overview' && f.block && f.block.image ? BLOCK_CSS : '') + (tab === 'overview' && practiceHtml(f, cards) ? PRACTICE_CSS : '') + '\n<link rel="stylesheet" href="../desktop.css">\n<link rel="stylesheet" href="../site.css">\n</head>',
    '<body class="pg-firm pg-msp">\n  ' + C.HEADER,
    '  <div class="wrap pf-wrap">\n   <div class="pf-main">\n    ' + breadcrumb(f, prov, tab === 'overview' ? [] : tab === 'lawyers' ? [['Lawyers', null]] : tab === 'articles' ? [['Articles', null]] : tab === 'jobs' ? [['Jobs', null]] : tab === 'office' ? [[officeName(office), null]] : [['Lawyers', firmPath(f, 'lawyers')], [lawyer.name, null]]) + card + tabsHtml(f, tabs, tab) + (tab === 'lawyers' ? lawyersTabHtml(f, lw, prov) : tab === 'articles' ? articlesPageHtml(f, articles, prov) : tab === 'jobs' ? jobsPageHtml(f, jobs, prov) : tab === 'office' ? '\n    ' + officePageHtml(f, office, allOffices) + '\n' : tab === 'lawyer' ? lawyerPageHtml(f, lw, lawyer, prov) : aboutHtml + practiceHtml(f, cards) + lawyersTeaser(f, lw) + commentsHtml(f) + overviewRest),
    carousel(f, nearby),
    tab === 'overview' ? '\n\n    ' + leadScript : '',
    tab === 'overview' ? '\n    ' + CONTACT_JS : '',
    '\n   </div>' + likeAside(nearby) + '\n  </div>\n  ' + stickyBar(f, tab, lawyer) + C.FOOTER,
  ].join('\n');
  // The saved page parts use addresses like ../site.css, written for /firms/<slug> (and /firm/<handle> is as deep); one level deeper they would point at the wrong folder, so they become absolute.
  return tab === 'overview' ? out : out.replace(/(href|src)="\.\.\//g, '$1="/');
}
