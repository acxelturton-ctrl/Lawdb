// A case topic page (/truck-accident-lawyers): the firms first, with one question at the top ("Where did the crash happen?") that both shows that province's rule and narrows the list,
// then who could be responsible (a drawing to tap), how long the proof lasts, what to do, what to ask, articles by the firms, questions and sources.
// Every word comes from data/topics/<id>.json. Without scripts everything is on the page and open to read; with them the long parts fold.
import * as C from './firm-chunks.generated.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { firmPath } from '../lib/firm-handle.js';
import { storyPath } from '../lib/stories.js';
import { logoLook, bgStyle } from '../lib/logo-look.js';
import { initials, logoSrc } from './jobs-page.js';
import { safePostUrl } from './blog-cards.js';
import { PROVINCES } from './firm-page.js';
import { ART } from './topic-art.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const ORDER = ['ON', 'AB', 'BC', 'QC', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE'];
export const SHOWN = 6; // firms shown before "Show all"

const CSS = `<style>
body{background:#fff}
.tp{max-width:1100px;margin:0 auto;box-sizing:border-box;padding:0 clamp(16px,4vw,40px) 40px;color:#3a3a3a;font:400 16px/1.6 'Inter',sans-serif}
.tp *{box-sizing:border-box}
.tp-crumb{margin:0;padding:18px 0 0;font-size:13px;color:#5f5f5f}.tp-crumb a{color:#5f5f5f}
.tp h1{margin:14px 0 12px;font:700 clamp(34px,7vw,58px)/1.06 'Source Serif 4',serif;letter-spacing:-.02em;color:#2a2a2a;text-wrap:balance}
.tp-lede{margin:0;max-width:40em;font-size:clamp(17px,1.8vw,19px);line-height:1.6}
.tp h2{margin:0 0 8px;font:700 clamp(25px,3.8vw,34px)/1.15 'Source Serif 4',serif;letter-spacing:-.01em;color:#2a2a2a;text-wrap:balance}
.tp section{margin:clamp(44px,7vw,76px) 0 0}
.tp section.first{margin-top:30px}
.tp-sub{margin:0 0 18px;max-width:42em;color:#5f5f5f}
.tp-src{margin:8px 0 0;font-size:13px;line-height:1.5;color:#5f5f5f}.tp-src a{color:#5f5f5f;text-decoration:underline;text-decoration-color:#e2bd6a;text-underline-offset:3px}
.tp-q{margin:0 0 12px;font:700 19px/1.3 'Inter',sans-serif;color:#2a2a2a}
.tp-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}
.tp-chips button{min-height:42px;padding:0 15px;border:1.5px solid #e6d4a4;border-radius:999px;background:#fff;color:#2a2a2a;font:600 14.5px 'Inter',sans-serif;cursor:pointer}
.tp-chips button:hover{border-color:#c9a050}
@media(max-width:719px){.tp-js .tp-chips{flex-wrap:nowrap;overflow-x:auto;margin:0 calc(-1*clamp(16px,4vw,40px)) 12px;padding:0 clamp(16px,4vw,40px) 4px;scrollbar-width:none}.tp-chips::-webkit-scrollbar{display:none}.tp-chips button{flex:none}}
.tp-chips button[aria-pressed=true]{background:#c9a050;border-color:#c9a050}
.tp-rule{margin:0 0 14px;padding:16px 18px;border:1.5px solid #c9a050;border-radius:16px;background:#fff}
.tp-rule h3{margin:0 0 4px;font:700 18px/1.35 'Inter',sans-serif;color:#2a2a2a}.tp-rule h3 span{color:#5f5f5f;font-weight:600}
.tp-rule p{margin:0}.tp-rule .tp-src{margin-top:8px}
.tp-js .tp-rule:not(.on){display:none}
.tp-firms{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin:0;padding:0;list-style:none}
@media(min-width:720px){.tp-firms{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}}
@media(min-width:1040px){.tp-firms{grid-template-columns:repeat(3,minmax(0,1fr))}}
.tp-firm{position:relative;display:grid;grid-template-columns:56px minmax(0,1fr) auto;gap:12px;align-items:center;padding:13px;border:1px solid #ece6d3;border-radius:16px;background:#fff}
.tp-firm:hover{border-color:#c9a050}
.tp-firm.ft{border-color:#c9a050}
.tp-logo{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border:1px solid #ece6d3;border-radius:12px;overflow:hidden;background:#fff;color:#c9a050;font:700 16px 'Inter',sans-serif}
.tp-logo img{width:100%;height:100%;object-fit:contain;padding:5px}.tp-logo.photo img{object-fit:cover;padding:0}
.tp-firm h3{margin:0;font:700 15.5px/1.3 'Inter',sans-serif;color:#2a2a2a}
.tp-firm h3 a{color:inherit;text-decoration:none}.tp-firm h3 a::after{content:'';position:absolute;inset:0;border-radius:16px}
.tp-firm p{margin:2px 0 0;font-size:13px;line-height:1.4;color:#5f5f5f}.tp-firm p b{color:#2a2a2a}
.tp-tag{display:inline-block;margin:0 0 3px;padding:2px 8px;border-radius:999px;background:#f4ecd8;color:#2a2a2a;font:700 11px/1.5 'Inter',sans-serif}
.tp-call{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;width:44px;height:44px;border:1.5px solid #e6d4a4;border-radius:50%;color:#2a2a2a}
.tp-call:hover{background:#c9a050;border-color:#c9a050}
.tp-js .tp-firm.hide{display:none}
.tp-more{display:none;margin:14px 0 0;min-height:50px;width:100%;border:1.5px solid #c9a050;border-radius:14px;background:#fff;color:#2a2a2a;font:700 15px 'Inter',sans-serif;cursor:pointer}
.tp-js .tp-more:not([hidden]){display:block}.tp-more:hover{background:#c9a050}
@media(min-width:720px){.tp-more{width:auto;padding:0 28px}}
.tp-small{margin:14px 0 0;font-size:13.5px;line-height:1.55;color:#5f5f5f}.tp-small a{color:#2a2a2a}
.tp-parts{display:grid;gap:18px}
.tp-art{position:relative;margin:0 auto;width:100%;max-width:640px}.tp-art svg{display:block;width:100%;height:auto}
.tp-dot{position:absolute;width:38px;height:38px;margin:-19px 0 0 -19px;border:2.5px solid #2a2a2a;border-radius:50%;background:#fff;color:#2a2a2a;font:700 16px/1 'Inter',sans-serif;cursor:pointer;padding:0}
.tp-dot.on{background:#e8b93f}
.tp-acc details{border-bottom:1px solid #ece6d3}.tp-acc details:first-child{border-top:1px solid #ece6d3}
.tp-part{scroll-margin:84px 0 18px}
.tp-acc summary{display:flex;align-items:center;gap:12px;padding:14px 2px;cursor:pointer;list-style:none;font:700 16.5px/1.35 'Inter',sans-serif;color:#2a2a2a}
.tp-acc summary::-webkit-details-marker{display:none}
.tp-acc summary::after{content:'+';margin-left:auto;color:#c9a050;font:400 26px/1 'Inter',sans-serif}.tp-acc details[open] summary::after{content:'\\2212'}
.tp-n{flex:none;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#f4ecd8;font:700 14px/1 'Inter',sans-serif}
.tp-acc details[open] .tp-n{background:#e8b93f}
.tp-in{padding:0 2px 18px}.tp-acc.num .tp-in{padding-left:42px}.tp-in p{margin:0}
.tp-get{margin:10px 0 0!important}.tp-get b{color:#2a2a2a}
.tp-clock{margin:20px 0 0;padding:0;list-style:none;display:grid;gap:0}
.tp-clock li{position:relative;padding:0 0 22px 28px}
.tp-clock li::before{content:'';position:absolute;left:0;top:8px;width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid #c9a050}
.tp-clock li::after{content:'';position:absolute;left:6px;top:24px;bottom:-6px;width:2px;background:#e6d4a4}.tp-clock li:last-child::after{display:none}
.tp-clock b{display:block;font:700 23px/1.25 'Source Serif 4',serif;color:#2a2a2a}
@media(min-width:900px){.tp-clock{grid-template-columns:repeat(6,minmax(0,1fr));gap:0 20px}.tp-clock li{padding:30px 0 0;font-size:14.5px;line-height:1.5}.tp-clock li::before{top:0}.tp-clock li::after{left:20px;right:-20px;top:6px;bottom:auto;width:auto;height:2px}
.tp-parts{grid-template-columns:1.2fr 1fr;gap:48px;align-items:center;min-height:430px}}
.tp-after{margin:18px 0 0;max-width:42em}
.tp-two{display:grid;gap:44px}@media(min-width:900px){.tp-two{grid-template-columns:1.15fr 1fr;gap:60px}}
.tp-list{margin:14px 0 0;padding:0;list-style:none;display:grid;gap:13px}
.tp-list li{position:relative;padding-left:32px}.tp-list b{color:#2a2a2a}
.tp-list li::before{content:'';position:absolute;left:0;top:3px;width:18px;height:18px;border:2px solid #c9a050;border-radius:5px}
ol.tp-list{counter-reset:q}ol.tp-list li{counter-increment:q}ol.tp-list li::before{content:counter(q);top:1px;width:22px;height:22px;border:0;border-radius:50%;background:#f4ecd8;color:#2a2a2a;font:700 12.5px/22px 'Inter',sans-serif;text-align:center}
.tp-copy{display:none;margin:18px 0 0;min-height:46px;padding:0 20px;border:1.5px solid #c9a050;border-radius:12px;background:#fff;color:#2a2a2a;font:700 14.5px 'Inter',sans-serif;cursor:pointer}.tp-js .tp-copy{display:inline-block}.tp-copy:hover{background:#c9a050}
.tp-reads{display:flex;gap:14px;margin:18px calc(-1*clamp(16px,4vw,40px)) 0;padding:0 clamp(16px,4vw,40px) 10px;overflow-x:auto;scroll-snap-type:x proximity;scroll-padding-left:clamp(16px,4vw,40px)}
.tp-read{position:relative;flex:0 0 min(80vw,300px);scroll-snap-align:start;display:flex;flex-direction:column;border:1px solid #ece6d3;border-radius:16px;overflow:hidden;background:#fff}.tp-read:hover{border-color:#c9a050}
.tp-read img{display:block;width:100%;height:150px;object-fit:cover}
.tp-read div{padding:15px 16px 17px}.tp-read p{margin:0}.tp-read h3{margin:0 0 8px;font:700 17px/1.35 'Inter',sans-serif;color:#2a2a2a}.tp-read h3 a{color:inherit;text-decoration:none}.tp-read h3 a::after{content:'';position:absolute;inset:0}
.tp-read small{display:block;margin:0 0 6px;font-size:13px;color:#5f5f5f}
.tp-end{display:grid;gap:12px;margin:18px 0 0}@media(min-width:720px){.tp-end{grid-template-columns:1fr 1fr}}
.tp-end a{display:block;padding:18px;border:1.5px solid #e6d4a4;border-radius:16px;color:#3a3a3a;text-decoration:none}.tp-end a:hover{border-color:#c9a050}.tp-end b{display:block;color:#2a2a2a;font-size:17px}
.tp-sources ul{margin:0;padding:0 0 0 18px;font-size:14px}.tp-sources li{margin:0 0 6px}.tp-sources a{color:#3a3a3a}
.tp button:focus-visible,.tp summary:focus-visible,.tp a:focus-visible{outline:3px solid #e2bd6a;outline-offset:2px}
</style>`;

