// The Jobs board (/jobs) and one job's page (/jobs/<title>-<id>), plus the cards the Jobs tab on a firm's page uses. Text only, always escaped; the firm's own words are never
// treated as markup. A job page that is no longer open says so and is kept out of search, and carries no JobPosting markup (Google asks for that).
import * as C from './firm-chunks.generated.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { firmPath } from '../lib/firm-handle.js';
import { ROLES, EMPLOYMENT, WORKPLACE, PRACTICE, jobPath, payText, jobPostingLd, stateOf } from '../lib/jobs.js';
import { JOBS_OPEN_FEATURED, JOB_DAYS_FEATURED, JOB_DAYS_BASIC } from '../lib/plans.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;'); // the same rule as firm-page.js (kept here so the two pages do not import each other)
const PROVINCE = { ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba', SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', PE: 'Prince Edward Island' };

// The banner slides by itself every four seconds, stops while a finger or the pointer is on it, has a dot for each slide, skips a slide whose picture did not load, and does not move at all for
// someone who has asked their device for less motion. Without scripts it is the first slide, still.
export const HERO_JS = `(function(){var el=document.getElementById('jb-hero');if(!el)return;var slides=[].slice.call(el.querySelectorAll('.jb-slide')),dots=el.querySelector('.jb-dots'),cur=0,timer=0,paused=false;if(slides.length<2)return;
function bad(s){return s.getAttribute('data-bad')}
slides.forEach(function(s,n){var b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Show opening '+(n+1));b.onclick=function(){go(n);restart()};dots.appendChild(b);var im=s.querySelector('img.jb-img');
if(im){if(im.complete&&!im.naturalWidth)s.setAttribute('data-bad','1');im.onerror=function(){s.setAttribute('data-bad','1');b.hidden=true;if(slides[cur]===s)go(cur+1)}}});
function go(n){var k=slides.length,t=0;for(;t<k;t++){n=(n+k)%k;if(!bad(slides[n]))break;n++}if(t===k){el.hidden=true;return}
slides.forEach(function(s,m){s.classList.toggle('on',m===n);s.setAttribute('aria-hidden',m===n?'false':'true');s.tabIndex=m===n?0:-1;dots.children[m].classList.toggle('on',m===n);dots.children[m].hidden=!!bad(s)});cur=n}
function restart(){clearInterval(timer);if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(function(){if(!paused&&!document.hidden)go(cur+1)},4000)}
['mouseenter','touchstart','focusin'].forEach(function(e){el.addEventListener(e,function(){paused=true})});['mouseleave','touchend','focusout'].forEach(function(e){el.addEventListener(e,function(){paused=false})});
go(0);restart()})();`;

