// A case topic page (/truck-accident-lawyers): the firms first, with one question at the top ("Where did the crash happen?") that both shows that province's rule and narrows the list,
// then who could be responsible (a drawing to tap), how long the proof lasts, what to do, what to ask, articles by the firms, questions and sources.
// Some topics add a second question (`kinds`: what was refused?) or a small table to look things up in (`calc`: the least notice the law asks for, by years worked).
// The text reads the same anywhere in Canada. What only one province says goes in `local` notes, which show up once that province is picked.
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
import { TOPICS } from '../lib/topics.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const ORDER = ['ON', 'AB', 'BC', 'QC', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE'];
export const SHOWN = 6; // firms shown before "Show all"
const CITY_FROM = 12; // a province with more firms than this also gets a list of its cities
const LISTED = 50; // firms named in the structured data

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
.tp-rule.ask{border:1px solid #ece6d3}
.tp-local{display:block;margin:12px 0 0!important;padding:2px 0 2px 12px;border-left:3px solid #c9a050}.tp-local b{display:inline!important;font:700 inherit!important;font-size:inherit!important;font-family:'Inter',sans-serif!important;color:#2a2a2a}.tp-local .tp-src{display:block;margin:4px 0 0}
.tp-js .tp-local:not(.on),.tp-more-here{display:none}.tp-js .tp-more-here{display:block}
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
.tp-pick{display:none;margin:0 0 14px}.tp-js .tp-pick:not([hidden]){display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.tp-pick select{min-height:46px;max-width:100%;padding:0 38px 0 14px;border:1.5px solid #e6d4a4;border-radius:12px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8' fill='none' stroke='%23c9a050' stroke-width='2'%3E%3Cpath d='M1 1l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 14px center/12px;color:#2a2a2a;font:600 16px 'Inter',sans-serif;appearance:none;cursor:pointer}
.tp-calc{margin:0 0 14px;padding:16px 18px;border:1px solid #ece6d3;border-radius:16px}.tp-calc label{font:700 16.5px/1.35 'Inter',sans-serif;color:#2a2a2a}.tp-calc output{display:block;flex-basis:100%;font-size:15.5px;line-height:1.5}.tp-calc output b{display:block;font:700 25px/1.25 'Source Serif 4',serif;color:#2a2a2a}
.tp-links{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0;padding:0;list-style:none}.tp-links a{display:flex;align-items:center;min-height:42px;padding:0 15px;border:1.5px solid #e6d4a4;border-radius:999px;color:#2a2a2a;font:600 14.5px 'Inter',sans-serif;text-decoration:none}.tp-links a:hover{border-color:#c9a050}
.tp-small{margin:14px 0 0;font-size:13.5px;line-height:1.55;color:#5f5f5f}.tp-small a{color:#2a2a2a}
.tp-parts{display:grid;gap:18px}
.tp-art{position:relative;margin:0 auto;width:100%;max-width:640px}.tp-art svg{display:block;width:100%;height:auto}
.tp-dot{position:absolute;width:38px;height:38px;margin:-19px 0 0 -19px;border:2.5px solid #2a2a2a;border-radius:50%;background:#fff;color:#2a2a2a;font:700 16px/1 'Inter',sans-serif;cursor:pointer;padding:0}
.tp-dot.on{background:#e8b93f}
.tp-acc details{border-bottom:1px solid #ece6d3}.tp-acc details:first-child{border-top:1px solid #ece6d3}
.tp-part,.tp-faq{scroll-margin:84px 0 18px}.tp section[id]{scroll-margin-top:78px}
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
@media(min-width:900px){.tp-clock{grid-template-columns:repeat(var(--n,6),minmax(0,1fr));gap:0 20px}.tp-clock li{padding:30px 0 0;font-size:14.5px;line-height:1.5}.tp-clock li::before{top:0}.tp-clock li::after{left:20px;right:-20px;top:6px;bottom:auto;width:auto;height:2px}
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
var $=function(s){return [].slice.call(r.querySelectorAll(s))},at=function(e,n){return e.getAttribute('data-'+n)||''},chips=$('.tp-prov button'),firms=$('.tp-firm'),rules=$('.tp-rule[data-p]'),locals=$('.tp-local'),more=r.querySelector('.tp-more'),none=r.querySelector('.tp-none'),city=r.querySelector('.tp-city'),cur='',all=false,MAX=${SHOWN};
function draw(){var n=0,c=city?city.value:'';firms.forEach(function(f){var ok=(!cur||at(f,'p')===cur)&&(!c||at(f,'c')===c);if(ok)n++;f.classList.toggle('hide',!ok||(!all&&n>MAX))});
rules.concat(locals).forEach(function(x){x.classList.toggle('on',at(x,'p')===cur)});chips.forEach(function(b){b.setAttribute('aria-pressed',String(at(b,'p')===cur))});
if(more){more.hidden=all||n<=MAX;more.textContent='Show all '+n+' firms'}if(none)none.hidden=n>0;sum()}
function cities(){if(!city)return;var m={},n=0;firms.forEach(function(f){if(cur&&at(f,'p')===cur&&at(f,'c')){m[at(f,'c')]=(m[at(f,'c')]||0)+1;n++}});var k=Object.keys(m).sort();city.textContent='';
['Any city'].concat(k).forEach(function(c,i){var o=document.createElement('option');o.value=i?c:'';o.textContent=i?c+' ('+m[c]+')':c;city.appendChild(o)});city.parentNode.hidden=n<=${CITY_FROM}||k.length<2}
function mid(row,on){if(row&&on&&row.scrollWidth>row.clientWidth)row.scrollLeft=on.offsetLeft-row.offsetLeft-(row.clientWidth-on.offsetWidth)/2}
function pick(p,push){cur=p;all=false;cities();draw();var on=chips.filter(function(b){return at(b,'p')===p})[0];mid(on&&on.parentNode,on);if(push&&history.replaceState)history.replaceState(null,'',p?'#'+at(on,'h'):location.pathname+location.search)}
var calc=r.querySelector('.tp-calc'),T=calc&&JSON.parse(calc.getAttribute('data-t')),yrs=calc&&calc.querySelector('select'),out=calc&&calc.querySelector('output');
function sum(){if(!calc)return;var t=T[cur],m=yrs.value;if(m===''){out.textContent='';return}if(!t){out.textContent=cur?calc.getAttribute('data-none'):calc.getAttribute('data-pick');return}
var w=0;t.forEach(function(x){if(+m>=x[0])w=x[1]});out.innerHTML='<b></b><span></span>';out.firstChild.textContent=w?'At least '+w+(w===1?' week':' weeks'):'No set minimum yet';out.lastChild.textContent=w?calc.getAttribute('data-note'):calc.getAttribute('data-zero')}
if(yrs)yrs.onchange=sum;
chips.forEach(function(b){b.onclick=function(){pick(at(b,'p'),true)}});if(city)city.onchange=function(){all=false;draw()};if(more)more.onclick=function(){all=true;draw()};
var kinds=$('.tp-kind button'),boxes=$('.tp-rule[data-k]');kinds.forEach(function(b){b.onclick=function(){kinds.forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});boxes.forEach(function(x){x.classList.toggle('on',at(x,'k')===at(b,'k'))});mid(b.parentNode,b)}});
var h=location.hash.slice(1),hit=h&&chips.filter(function(b){return at(b,'h')===h})[0];pick(hit?at(hit,'p'):'');
function asked(){var q=/^#q\\d+$/.test(location.hash)&&document.getElementById(location.hash.slice(1));if(q){q.open=true;q.scrollIntoView()}}asked();window.addEventListener('hashchange',asked);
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
  return `<li class="tp-firm${f.featured ? ' ft' : ''}" data-p="${esc(f.province)}" data-c="${esc(f.city || '')}"><span class="tp-logo${look.photo ? ' photo' : ''}"${logo ? bgStyle(look) : ''}>${logo ? `<img src="${esc(logo)}" alt="" width="56" height="56" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(f.name))}</span>` +
    `<div>${f.featured ? '<span class="tp-tag">Featured</span>' : ''}<h3><a href="${esc(firmPath(f))}">${esc(f.name)}</a></h3><p>${esc([f.city, provOf(f.province)].filter(Boolean).join(', '))}</p>${rate}</div>` +
    `${tel ? `<a class="tp-call" href="tel:${esc(tel)}" aria-label="Call ${esc(f.name)}">${PHONE}</a>` : ''}</li>`;
}

export function renderTopicPage({ topic: t, firms, reads, origin = 'https://lawdb.ca' }) {
  const canonical = origin + t.path, n = firms.length;
  const fill = (s) => (n ? s.replace('{n}', n) : s.replace(/ \| \{n\} Firms by Province/, '').replace(/^\{n\} /, ''));
  const title = fill(t.title), desc = fill(t.description);
  const src = (ids) => { const list = (ids || []).map((id) => t.sources[id]).filter(Boolean); return list.length ? `<p class="tp-src">Source: ${list.map(([name, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(name)}</a>`).join('; ')}</p>` : ''; };
  const local = (x, tag = 'p') => (x.local || []).map((l) => `<${tag} class="tp-local" data-p="${l.p}"><b>In ${esc(provOf(l.p))}:</b> ${esc(l.text)}${src(l.src).replace(/^<p/, '<span').replace(/<\/p>$/, '</span>')}</${tag}>`).join('');
  const noted = new Set([...t.parts.items, ...t.clock.items, ...t.faqs].flatMap((x) => (x.local || []).map((l) => l.p)));
  const counts = {}; for (const f of firms) counts[f.province] = (counts[f.province] || 0) + 1;
  const withRule = new Set(t.rules.map((r) => r.p));
  const provs = ORDER.filter((p) => counts[p] || withRule.has(p));
  const chips = `<div class="tp-chips tp-prov" role="group" aria-label="${esc(t.placeQuestion)}"><button type="button" data-p="" aria-pressed="true">All of Canada</button>${provs.map((p) => `<button type="button" data-p="${p}" data-h="${hashOf(p)}" aria-pressed="false">${esc(provOf(p))}</button>`).join('')}</div>`;
  const rules = t.rules.map((r) => `<div class="tp-rule" data-p="${r.p}"><h3><span>${esc(provOf(r.p))}:</span> ${esc(r.short)}</h3><p>${esc(r.text)}</p>${src(r.src)}${noted.has(r.p) ? `<p class="tp-src tp-more-here">We&#x27;ve added what&#x27;s different in ${esc(provOf(r.p))} to the rest of this page.</p>` : ''}</div>`).join('') +
    (t.rules.length ? provs.filter((p) => !withRule.has(p)).map((p) => `<div class="tp-rule ask" data-p="${p}"><p>We haven&#x27;t confirmed the rule for ${esc(provOf(p))} yet. Make it your first question on the call.</p></div>`).join('') : '');
  const kinds = t.kinds ? `<p class="tp-q">${esc(t.kinds.q)}</p><div class="tp-chips tp-kind" role="group" aria-label="${esc(t.kinds.q)}">${t.kinds.items.map((k, i) => `<button type="button" data-k="${i}" aria-pressed="${i === 0}">${esc(k.name)}</button>`).join('')}</div>` +
    t.kinds.items.map((k, i) => `<div class="tp-rule${i === 0 ? ' on' : ''}" data-k="${i}"><h3><span>${esc(k.name)}:</span> ${esc(k.short)}</h3><p>${esc(k.text)}</p>${src(k.src)}</div>`).join('') : '';
  const calc = t.calc ? `<div class="tp-pick tp-calc" data-t="${esc(JSON.stringify(t.calc.tables))}" data-pick="${esc(t.calc.pick)}" data-none="${esc(t.calc.none)}" data-note="${esc(t.calc.note)}" data-zero="${esc(t.calc.zero)}"><label for="tp-years">${esc(t.calc.q)}</label><select id="tp-years"><option value="">Choose</option>${t.calc.options.map(([label, m]) => `<option value="${Number(m)}">${esc(label)}</option>`).join('')}</select><output for="tp-years"></output></div>` : '';
  const list = n
    ? `<div class="tp-pick" hidden><select class="tp-city" aria-label="City"></select></div><ul class="tp-firms">${firms.map(firmCard).join('')}</ul><p class="tp-none tp-small" hidden>We haven&#x27;t found a firm here with its own page on this yet. <a href="/find-lawyers?case=${esc(t.caseType)}">See every ${esc(t.parent.name.toLowerCase())} firm</a>.</p><button class="tp-more" type="button">Show all ${n} firms</button><p class="tp-small">${esc(t.firmsNote)}</p>`
    : `<p class="tp-small">The list of firms couldn&#x27;t be loaded right now. <a href="/find-lawyers?case=${esc(t.caseType)}">See every ${esc(t.parent.name.toLowerCase())} firm</a>.</p>`;

  const art = ART[t.parts.art];
  const parts = `<section id="who"><h2>${esc(t.parts.h2)}</h2><p class="tp-sub">${esc(t.parts.intro)}</p><div class="tp-parts">${art ? `<div class="tp-art">${art}${t.parts.items.map((p, i) => `<button class="tp-dot" type="button" style="left:${Number(p.x)}%;top:${Number(p.y)}%" aria-label="${esc(p.name)}">${i + 1}</button>`).join('')}</div>` : ''}` +
    `<div class="tp-acc num">${t.parts.items.map((p, i) => `<details class="tp-part" name="tp-part"${i === 0 ? ' open' : ''}><summary><span class="tp-n">${i + 1}</span>${esc(p.name)}</summary><div class="tp-in"><p>${esc(p.text)}</p><p class="tp-get"><b>${esc(t.parts.askLabel || 'What to save or ask for')}:</b> ${esc(p.ask)}${/[.?!]$/.test(p.ask) ? '' : '.'}</p>${src(p.src)}${local(p)}</div></details>`).join('')}</div></div></section>`;
  const used = [...new Set(t.clock.items.flatMap((c) => c.src || []))];
  const clock = `<section id="proof"><h2>${esc(t.clock.h2)}</h2><p class="tp-sub">${esc(t.clock.intro)}</p><ol class="tp-clock" style="--n:${t.clock.items.length}">${t.clock.items.map((c) => `<li><b>${esc(c.t)}</b>${esc(c.text)}${local(c, 'span')}</li>`).join('')}</ol><p class="tp-after">${esc(t.clock.after)}</p>${src(used)}</section>`;
  const week = `<div><h2>${esc(t.week.h2)}</h2><ul class="tp-list">${t.week.items.map(([a, b]) => `<li><b>${esc(a)}</b> ${esc(b)}</li>`).join('')}</ul></div>`;
  const ask = `<div><h2>${esc(t.ask.h2)}</h2><ol class="tp-list">${t.ask.items.map((q) => `<li>${esc(q)}</li>`).join('')}</ol><button class="tp-copy" type="button">Copy the questions</button></div>`;
  const lookup = [].concat(t.lookup || []).map((l, i) => `<section${i ? '' : ' id="look-up"'}><h2>${esc(l.h2)}</h2><p class="tp-after" style="margin-top:0">${esc(l.text)}</p>${l.links ? `<ul class="tp-links">${l.links.map(([name, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(name)}</a></li>`).join('')}</ul>` : ''}${src(l.src)}</section>`).join('');
  const articles = reads.length ? `<section id="read"><h2>${esc(t.reads.h2)}</h2><p class="tp-sub" style="margin-bottom:0">${esc(t.reads.intro)}</p><div class="tp-reads">${reads.map((r) => `<article class="tp-read">${r.image && safePostUrl(r.image) ? `<img src="${esc(r.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div><small>${esc(r.firmName)}${dateOf(r.publishedAt) ? `, ${dateOf(r.publishedAt)}` : ''}</small><h3><a href="${esc(storyPath(r.firmSlug, r.id, r.title))}">${esc(r.title)}</a></h3><p>${esc(r.note)}</p></div></article>`).join('')}</div></section>` : '';
  const faq = `<section id="questions"><h2>Common questions</h2><div class="tp-acc">${t.faqs.map((f, i) => `<details class="tp-faq" id="q${i + 1}"><summary>${esc(f.q)}</summary><div class="tp-in"><p>${esc(f.a)}</p>${src(f.src)}${local(f)}</div></details>`).join('')}</div></section>`;
  const near = TOPICS.filter((x) => x.caseType === t.caseType && x.path !== t.path);
  const end = `<section id="next"><h2>Still looking?</h2><div class="tp-end"><a href="${esc(t.parent.href)}"><b>${esc(t.end.title)}</b>${esc(t.end.text)}</a><a href="/list-your-firm"><b>Do you take these cases?</b>List your firm on LawDB for free.</a></div>${near.length ? `<ul class="tp-links">${near.map((x) => `<li><a href="${esc(x.path)}">${esc(x.h1.replace(/ in Canada$/, ''))}</a></li>`).join('')}</ul>` : ''}</section>`;
  const sources = `<section class="tp-sources tp-acc" id="sources"><details><summary>Where this comes from</summary><div class="tp-in"><p style="margin:0 0 12px">${esc(t.sourcesIntro)} Checked in ${esc(t.checked)}. ${esc(t.rulesMissing)}</p><ul>${Object.values(t.sources).map(([name, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(name)}</a></li>`).join('')}</ul></div></details></section>` +
    `<p class="tp-small">This is general information, not legal advice. Rules change and every ${esc(t.every)} is different, so talk to a lawyer about yours. LawDB is a directory, not a law firm, and being listed here isn&#x27;t a recommendation.</p>`;

  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: t.parent.name, item: origin + t.parent.href }, { '@type': 'ListItem', position: 2, name: t.name, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: t.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ...(n ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: t.h1, numberOfItems: n, itemListElement: firms.slice(0, LISTED).map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: f.name, url: origin + firmPath(f) })) }] : []),
  ];
  return ['<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + C.FAVICONS + '\n' + ADSENSE_HEAD + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(desc)}">`, `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(canonical)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="https://lawdb.ca/images/og-lawdb.jpg"><meta name="twitter:card" content="summary_large_image">`,
    ...ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
    C.STYLE + CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
    '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
    `<main class="tp" id="tp"><p class="tp-crumb"><a href="${esc(t.parent.href)}">${esc(t.parent.name)}</a> &rsaquo; ${esc(t.name)}</p><h1>${esc(t.h1)}</h1><p class="tp-lede">${esc(t.lede)}</p>`,
    `<section class="first" id="firms">${kinds}<p class="tp-q">${esc(t.placeQuestion)}</p>${chips}${rules}${calc}${list}</section>`,
    parts, clock, `<section class="tp-two">${week}${ask}</section>`, lookup, articles, faq, end, sources, '</main>',
    '  ' + C.FOOTER, `<script>${JS}</script>`, '</body>\n</html>\n'].join('\n');
}
