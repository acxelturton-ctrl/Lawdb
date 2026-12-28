// The search box's index (GET /api/search-index): what a visitor may type that the firm list cannot answer. Everything in it is on a public page already: the lawyers a firm's profile
// names (with the picture shown there), the areas of law and languages under "At a glance", and the titles of the guides. It is a file of its own so that the firm list stays small: suggest.js fetches it with the first letters typed.
//   { firms: [slug], people: [[name, firm, address of their own page?, picture?]], areas: [[label, firm, firm, ...]], langs: { Punjabi: [firm, ...] }, guides: [[title, path]] }   (firm: a place in `firms`)
import { cleanDetails } from './details.js';
import { lawyersOf, lawyerHasPage, shortPhoto } from './lawyers.js';
import { lawyerDirectory } from './lawyer-address.js';

export function buildSearchIndex(records, posts = [], dir = null) {
  const firms = [], people = [], areas = new Map(), langs = {};
  for (const f of records) {
    const d = cleanDetails(f.details) || {}, own = (dir && dir.byFirm.get(f.slug)) || {};
    const names = new Map(); // a lawyer named twice (in the list and under "At a glance") counts once
    if (!f.lawyersOff) {
      for (const l of lawyersOf(f).slice(0, 60)) names.set(l.name.toLowerCase(), [l.name, (lawyerHasPage(l) && own[l.slug]) || '', shortPhoto(l.photo)]);
      for (const l of d.lawyers || []) if (!names.has(l.name.toLowerCase())) names.set(l.name.toLowerCase(), [l.name]);
    }
    if (!names.size && !(d.areas || []).length && !(d.languages || []).length) continue;
    const i = firms.push(f.slug) - 1;
    for (const [name, page, pic] of names.values()) people.push(pic ? [name, i, page || '', pic] : page ? [name, i, page] : [name, i]);
    for (const a of d.areas || []) { const k = a.toLowerCase(); if (!areas.has(k)) areas.set(k, [a]); if (areas.get(k).at(-1) !== i) areas.get(k).push(i); }
    for (const l of d.languages || []) { const k = l === 'Persian' ? 'Farsi' : l; if (k !== 'English') { langs[k] = langs[k] || []; if (langs[k].at(-1) !== i) langs[k].push(i); } }
  }
  return { firms, people, areas: [...areas.values()], langs, guides: posts.filter((p) => p && p.slug && p.title).map((p) => [p.title, `blog/${p.slug}`]) };
}

export async function searchIndexBody(env) {
  const [firms, posts, dir] = await Promise.all([
    env.DB.prepare("SELECT data FROM firms WHERE status = 'live' ORDER BY rowid").all(),
    env.DB.prepare('SELECT data FROM blog_posts ORDER BY sort_order').all(),
    lawyerDirectory(env).catch(() => null),
  ]);
  return JSON.stringify(buildSearchIndex(firms.results.map((r) => JSON.parse(r.data)), posts.results.map((r) => JSON.parse(r.data)), dir));
}