export const JOBS_CSS = `<style>
/* Jobs: a cream page with a serif headline, the filter, then one card per job. Featured firms' jobs carry a small gold tag. */
.jb-band{max-width:1100px;margin:0 auto;box-sizing:border-box;color:#2a2a2a;padding:clamp(16px,5vw,56px) clamp(16px,4vw,48px) clamp(6px,1.5vw,18px)}
.jb-eyebrow{display:flex;align-items:center;gap:14px;max-width:300px;margin:0 0 12px;font:700 11px/1 'Inter',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c9a050}
.jb-eyebrow::after{content:'';flex:1;height:1px;background:#e6d4a4}
.jb-band h1{font-family:'Source Serif 4',serif;font-size:clamp(32px,7vw,64px);line-height:1.04;margin:0 0 10px;color:#2a2a2a;letter-spacing:-.02em;font-weight:700}
.jb-lede{font-size:clamp(14px,1.5vw,18px);line-height:1.55;color:#5f5f5f;max-width:40em;margin:0}
.jb-stats{display:flex;flex-wrap:wrap;gap:8px 28px;margin:clamp(14px,2.4vw,26px) 0 0;padding:0;list-style:none}
.jb-stats li{font:600 12px/1.3 'Inter',sans-serif;letter-spacing:.08em;color:#5f5f5f;text-transform:uppercase}
.jb-stats b{display:block;font:600 clamp(24px,4vw,38px)/1 'Source Serif 4',serif;color:#c9a050;letter-spacing:0;margin-bottom:3px}
.jb-main{max-width:1100px;margin:0 auto;box-sizing:border-box;padding:clamp(12px,2vw,28px) clamp(16px,4vw,48px) clamp(10px,2vw,30px)}
.jb-filter{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 18px;padding:12px;background:#fff;border:1px solid #ece6d3;border-radius:14px}
.jb-filter>label:first-child,.jb-filter>button,.jb-filter>a.jb-clear{grid-column:1/-1}
@media(min-width:760px){.jb-filter{grid-template-columns:1.6fr 1fr 1fr auto auto;align-items:end}.jb-filter>label:first-child,.jb-filter>button,.jb-filter>a.jb-clear{grid-column:auto}}
.jb-filter label{display:block;font:700 10.5px/1.2 'Inter',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#5f5f5f}
.jb-filter input,.jb-filter select{display:block;width:100%;box-sizing:border-box;margin-top:4px;min-height:44px;padding:0 12px;font:500 15px 'Inter',sans-serif;color:#2a2a2a;background:#fffdf8;border:1px solid #ece6d3;border-radius:10px}
.jb-filter input:focus,.jb-filter select:focus{outline:2px solid #c9a050;outline-offset:1px}
.jb-filter button{min-height:44px;padding:0 20px;border:0;border-radius:10px;background:#c9a050;color:#2a2a2a;font:700 15px 'Inter',sans-serif;cursor:pointer}
.jb-filter a.jb-clear{align-self:center;text-align:center;font:600 14px 'Inter',sans-serif;color:#5f5f5f;text-decoration:underline}
.jb-list{display:grid;gap:12px;margin:0;padding:0;list-style:none}
.jb-card{position:relative;background:#fff;border:1px solid #ece6d3;border-radius:14px;padding:clamp(14px,2vw,20px);display:grid;gap:8px}
.jb-card.ft{border-color:#e6d4a4;box-shadow:0 1px 0 #e6d4a4}
.jb-card h2,.jb-card h3{margin:0;font:700 clamp(17px,2vw,21px)/1.25 'Source Serif 4',serif}
.jb-card h2 a,.jb-card h3 a{color:#2a2a2a;text-decoration:none}
.jb-card h2 a:hover,.jb-card h3 a:hover{color:#c9a050;text-decoration:underline}
.jb-firm{display:flex;align-items:center;gap:10px;min-width:0;color:#5f5f5f;font:500 14px/1.3 'Inter',sans-serif}
.jb-av{flex:none;display:inline-flex;width:34px;height:34px;border-radius:50%;background:#f4ecd8;color:#c9a050;font:700 13px 'Inter',sans-serif;align-items:center;justify-content:center;overflow:hidden}
.jb-av img{width:100%;height:100%;object-fit:contain;background:#fff}
.jb-firm a{color:#2a2a2a;font-weight:600;text-decoration:none}
.jb-firm a:hover{text-decoration:underline}
.jb-ft{display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#f4ecd8;color:#2a2a2a;font:700 10px/1.4 'Inter',sans-serif;letter-spacing:.08em;text-transform:uppercase}
.jb-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.jb-chips li{padding:4px 10px;border-radius:999px;background:#fffdf8;border:1px solid #ece6d3;font:600 12.5px/1.3 'Inter',sans-serif;color:#2a2a2a}
.jb-chips li.pay{background:#f4ecd8;border-color:#e6d4a4}
.jb-when{font:500 12.5px/1.3 'Inter',sans-serif;color:#8c8c8c}
.jb-pages{display:flex;align-items:center;justify-content:center;gap:16px;margin:20px 0 4px;font:600 14px 'Inter',sans-serif;color:#5f5f5f}
.jb-pages a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid #e6d4a4;border-radius:10px;background:#fff;color:#2a2a2a;text-decoration:none}
.jb-herowrap{max-width:1100px;margin:0 auto;box-sizing:border-box;padding:0 clamp(16px,4vw,48px) clamp(14px,2vw,22px)}
.jb-hero{position:relative;display:block;border-radius:18px;overflow:hidden;height:clamp(230px,34vw,400px);background:#2a2a2a;color:#fff;isolation:isolate}
.jb-slide{position:absolute;inset:0;opacity:0;transition:opacity .7s ease;pointer-events:none;color:inherit;text-decoration:none;display:block}
.jb-slide.on{opacity:1;pointer-events:auto}
.jb-slide img.jb-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.jb-ov{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;gap:clamp(6px,1vw,10px);padding:clamp(16px,3vw,36px) clamp(16px,3.4vw,44px) clamp(34px,4vw,46px);background:linear-gradient(0deg,rgba(42,42,42,.95) 0%,rgba(42,42,42,.7) 45%,rgba(42,42,42,.1) 100%);z-index:-1}
.jb-tag{align-self:flex-start;background:#e2bd6a;color:#2a2a2a;border-radius:999px;padding:5px 11px;font:700 clamp(9.5px,1vw,11px)/1 'Inter',sans-serif;letter-spacing:.1em;text-transform:uppercase}
.jb-t{margin:0;max-width:760px;font:700 clamp(21px,3.2vw,38px)/1.15 'Source Serif 4',serif}
.jb-by{display:flex;align-items:center;gap:10px;font:600 clamp(12px,1.1vw,14px)/1.3 'Inter',sans-serif}
.jb-by small{display:block;font-weight:400;color:#ece6d3}
.jb-sav{flex:none;width:clamp(30px,3vw,40px);height:clamp(30px,3vw,40px);border-radius:50%;background:#fff;border:1px solid #ece6d3;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#5f5f5f;font:700 14px 'Inter',sans-serif}
.jb-sav img{width:100%;height:100%;object-fit:contain}
.jb-dots{position:absolute;right:clamp(14px,2vw,26px);bottom:clamp(12px,1.6vw,20px);display:flex;gap:7px;z-index:2}
.jb-dots button{width:9px;height:9px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.45);cursor:pointer}
.jb-dots button.on{background:#e2bd6a;width:22px;border-radius:6px}
.jb-coverwrap{position:relative;margin:0 0 38px}
.jb-cover{position:relative;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#f4ecd8}
@media(min-width:640px){.jb-cover{aspect-ratio:16/6}}
.jb-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.jb-cover::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(42,42,42,0) 55%,rgba(42,42,42,.35))}
.jb-credit{position:absolute;right:10px;bottom:10px;z-index:1;padding:3px 10px;border-radius:999px;background:rgba(42,42,42,.6);color:#fff;font:500 11px/1.4 'Inter',sans-serif}
.jb-coverwrap .jb-av{position:absolute;left:16px;bottom:-30px;z-index:2;width:60px;height:60px;border:3px solid #fff;font-size:16px}
.jb-firm.cover{padding-left:76px;min-height:36px;margin-top:-6px}
.jb-empty{padding:clamp(20px,4vw,40px);text-align:center;background:#fff;border:1px dashed #e6d4a4;border-radius:14px;color:#5f5f5f;line-height:1.55}
.jb-empty b{display:block;font:700 20px 'Source Serif 4',serif;color:#2a2a2a;margin-bottom:6px}
.jb-cta{max-width:1100px;margin:clamp(14px,3vw,34px) auto;box-sizing:border-box;padding:0 clamp(16px,4vw,48px)}
.jb-cta>div{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;background:#2a2a2a;color:#fff;border-radius:16px;padding:clamp(16px,3vw,28px)}
.jb-cta b{display:block;font:700 clamp(18px,2.4vw,24px)/1.25 'Source Serif 4',serif;margin-bottom:4px}
.jb-cta span{display:block;color:#e6d4a4;font:500 14px/1.5 'Inter',sans-serif;max-width:46em}
.jb-cta a{flex:none;display:inline-flex;align-items:center;min-height:46px;padding:0 22px;border-radius:12px;background:#c9a050;color:#2a2a2a;font:700 15px 'Inter',sans-serif;text-decoration:none}
.jb-foot{max-width:1100px;margin:0 auto 28px;box-sizing:border-box;padding:0 clamp(16px,4vw,48px);font:400 12.5px/1.55 'Inter',sans-serif;color:#8c8c8c}
/* one job */
.jb-wrap{max-width:820px;margin:0 auto;box-sizing:border-box;padding:clamp(14px,3vw,36px) clamp(16px,4vw,32px) 12px;color:#2a2a2a}
.jb-crumb{margin:0 0 12px;font:500 13px 'Inter',sans-serif;color:#8c8c8c}
.jb-crumb a{color:#5f5f5f}
.jb-wrap h1{font-family:'Source Serif 4',serif;font-size:clamp(26px,5vw,40px);line-height:1.12;margin:10px 0 12px;letter-spacing:-.01em}
.jb-closed{margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#f4ecd8;border:1px solid #e6d4a4;font:600 14px/1.45 'Inter',sans-serif}
.jb-body{margin:18px 0;font:400 16px/1.7 'Inter',sans-serif;color:#2a2a2a}
.jb-body p{margin:0 0 14px}
.jb-apply{display:grid;gap:10px;margin:18px 0 8px}
@media(min-width:600px){.jb-apply{grid-template-columns:repeat(2,max-content)}}
.jb-apply a{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:0 24px;border-radius:12px;font:700 16px 'Inter',sans-serif;text-decoration:none}
.jb-apply .go{background:#c9a050;color:#2a2a2a}
.jb-apply .mail{background:#fff;color:#2a2a2a;border:1px solid #e6d4a4}
.jb-note{margin:6px 0 0;font:400 13px/1.55 'Inter',sans-serif;color:#5f5f5f}
.jb-box{margin:20px 0 0;padding:16px;background:#fff;border:1px solid #ece6d3;border-radius:14px}
.jb-box h2{margin:0 0 8px;font:700 18px 'Source Serif 4',serif}
.jb-box ul{margin:0;padding-left:18px;line-height:1.7}
.jb-box a{color:#2a2a2a}
.jb-tab{display:grid;gap:12px}
.pf-lede a{color:#2a2a2a;text-decoration:underline;text-decoration-color:#c9a050;text-underline-offset:3px}
</style>`;

