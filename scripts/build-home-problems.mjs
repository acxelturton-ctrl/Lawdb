// "What's going on?" on the home page (index.html, between the <!--problems--> markers): everyday problems, not kinds of lawyer. A problem with a case page (src/lib/topics.js) opens a small
// panel under the row: what to do first (`home` in data/topics/<id>.json), a button to the page and one to its firms. The others fill the search bar above, which asks where the person is.
// Without scripts every tile is a plain link. The number of firms is filled in live (data-live="topic:<id>", src/routes/dynamic.js); the file itself carries none, so none can go stale.
//   node scripts/build-home-problems.mjs          rewrites the section
//   node scripts/build-home-problems.mjs --check  fails if it is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TOPICS } from '../src/lib/topics.js';

const svg = (d) => `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// in this order; { topic } is a case page, { kase, fill, say, kind } a search
export const PROBLEMS = [
  { topic: 'wrongful-dismissal', icon: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M9.5 11.5l5 5M14.5 11.5l-5 5"/>' },
  { topic: 'car-accidents', icon: '<path d="M4 17v-5l2-5h12l2 5v5M4 12h16"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>' },
  { topic: 'divorce', icon: '<circle cx="7.5" cy="7" r="3"/><circle cx="16.5" cy="7" r="3"/><path d="M2.5 19c0-3.5 2-5.5 5-5.5M21.5 19c0-3.5-2-5.5-5-5.5M12 11v9"/>' },
  { topic: 'immigration-refusals', icon: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M8.5 17h7"/>' },
  { topic: 'slip-and-fall', icon: '<circle cx="14.5" cy="4.5" r="2"/><path d="M12.5 8.5L8 12l4 2.5-2 4.5M12.5 8.5l4 3 3.5-.5M12 14.5l5 1.5M3 21h18"/>' },
  { topic: 'impaired-driving', icon: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 14.2v6.3M9.9 11.4l-6.2-1.9M14.1 11.4l6.2-1.9"/>' },
  { kase: 'realestate', fill: 'Real estate lawyer', say: "I'm buying a home", kind: 'Real estate', icon: '<path d="M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>' },
  { kase: 'wills', fill: 'Wills and estates lawyer', say: 'I need a will', kind: 'Wills and estates', icon: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>' },
  { kase: 'criminal', fill: 'Criminal defence lawyer', say: "I've been charged", kind: 'Criminal defence', icon: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16v.1"/>' },
  { kase: 'traffic', fill: 'Traffic ticket lawyer', say: 'I got a ticket', kind: 'Traffic tickets', icon: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>' },
];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&rsquo;');

export function problemsHtml() {
  const topic = (id) => { const t = TOPICS.find((x) => x.id === id); if (!t || !t.home) throw new Error(`no home panel for ${id}`); return t; };
  const tiles = PROBLEMS.map((p) => {
    if (!p.topic) return `<li><a href="/find-lawyers?case=${p.kase}" data-say="${esc(p.fill)}">${svg(p.icon)}<b>${esc(p.say)}</b><small>${esc(p.kind)}</small></a></li>`;
    const t = topic(p.topic);
    return `<li><a href="${t.path}" data-open="wg-${t.id}">${svg(p.icon)}<b>${esc(t.home.say)}</b><small>${esc(t.home.kind)}</small></a></li>`;
  });
  const panels = PROBLEMS.filter((p) => p.topic).map((p) => {
    const t = topic(p.topic), h = t.home;
    return `<div class="wg-p" id="wg-${t.id}" hidden><div><h3>${esc(h.h)}</h3><ol>${h.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${h.also ? `<p>${esc(h.also[0])} <a href="${esc(h.also[1])}">See what to do</a></p>` : ''}</div>` +
      `<div class="wg-go"><a class="on" href="${t.path}">See what to do next</a><a href="${t.path}#firms">See the <span data-live="topic:${t.id}"></span> firms</a></div></div>`;
  });
  return `<ul class="wg-row" id="wgRow">${tiles.join('')}</ul>${panels.join('')}`;
}

export const inPage = (html) => html.replace(/<!--problems-->[\s\S]*?<!--\/problems-->/, () => `<!--problems-->${problemsHtml()}<!--/problems-->`);

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const was = readFileSync('index.html', 'utf8'), now = inPage(was);
  if (!was.includes('<!--problems-->')) { console.error('index.html has no <!--problems--> markers'); process.exit(1); }
  if (process.argv.includes('--check')) { if (was !== now) { console.error('index.html: "What\'s going on?" is out of date. Run node scripts/build-home-problems.mjs'); process.exit(1); } console.log('home page problems up to date'); } else { writeFileSync('index.html', now); console.log(was === now ? 'nothing to change' : 'index.html updated'); }
}
