// Builds data/ai-knowledge.json: the passages LawDB AI is allowed to answer legal questions from (13 December 2026, the owner: "advanced AI").
// Only LawDB's own pages go in: the guides in data/guides/*.json (the sections, the key facts and the FAQs) and the ten case-type pages in
// data/case-types.json (what a lawyer does, when to call one, how it differs by province, the FAQs). Nothing from a firm's own site, nothing from the
// model. Every passage knows the page it came from (`u`), so every answer can link its source.
//   node scripts/build-ai-knowledge.mjs          rewrites data/ai-knowledge.json
//   node scripts/build-ai-knowledge.mjs --check  fails if it is out of date (a guide or a case-type page changed and this was not run)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';

const CHECK = process.argv.includes('--check');
const OUT = 'data/ai-knowledge.json';
const MAX = 1100; // characters in one passage
// a guide's area, as written in its json, to the case type the chat uses (data/case-types.json)
const AREA_TO_CASE = { 'Family Law': 'family', 'Civil Litigation': 'litigation', 'Wills & Estates': 'wills', 'Real Estate': 'realestate', 'Employment Law': 'employment', 'Personal Injury': 'injury', 'Criminal Defence': 'criminal', 'Immigration Law': 'immigration', 'Business Law': 'business', 'Traffic and Provincial Offences': 'traffic' };

// markdown the pages use (**bold**, [text](url)) reduced to plain text; passages are read by a model and shown as plain text
const plainText = (s) => String(s || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
const sentenceCase = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// split long text at sentence ends so a passage stays under MAX characters
function split(text) {
  if (text.length <= MAX) return [text];
  const out = []; let cur = '';
  for (const s of text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [text]) {
    if ((cur + s).length > MAX && cur) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const blockText = (b) => {
  if (b.p) return plainText(b.p);
  if (b.note) return plainText(b.note);
  if (b.ul || b.ol) return (b.ul || b.ol).map((x) => plainText(x).replace(/[.;]+$/, '')).join('; ') + '.';
  if (b.table) return b.table.rows.map((r) => r.map((c, i) => `${plainText(b.table.head[i])}: ${plainText(c)}`).join('; ')).join('. ') + '.';
  return '';
};

export function buildKnowledge() {
  const chunks = [];
  const add = (u, t, h, text, w, a, c) => { for (const x of split(plainText(text))) if (x.length >= 40) chunks.push({ u, t, h: plainText(h), x, w, a, c }); };

  // the guides
  for (const f of readdirSync('data/guides').filter((n) => n.endsWith('.json')).sort()) {
    const g = JSON.parse(readFileSync(`data/guides/${f}`, 'utf8'));
    const u = `/blog/${g.slug}`, t = g.seoTitle || g.title, w = g.place || 'Canada', a = g.area || '', c = AREA_TO_CASE[a];
    if (!c) throw new Error(`guide ${g.slug}: area "${a}" has no case type in AREA_TO_CASE`);
    add(u, t, 'Overview', g.lead, w, a, c);
    if (g.facts && g.facts.length) add(u, t, 'Key facts', g.facts.map((x) => `${plainText(x.k)}: ${plainText(x.v)}`).join(' '), w, a, c);
    for (const s of g.sections || []) add(u, t, s.h, (s.blocks || []).map(blockText).filter(Boolean).join(' '), w, a, c);
    for (const q of g.faqs || []) add(u, t, q.q, q.a, w, a, c);
  }

  // the ten case-type pages (general, all of Canada)
  const types = JSON.parse(readFileSync('data/case-types.json', 'utf8')).types;
  for (const id of Object.keys(types).sort()) {
    const c = types[id], u = `/${c.slug}`, t = c.h1 || c.name, w = 'Canada', a = c.name;
    add(u, t, `What a ${c.noun} does`, `${c.lede} ${(c.does || []).join(' ')}`, w, a, id);
    if (c.when && c.when.length) add(u, t, `When to call a ${c.noun}`, c.when.join(' '), w, a, id);
    if (c.differ) add(u, t, 'How it differs across Canada', c.differ, w, a, id);
    for (const q of c.faqs || []) add(u, t, q.q, q.a, w, a, id);
  }
  return chunks.map((c, i) => ({ i, ...c }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const json = JSON.stringify(buildKnowledge(), null, 1) + '\n';
  const old = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (CHECK) {
    if (old !== json) { console.error(`${OUT} is out of date: a guide or a case-type page changed.\n  run: node scripts/build-ai-knowledge.mjs`); process.exit(1); }
    console.log(`AI knowledge: ${JSON.parse(json).length} passages, up to date`);
  } else if (old !== json) { writeFileSync(OUT, json); console.log(`wrote ${OUT} (${JSON.parse(json).length} passages)`); }
  else console.log(`${OUT} already up to date (${JSON.parse(json).length} passages)`);
}
