// The thin older blog posts kept out of search (data/blog-noindex.json, scripts/apply-blog-noindex.mjs): they are noindex, out of the sitemap, still reachable, and
// none of them has been rewritten as a guide without leaving the list.
//   node --no-warnings scripts/test-blog-noindex.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const words = (html) => html.slice(html.indexOf('<div class="wrap">'), html.indexOf('<footer')).replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

const list = JSON.parse(read('data/blog-noindex.json')).posts;
const sitemap = read('sitemap.xml'), blog = read('blog.html') + read('grow-your-practice.html'); // the lists people browse: /blog and /grow-your-practice
const guideSlugs = new Set(readdirSync(new URL('../data/guides', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')));

ok(list.length >= 10 && new Set(list.map((p) => p.path)).size === list.length, 'the list has the posts, each once');
for (const { path } of list) {
  const slug = path.split('/').pop();
  const page = existsSync(new URL(`../${path}.html`, import.meta.url)) ? read(`${path}.html`) : '';
  ok(!!page, `${path}: the page exists`);
  ok(/<meta name="robots" content="noindex,follow">/.test(page) && !/content="index/.test(page), `${path}: noindex, follow`);
  ok(!sitemap.includes(`<loc>https://lawdb.ca/${path}</loc>`), `${path}: not in the sitemap`);
  ok(blog.includes(`href="/${path}"`), `${path}: still on /blog or /grow-your-practice, so people can find it`);
  ok(words(page) < 1000, `${path}: still a short post (${words(page)} words); once it is rewritten as a guide, take it off the list`);
  ok(!guideSlugs.has(slug), `${path}: not a guide`);
}
ok([...guideSlugs].every((s) => sitemap.includes(`<loc>https://lawdb.ca/blog/${s}</loc>`)), 'every guide is in the sitemap');
ok(/data\/blog-noindex\.json/.test(read('docs/ARCHITECTURE.md')), 'the architecture notes describe the list');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nblog noindex checks passed');
