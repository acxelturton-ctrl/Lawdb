// Study step for a case-topic page (/truck-accident-lawyers and the ones after it; src/lib/topics.js). Finds which listed firms have a page of their own about the topic, and saves what they
// wrote so a person can read it before anything is written for LawDB.
//
//   node scripts/study-topic.mjs <topic id> --firms firms.json --out <folder outside the repo>
//
// firms.json: [{ "slug", "province", "website" }], the live firms of the topic's parent case type (from the database: status 'live' and data LIKE '%"injury"%').
// Writes <out>/found.json (slug, province, url, title, words) and one text file per page under <out>/text/. The firms' words stay out of the repository: a topic page is written in our own
// words, says who it learned from and links to them. Only the slug and the address of a firm's page go into data/topics/<id>.json (`practice`).
//
// Manners: public pages only, at most four requests to a firm (robots.txt, home page, one sitemap, the page), nothing robots.txt disallows, no second try when a site says no.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i < 0 ? '' : args[i + 1] || ''; };
const id = args[0], firmsFile = opt('--firms'), out = opt('--out');
if (!id || id.startsWith('--') || !firmsFile || !out) { console.error('usage: node scripts/study-topic.mjs <topic id> --firms firms.json --out <folder>'); process.exit(1); }
const topic = JSON.parse(readFileSync(new URL(`../data/topics/${id}.json`, import.meta.url), 'utf8'));
const MATCH = new RegExp(topic.study.match, 'i'), SKIP = topic.study.skip ? new RegExp(topic.study.skip, 'i') : null;
const firms = JSON.parse(readFileSync(firmsFile, 'utf8'));
const UA = 'Mozilla/5.0 (compatible; directory-check/1.0)';
mkdirSync(`${out}/text`, { recursive: true });

async function get(url, max = 3_000_000) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xml;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(14000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { url: r.url, text: (await r.text()).slice(0, max) };
}
// the Disallow rules for everyone ("User-agent: *"); `*` matches anything and a final `$` the end of the address, as Google reads them
async function robots(origin) {
  const rules = [];
  try {
    let on = false;
    for (const line of (await get(`${origin}/robots.txt`, 200000)).text.split(/\r?\n/)) {
      const m = line.match(/^\s*(user-agent|disallow)\s*:\s*(\S*)/i);
      if (!m) continue;
      if (m[1].toLowerCase() === 'user-agent') on = m[2] === '*';
      else if (on && m[2]) rules.push(new RegExp('^' + m[2].replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$')));
    }
  } catch { /* no robots.txt: nothing is disallowed */ }
  return (path) => rules.some((r) => r.test(path));
}
const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&(?:#x27|apos|rsquo|lsquo);/gi, "'");
const strip = (h) => decode(h.replace(/<(script|style|noscript|svg|nav|header|footer|form)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<(h[1-6]|p|li|br|div|tr)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
// a page about the topic beats a news item about it: short addresses with no date and no blog folder come first
const rank = (u) => { const p = new URL(u).pathname; return (/blog|news|post|article|\/20\d\d\//i.test(p) ? 100 : 0) + p.split('/').filter(Boolean).length * 10 + p.length / 20; };

async function study(firm) {
  const home = new URL(firm.website), off = await robots(home.origin);
  if (off('/')) return { ...firm, note: 'robots.txt says no' };
  const { url: base, text } = await get(home.href);
  const host = new URL(base).hostname.replace(/^www\./, ''), found = new Map();
  const add = (href, label) => {
    let u; try { u = new URL(href, base); } catch { return; }
    u.hash = ''; u.search = '';
    if (u.hostname.replace(/^www\./, '') !== host || !/^https?:$/.test(u.protocol) || /\.(pdf|jpe?g|png|webp|svg)$/i.test(u.pathname)) return;
    let say; try { say = `${decodeURIComponent(u.pathname)} ${label}`; } catch { return; }
    if (!MATCH.test(say) || (SKIP && SKIP.test(say)) || off(u.pathname)) return;
    if (!found.has(u.href)) found.set(u.href, label.trim());
  };
  for (const m of text.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(m[1], decode(m[2].replace(/<[^>]+>/g, ' ')));
  let via = 'menu';
  if (!found.size) {
    via = 'sitemap';
    for (const s of ['page-sitemap.xml', 'sitemap.xml']) {
      try { const x = await get(`${new URL(base).origin}/${s}`); for (const m of x.text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/g)) add(m[1].trim(), ''); break; } catch { /* next one */ }
    }
  }
  const pick = [...found.keys()].sort((a, b) => rank(a) - rank(b))[0];
  if (!pick) return { ...firm, note: 'no page found' };
  const page = await get(pick), words = strip(page.text), title = decode((page.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  writeFileSync(`${out}/text/${firm.slug}.txt`, `${page.url}\n${title}\n\n${words}\n`);
  return { ...firm, url: page.url, title, words: words.split(/\s+/).length, via, others: found.size - 1 };
}

const results = [], queue = [...firms];
await Promise.all(Array.from({ length: 24 }, async () => {
  for (let f; (f = queue.shift());) results.push(await study(f).catch((e) => ({ ...f, note: String(e.message || e).slice(0, 80) })));
}));
results.sort((a, b) => (b.words || 0) - (a.words || 0) || a.slug.localeCompare(b.slug));
writeFileSync(`${out}/found.json`, JSON.stringify(results, null, 1));
const ok = results.filter((r) => r.url);
console.log(`${firms.length} firms read, ${ok.length} have a page about it`);
const why = {}; for (const r of results) if (!r.url) why[r.note] = (why[r.note] || 0) + 1;
console.log(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${n} ${k}`).join(', '));