// The province buttons (rule and list together, and the address gets #alberta so it can be shared), "Show all", the numbered drawing, and copying the questions.
const JS = `(function(){var r=document.getElementById('tp');if(!r)return;r.classList.add('tp-js');
var $=function(s){return [].slice.call(r.querySelectorAll(s))},chips=$('.tp-chips button'),firms=$('.tp-firm'),rules=$('.tp-rule'),more=r.querySelector('.tp-more'),none=r.querySelector('.tp-none'),cur='',all=false,MAX=${SHOWN};
function draw(){var n=0;firms.forEach(function(f){var ok=!cur||f.getAttribute('data-p')===cur;if(ok)n++;f.classList.toggle('hide',!ok||(!all&&n>MAX))});
rules.forEach(function(x){x.classList.toggle('on',x.getAttribute('data-p')===cur)});chips.forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-p')===cur))});
if(more){more.hidden=all||n<=MAX;more.textContent='Show all '+n+' firms'}if(none)none.hidden=n>0}
function pick(p,push){cur=p;all=false;draw();var on=chips.filter(function(b){return b.getAttribute('data-p')===p})[0],row=on&&on.parentNode;if(row&&row.scrollWidth>row.clientWidth)row.scrollLeft=on.offsetLeft-row.offsetLeft-(row.clientWidth-on.offsetWidth)/2;if(push&&history.replaceState)history.replaceState(null,'',p?'#'+r.querySelector('.tp-chips button[data-p="'+p+'"]').getAttribute('data-h'):location.pathname+location.search)}
chips.forEach(function(b){b.onclick=function(){pick(b.getAttribute('data-p'),true)}});if(more)more.onclick=function(){all=true;draw()};
var h=location.hash.slice(1),hit=h&&chips.filter(function(b){return b.getAttribute('data-h')===h})[0];pick(hit?hit.getAttribute('data-p'):'');
var dots=$('.tp-dot'),parts=$('.tp-part');function lit(){parts.forEach(function(d,i){if(dots[i])dots[i].classList.toggle('on',d.open)})}
dots.forEach(function(b,i){b.onclick=function(){parts.forEach(function(d,j){d.open=j===i});lit();var t=parts[i].getBoundingClientRect();if(t.bottom>innerHeight||t.top<80)parts[i].scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}});
parts.forEach(function(d){d.addEventListener('toggle',lit)});lit();
var c=r.querySelector('.tp-copy');if(c&&navigator.clipboard)c.onclick=function(){navigator.clipboard.writeText($('ol.tp-list li').map(function(l,i){return (i+1)+'. '+l.textContent}).join('\\n')).then(function(){c.textContent='Copied'})};else if(c)c.remove();
})();`;