const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const logoSrc = (logo) => (logo && /^(https:\/\/[^\s"'<>]+|\/?[A-Za-z0-9_\-./]+)$/.test(logo) ? (/^https:/.test(logo) || logo.startsWith('/') ? logo : '/' + logo) : '');
const avatar = (j) => { const s = logoSrc(j.logo); return `<span class="jb-av">${s ? `<img src="${esc(s)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(j.firmName))}</span>`; };

export function postedText(postedAt, now = new Date()) {
  const t = postedAt ? new Date(String(postedAt).replace(' ', 'T') + 'Z') : null;
  if (!t || Number.isNaN(t.getTime())) return '';
  const days = Math.floor((now - t) / 86400000);
  return days < 1 ? 'Posted today' : days === 1 ? 'Posted yesterday' : days < 30 ? `Posted ${days} days ago` : `Posted ${t.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
}
const where = (j) => [j.city, PROVINCE[j.province] || j.province].filter(Boolean).join(', ');

const chips = (j) => '<ul class="jb-chips">' +
  [ROLES[j.role], EMPLOYMENT[j.employment], WORKPLACE[j.workplace], j.practice ? PRACTICE[j.practice] : ''].filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('') +
  (payText(j) ? `<li class="pay">${esc(payText(j))}</li>` : '') + '</ul>';

// One job as a card. `withFirm` is false on the firm's own Jobs tab (the firm is already the page).
// The firm's own picture for a found job (src/lib/jobs-found.js): only an https address, shown from the firm's own website. If it does not load, the picture goes and the page is as it was.
const picOf = (j) => (j.imageUrl && /^https:\/\/[^\s"'<>]+$/.test(j.imageUrl) ? j.imageUrl : '');
const imgTag = (u) => `<img src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"`;

export function jobCard(j, { withFirm = true, now = new Date() } = {}) {
  // A card never carries a picture: the firm's picture is on the "Hiring now" banner at the top of the board and on the job's own page, never twice on one page.
  return `<li class="jb-card${j.featured && withFirm ? ' ft' : ''}">` +
    `<h${withFirm ? 2 : 3}><a href="${esc(jobPath(j.id, j.title))}">${esc(j.title)}</a></h${withFirm ? 2 : 3}>` +
    (withFirm ? `<div class="jb-firm">${avatar(j)}<span><a href="${esc(firmPath({ slug: j.firmSlug, handle: j.firmHandle }))}">${esc(j.firmName)}</a>${j.featured ? '<span class="jb-ft">Featured</span>' : ''}<br>${esc(where(j))}</span></div>` : '') +
    chips(j) + `<span class="jb-when">${esc(postedText(j.postedAt, now))}</span></li>`;
}

// What the Jobs tab on a firm's page holds.
export const jobsTabHtml = (jobs, now = new Date()) => `<ul class="jb-list jb-tab">${jobs.map((j) => jobCard(j, { withFirm: false, now })).join('')}</ul>`;

const shell = ({ title, desc, canonical, robots = '', ld = [], og = 'website', image = '', script = '', body }) => [
  '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + C.FAVICONS + (robots ? '' : '\n' + ADSENSE_HEAD) + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  `<title>${esc(title)}</title>`,
  `<meta name="description" content="${esc(desc)}">`,
  `<link rel="canonical" href="${esc(canonical)}">` + (robots ? `<meta name="robots" content="${robots}">` : ''),
  `<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="${og}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(image || 'https://lawdb.ca/images/og-lawdb.jpg')}"><meta name="twitter:card" content="summary_large_image">`,
  ...ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
  C.STYLE + JOBS_CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
  '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
  body,
  '  ' + C.FOOTER, // the footer loads site.js
  '<script src="/follow.js" defer></script>',
  ...(script ? [`<script>${script}</script>`] : []),
  '</body>\n</html>\n',
].join('\n');

const option = (value, label, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;

// jobs: boardJobs rows; facets: boardFacets (what exists, for the filters and the three numbers); filters: { role, province, q }
// The address of the board for these filters and this page (what the pager and the canonical use).
export function boardUrl(filters = {}, page = 1) {
  const p = new URLSearchParams();
  if (filters.role) p.set('role', filters.role);
  if (filters.province) p.set('province', filters.province);
  if (filters.q) p.set('q', filters.q);
  if (page > 1) p.set('page', String(page));
  const s = p.toString();
  return '/jobs' + (s ? '?' + s : '');
}

// paging: { page, pages, total } from boardPage (omit it to show one page of whatever jobs are given)
export function renderJobsBoard({ jobs, facets, filters = {}, paging = null, reel = [], origin = 'https://lawdb.ca', now = new Date() }) {
  const { role = '', province = '', q = '' } = filters;
  const filtered = !!(role || province || q);
  const pg = paging || { page: 1, pages: 1, total: jobs.length };
  const roleOpts = Object.keys(ROLES).filter((k) => facets.roles[k] || k === role).map((k) => option(k, `${ROLES[k]}${facets.roles[k] ? ` (${facets.roles[k]})` : ''}`, k === role)).join('');
  const provOpts = Object.keys(PROVINCE).filter((k) => facets.provinces[k] || k === province).map((k) => option(k, `${PROVINCE[k]}${facets.provinces[k] ? ` (${facets.provinces[k]})` : ''}`, k === province)).join('');
  const form = `<form class="jb-filter" method="get" action="/jobs" role="search" aria-label="Find a job">` +
    `<label>Job or firm<input type="search" name="q" value="${esc(q)}" maxlength="60" placeholder="Associate, paralegal, firm name or city"></label>` +
    `<label>Role<select name="role"><option value="">All roles</option>${roleOpts}</select></label>` +
    `<label>Province<select name="province"><option value="">All of Canada</option>${provOpts}</select></label>` +
    `<button type="submit">Search</button>${filtered ? '<a class="jb-clear" href="/jobs">Clear</a>' : ''}</form>`;
  const pager = pg.pages > 1
    ? `<nav class="jb-pages" aria-label="More jobs">${pg.page > 1 ? `<a rel="prev" href="${esc(boardUrl(filters, pg.page - 1))}">&larr; Newer</a>` : ''}<span>Page ${pg.page} of ${pg.pages}</span>${pg.page < pg.pages ? `<a rel="next" href="${esc(boardUrl(filters, pg.page + 1))}">More jobs &rarr;</a>` : ''}</nav>`
    : '';
  const list = jobs.length
    ? `<ul class="jb-list">${jobs.map((j) => jobCard(j, { now })).join('')}</ul>${pager}`
    : filtered
      ? '<div class="jb-empty"><b>No jobs match that search.</b>Try a different role or province, or <a href="/jobs">see every open job</a>.</div>'
      : '<div class="jb-empty"><b>The first jobs are coming.</b>Law firms listed on LawDB can post an opening for free. Check back soon, or post one if you are hiring.</div>';
  const desc = 'Jobs at Canadian law firms: lawyers, articling students, paralegals, clerks and legal assistants. Posted by the firms; apply on the firm\'s own site.';
  // every page of the board has its own address and title; only the first, unfiltered one is offered to search engines (the jobs themselves are in the sitemap)
  const canonical = `${origin}${filtered ? '/jobs' : boardUrl({}, pg.page)}`;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Law firm jobs in Canada', url: canonical, description: desc,
    isPartOf: { '@type': 'WebSite', name: 'LawDB', url: `${origin}/` },
    mainEntity: { '@type': 'ItemList', itemListElement: jobs.slice(0, 20).map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origin}${jobPath(j.id, j.title)}`, name: j.title })) },
  }];
  const stats = facets.total
    ? `<ul class="jb-stats"><li><b>${facets.total}</b>open ${facets.total === 1 ? 'job' : 'jobs'}</li><li><b>${facets.firms}</b>${facets.firms === 1 ? 'firm' : 'firms'} hiring</li><li><b>${Object.keys(facets.provinces).length}</b>${Object.keys(facets.provinces).length === 1 ? 'province' : 'provinces'}</li></ul>`
    : '';
  // "Hiring now": a sliding banner like LawDB News's, one slide for each different picture (jobs at one firm that share a picture are one slide, with "and N more"), the newest job's title on it.
  // Only on the first, unfiltered page, and only when there are at least two pictures to slide through.
  const slides = (!filtered && pg.page === 1 ? reel : []).filter((j) => picOf(j));
  const hero = slides.length >= 2
    ? `<div class="jb-herowrap"><section class="jb-hero" id="jb-hero" aria-label="Firms hiring now"><div class="jb-slides">${slides.map((j, n) => `<a class="jb-slide${n === 0 ? ' on' : ''}" href="${esc(jobPath(j.id, j.title))}">${imgTag(picOf(j)).replace('loading="lazy"', n === 0 ? 'fetchpriority="high"' : 'loading="lazy"').replace('<img', '<img class="jb-img"')} onerror="this.closest('.jb-slide').setAttribute('data-bad','1')"><div class="jb-ov"><span class="jb-tag">Hiring now</span><h2 class="jb-t">${esc(j.title)}</h2><div class="jb-by"><span class="jb-sav">${(() => { const s = logoSrc(j.logo); return s ? `<img src="${esc(s)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(j.firmName)); })()}</span><span>${esc(j.firmName)}<small>${esc(where(j))}${j.more ? ` &middot; and ${j.more} more ${j.more === 1 ? 'opening' : 'openings'} here` : ''}</small></span></div></div></a>`).join('')}</div><div class="jb-dots"></div></section></div>\n`
    : '';
  const body = `  <header class="jb-band"><p class="jb-eyebrow">Careers in law</p><h1>Law firm jobs in Canada</h1>` +
    `<p class="jb-lede">Openings for lawyers, articling students, paralegals, law clerks and legal assistants, posted by the firms themselves. Apply on the firm's own site or by email: LawDB never takes your application.</p>${stats}</header>\n` +
    hero + `  <main class="jb-main">${form}${list}</main>\n` +
    `  <div class="jb-cta"><div><span><b>Hiring? Post a job free.</b>Every firm listed on LawDB can post openings at no cost. Featured firms' jobs show first and stay up for ${JOB_DAYS_FEATURED} days instead of ${JOB_DAYS_BASIC}, with room for ${JOBS_OPEN_FEATURED} open at once.</span></div><a href="/account/#jobs">Post a job</a></div>\n` +
    `  <p class="jb-foot">Jobs are posted by the firms and are not checked or endorsed by LawDB. Apply on the firm's own website or by email, and never pay to apply for a job. LawDB is an independent directory.</p>`;
  return shell({ title: `Law Firm Jobs in Canada | Lawyer, Articling, Paralegal | LawDB${pg.page > 1 ? ` (page ${pg.page})` : ''}`, desc, canonical, robots: filtered || pg.page > 1 ? 'noindex,follow' : '', ld, script: hero ? HERO_JS : '', body });
}

// job: publicJob row; related: relatedJobs rows
export function renderJobPage({ job, related = [], origin = 'https://lawdb.ca', now = new Date() }) {
  const open = stateOf(job, now) === 'live';
  const canonical = `${origin}${jobPath(job.id, job.title)}`;
  const firmUrl = `${origin}${firmPath({ slug: job.firmSlug, handle: job.firmHandle })}`;
  const place = where(job);
  const desc = `${job.title} at ${job.firmName} in ${place}. ${String(job.description).replace(/\s+/g, ' ').slice(0, 110).replace(/\s+\S*$/, '')}`.slice(0, 158);
  const paras = String(job.description).split(/\n{2,}/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const mailHref = job.applyEmail ? `mailto:${encodeURIComponent(job.applyEmail).replace(/%40/g, '@')}?subject=${encodeURIComponent('Application: ' + job.title)}` : '';
  const found = job.source === 'found'; // read by LawDB on the firm's own website, not posted by the firm here: the excerpt is short and the full posting is the firm's
  const apply = open
    ? `<div class="jb-apply">${job.applyUrl ? `<a class="go" href="${esc(job.applyUrl)}" target="_blank" rel="noopener nofollow">${found ? `See the full posting on ${esc(job.firmName)}'s site` : `Apply on ${esc(job.firmName)}'s site`}</a>` : ''}${mailHref ? `<a class="${job.applyUrl ? 'mail' : 'go'}" href="${esc(mailHref)}" rel="nofollow">Apply by email</a>` : ''}</div>` +
      (found ? `<p class="jb-note">This job was found on ${esc(job.firmName)}'s own website. It is the firm's posting, not LawDB's: read the full description and apply on the firm's site. LawDB does not collect applications, is not the employer, and will never ask you to pay to apply.</p>`
        : '<p class="jb-note">Applications go straight to the firm. LawDB does not collect them, does not check employers, and will never ask you to pay to apply.</p>')
    : '';
  const closed = open ? '' : `<p class="jb-closed">This job is no longer open. <a href="${esc(firmPath({ slug: job.firmSlug, handle: job.firmHandle }))}/jobs">See ${esc(job.firmName)}'s other openings</a> or <a href="/jobs">browse every open job</a>.</p>`;
  const ld = [];
  if (open) ld.push(jobPostingLd(job, { origin, firmUrl }));
  ld.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Jobs', item: `${origin}/jobs` }, { '@type': 'ListItem', position: 2, name: job.firmName, item: firmUrl }, { '@type': 'ListItem', position: 3, name: job.title, item: canonical }] });
  const pic = picOf(job);
  const cover = pic
    ? `<div class="jb-coverwrap"><div class="jb-cover">${imgTag(pic)} onerror="this.closest('.jb-coverwrap').classList.add('gone');this.parentNode.remove()"><span class="jb-credit">Picture from ${esc(job.firmName)}'s website</span></div>${avatar(job)}</div>`
    : '';
  const body = `  <main class="jb-wrap"><p class="jb-crumb"><a href="/jobs">Jobs</a> &rsaquo; ${esc(job.firmName)}</p>${closed}${cover}` +
    `<div class="jb-firm${pic ? ' cover' : ''}">${pic ? '' : avatar(job)}<span><a href="${esc(firmPath({ slug: job.firmSlug, handle: job.firmHandle }))}">${esc(job.firmName)}</a>${job.featured ? '<span class="jb-ft">Featured</span>' : ''}<br>${esc(place)}</span></div>` +
    `<h1>${esc(job.title)}</h1>${chips(job)}` +
    `<div class="jb-body">${paras}</div>${apply}<span class="jb-when">${esc(postedText(job.postedAt, now))}</span>` +
    `<div class="jb-box"><h2>About ${esc(job.firmName)}</h2><p><a href="${esc(firmPath({ slug: job.firmSlug, handle: job.firmHandle }))}">See ${esc(job.firmName)} on LawDB</a> for its practice areas, lawyers and contact details.</p></div>` +
    (related.length ? `<div class="jb-box"><h2>More open jobs</h2><ul>${related.map((r) => `<li><a href="${esc(jobPath(r.id, r.title))}">${esc(r.title)}</a>, ${esc(r.firmName)}${r.city ? `, ${esc(r.city)}` : ''}</li>`).join('')}</ul></div>` : '') +
    '</main>';
  const full = `${job.title} at ${job.firmName}, ${job.city} | LawDB Jobs`; // a search result shows about 60 characters: drop the city, then the firm, before the title is cut
  const noCity = `${job.title} at ${job.firmName} | LawDB Jobs`;
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '\u2026' : t);
  const title = full.length <= 66 ? full : noCity.length <= 66 ? noCity : `${cut(job.title, 53)} | LawDB Jobs`;
  return shell({ title, desc, canonical, robots: open ? '' : 'noindex,follow', ld, og: 'article', image: open ? pic : '', body });
}
