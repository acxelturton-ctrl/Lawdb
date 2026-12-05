// Reads every firm's OWN website for the questions it answers itself, once, and keeps what passes the site's rules in data/firm-faqs.json ({ slug: { read: <date>, faqs: [{ q, a, url }] } }).
//   NODE_USE_ENV_PROXY=1 node scripts/find-firm-faqs.mjs [--limit=N] [--only=slug,slug] [--redo]
// The same reader the Worker runs for a listing that has just been approved (src/lib/faq-finder.js): the firm's own website only, an honest user agent, robots.txt honoured, at most four
// requests per firm, FAQPage markup, <details> blocks and question headings on a FAQ page, nothing with a phone number, a link, a price or a "call us". It can be stopped and started again:
// a firm already in the file is skipped (--redo reads it again). scripts/apply-firm-faqs.mjs turns the file into db/faqs-updates.sql.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadSiteFirms } from './lib/site-firms.mjs';
import { FAQ_EXTRA_FIRMS as EXTRA } from './lib/faq-extra.mjs';
import { findFaqs, cleanFaqs } from '../src/lib/faq-finder.js';

const OUT = 'data/firm-faqs.json';
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1];
const limit = Number(arg('limit')) || Infinity;
const only = arg('only') ? new Set(arg('only').split(',')) : null;
const redo = process.argv.includes('--redo');
const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};

const seen = new Set();
const firms = [...loadSiteFirms(), ...EXTRA].filter((f) => f.website && !seen.has(f.slug) && seen.add(f.slug) && (!only || only.has(f.slug)) && (redo || !done[f.slug]));
const todo = firms.slice(0, limit);
console.log(`${todo.length} firms to read (${Object.keys(done).length} already done)`);

const today = new Date().toISOString().slice(0, 10);
let n = 0, withFaqs = 0;
const save = () => writeFileSync(OUT, JSON.stringify(done, null, 1) + '\n');
const one = async (f) => {
  const r = await Promise.race([findFaqs({}, f.website), new Promise((res) => setTimeout(() => res({ candidates: [], pages: [], note: 'timeout' }), 45000))]);
  const list = cleanFaqs(r.candidates, { website: f.website, name: f.name });
  done[f.slug] = { read: today, ...(list ? { faqs: list } : {}) };
  if (list) withFaqs++;
  if (++n % 25 === 0) { save(); console.log(`${n}/${todo.length} read, ${withFaqs} with FAQs`); }
};
const queue = [...todo];
await Promise.all(Array.from({ length: 8 }, async () => { for (let f; (f = queue.shift()); ) { try { await one(f); } catch (e) { done[f.slug] = { read: today }; n++; } } }));
save();
console.log(`done: ${n} read, ${withFaqs} with FAQs`);