const PHONE = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>';
const provOf = (p) => PROVINCES[p] || p;
const hashOf = (p) => provOf(p).toLowerCase().replace(/[^a-z]+/g, '-');
const dateOf = (d) => { const t = new Date(`${String(d || '').slice(0, 10)}T12:00:00Z`); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };

function firmCard(f) {
  const logo = logoSrc(f.src), look = logoLook(f);
  const rate = f.rating > 0 && f.count > 0 ? `<p><b>&#9733; ${f.rating.toFixed(1)}</b> &middot; ${f.count.toLocaleString('en-CA')} Google ${f.count === 1 ? 'review' : 'reviews'}</p>` : '';
  const tel = String(f.phone || '').replace(/[^+\d]/g, '');
  return `<li class="tp-firm${f.featured ? ' ft' : ''}" data-p="${esc(f.province)}"><span class="tp-logo${look.photo ? ' photo' : ''}"${logo ? bgStyle(look) : ''}>${logo ? `<img src="${esc(logo)}" alt="" width="56" height="56" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(f.name))}</span>` +
    `<div>${f.featured ? '<span class="tp-tag">Featured</span>' : ''}<h3><a href="${esc(firmPath(f))}">${esc(f.name)}</a></h3><p>${esc([f.city, provOf(f.province)].filter(Boolean).join(', '))}</p>${rate}</div>` +
    `${tel ? `<a class="tp-call" href="tel:${esc(tel)}" aria-label="Call ${esc(f.name)}">${PHONE}</a>` : ''}</li>`;
}

export function renderTopicPage({ topic: t, firms, reads, origin = 'https://lawdb.ca' }) {
  const canonical = origin + t.path, n = firms.length;
  const fill = (s) => (n ? s.replace('{n}', n) : s.replace(/ \| \{n\} Firms by Province/, '').replace(/^\{n\} /, ''));
  const title = fill(t.title), desc = fill(t.description);
  const src = (ids) => { const list = (ids || []).map((id) => t.sources[id]).filter(Boolean); return list.length ? `<p class="tp-src">Source: ${list.map(([name, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(name)}</a>`).join('; ')}</p>` : ''; };
  const counts = {}; for (const f of firms) counts[f.province] = (counts[f.province] || 0) + 1;
  const withRule = new Set(t.rules.map((r) => r.p));
  const provs = ORDER.filter((p) => counts[p] || withRule.has(p));
  const chips = `<div class="tp-chips" role="group" aria-label="${esc(t.placeQuestion)}"><button type="button" data-p="" aria-pressed="true">All of Canada</button>${provs.map((p) => `<button type="button" data-p="${p}" data-h="${hashOf(p)}" aria-pressed="false">${esc(provOf(p))}</button>`).join('')}</div>`;
  const rules = t.rules.map((r) => `<div class="tp-rule" data-p="${r.p}"><h3><span>${esc(provOf(r.p))}:</span> ${esc(r.short)}</h3><p>${esc(r.text)}</p>${src(r.src)}</div>`).join('');
  const list = n
    ? `<ul class="tp-firms">${firms.map(firmCard).join('')}</ul><p class="tp-none tp-small" hidden>We haven&#x27;t found a firm here with its own page on this yet. <a href="/find-lawyers?case=${esc(t.caseType)}">See every ${esc(t.parent.name.toLowerCase())} firm</a>.</p><button class="tp-more" type="button">Show all ${n} firms</button><p class="tp-small">${esc(t.firmsNote)}</p>`
    : `<p class="tp-small">The list of firms couldn&#x27;t be loaded right now. <a href="/find-lawyers?case=${esc(t.caseType)}">See every ${esc(t.parent.name.toLowerCase())} firm</a>.</p>`;

  const art = ART[t.parts.art];
  const parts = `<section id="who"><h2>${esc(t.parts.h2)}</h2><p class="tp-sub">${esc(t.parts.intro)}</p><div class="tp-parts">${art ? `<div class="tp-art">${art}${t.parts.items.map((p, i) => `<button class="tp-dot" type="button" style="left:${Number(p.x)}%;top:${Number(p.y)}%" aria-label="${esc(p.name)}">${i + 1}</button>`).join('')}</div>` : ''}` +
    `<div class="tp-acc num">${t.parts.items.map((p, i) => `<details class="tp-part" name="tp-part"${i === 0 ? ' open' : ''}><summary><span class="tp-n">${i + 1}</span>${esc(p.name)}</summary><div class="tp-in"><p>${esc(p.text)}</p><p class="tp-get"><b>What to save or ask for:</b> ${esc(p.ask)}.</p>${src(p.src)}</div></details>`).join('')}</div></div></section>`;
  const used = [...new Set(t.clock.items.flatMap((c) => c.src))];
  const clock = `<section id="proof"><h2>${esc(t.clock.h2)}</h2><p class="tp-sub">${esc(t.clock.intro)}</p><ol class="tp-clock">${t.clock.items.map((c) => `<li><b>${esc(c.t)}</b>${esc(c.text)}</li>`).join('')}</ol><p class="tp-after">${esc(t.clock.after)}</p>${src(used)}</section>`;
  const week = `<div><h2>${esc(t.week.h2)}</h2><ul class="tp-list">${t.week.items.map(([a, b]) => `<li><b>${esc(a)}</b> ${esc(b)}</li>`).join('')}</ul></div>`;
  const ask = `<div><h2>${esc(t.ask.h2)}</h2><ol class="tp-list">${t.ask.items.map((q) => `<li>${esc(q)}</li>`).join('')}</ol><button class="tp-copy" type="button">Copy the questions</button></div>`;
  const lookup = t.lookup ? `<section id="look-up"><h2>${esc(t.lookup.h2)}</h2><p class="tp-after" style="margin-top:0">${esc(t.lookup.text)}</p>${src(t.lookup.src)}</section>` : '';
  const articles = reads.length ? `<section id="read"><h2>${esc(t.reads.h2)}</h2><p class="tp-sub" style="margin-bottom:0">${esc(t.reads.intro)}</p><div class="tp-reads">${reads.map((r) => `<article class="tp-read">${r.image && safePostUrl(r.image) ? `<img src="${esc(r.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div><small>${esc(r.firmName)}${dateOf(r.publishedAt) ? `, ${dateOf(r.publishedAt)}` : ''}</small><h3><a href="${esc(storyPath(r.firmSlug, r.id, r.title))}">${esc(r.title)}</a></h3><p>${esc(r.note)}</p></div></article>`).join('')}</div></section>` : '';
  const faq = `<section id="questions"><h2>Common questions</h2><div class="tp-acc">${t.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><div class="tp-in"><p>${esc(f.a)}</p>${src(f.src)}</div></details>`).join('')}</div></section>`;
  const end = `<section id="next"><h2>Still looking?</h2><div class="tp-end"><a href="${esc(t.parent.href)}"><b>Hurt some other way?</b>See how ${esc(t.parent.name.toLowerCase())} claims work, and firms in your city.</a><a href="/list-your-firm"><b>Do you take these cases?</b>List your firm on LawDB for free.</a></div></section>`;
  const sources = `<section class="tp-sources tp-acc" id="sources"><details><summary>Where this comes from</summary><div class="tp-in"><p style="margin:0 0 12px">We read the websites of the personal injury firms on LawDB, their articles about truck crashes, and the laws below. Checked in ${esc(t.checked)}. ${esc(t.rulesMissing)}</p><ul>${Object.values(t.sources).map(([name, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(name)}</a></li>`).join('')}</ul></div></details></section>` +
    '<p class="tp-small">This is general information, not legal advice. Rules change and every crash is different, so talk to a lawyer about yours. LawDB is a directory, not a law firm, and being listed here isn&#x27;t a recommendation.</p>';

  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: t.parent.name, item: origin + t.parent.href }, { '@type': 'ListItem', position: 2, name: t.name, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: t.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ...(n ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: t.h1, numberOfItems: n, itemListElement: firms.map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: f.name, url: origin + firmPath(f) })) }] : []),
  ];
  return ['<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + C.FAVICONS + '\n' + ADSENSE_HEAD + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(desc)}">`, `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(canonical)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="https://lawdb.ca/images/og-lawdb.jpg"><meta name="twitter:card" content="summary_large_image">`,
    ...ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
    C.STYLE + CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
    '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
    `<main class="tp" id="tp"><p class="tp-crumb"><a href="${esc(t.parent.href)}">${esc(t.parent.name)}</a> &rsaquo; ${esc(t.name)}</p><h1>${esc(t.h1)}</h1><p class="tp-lede">${esc(t.lede)}</p>`,
    `<section class="first" id="firms"><p class="tp-q">${esc(t.placeQuestion)}</p>${chips}${rules}${list}</section>`,
    parts, clock, `<section class="tp-two">${week}${ask}</section>`, lookup, articles, faq, end, sources, '</main>',
    '  ' + C.FOOTER, `<script>${JS}</script>`, '</body>\n</html>\n'].join('\n');
}
