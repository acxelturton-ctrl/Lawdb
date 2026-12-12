// LawDB guides (data/guides/*.json, scripts/build-guides.mjs): every guide is long enough to be worth reading, names its sources, links only to pages that exist, and
// is on the blog list and in the sitemap. The bar was set after Google AdSense refused the site for low-value content (12 December 2026): the older blog posts run
// 400 to 500 words, so a guide must be a clear step up.
//   node --no-warnings scripts/test-guides.mjs
import { readFileSync, existsSync } from 'node:fs';
import { loadGuides } from './build-guides.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const words = (html) => html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

const guides = loadGuides();
ok(guides.length >= 3, 'there are guides');
const blog = read('blog.html'), sitemap = read('sitemap.xml');
const slugs = new Set(guides.map((g) => g.slug));
ok(slugs.size === guides.length, 'every guide has its own address');

for (const g of guides) {
  const page = existsSync(new URL(`../blog/${g.slug}.html`, import.meta.url)) ? read(`blog/${g.slug}.html`) : '';
  const body = page.slice(page.indexOf('<div class="wrap">'), page.indexOf('<footer'));
  ok(!!page, `${g.slug}: the page is built`);
  ok(words(body) >= 1500, `${g.slug}: at least 1,500 words of its own (${words(body)})`);
  const title = (page.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  ok(title.length >= 30 && title.length <= 65 && /\| LawDB$/.test(title), `${g.slug}: a search title of 65 characters or fewer, so Google shows it whole (${title.length})`);
  ok(!g.reviewer || (g.reviewer.name && g.reviewer.date), `${g.slug}: a reviewer, when named, has a name and a date`);
  ok(g.description.length <= 160 && g.description.length >= 80, `${g.slug}: a meta description of 80 to 160 characters (${g.description.length})`);
  ok(g.sources.length >= 2 && g.sources.every((s) => /^https:\/\/(www\.)?(ontario\.ca|toronto\.ca|canada\.ca|laws-lois\.justice\.gc\.ca|bclaws\.gov\.bc\.ca|kings-printer\.alberta\.ca|legisquebec\.gouv\.qc\.ca|canlii\.org)\//.test(s.url)), `${g.slug}: it names at least two official sources`);
  ok(g.faqs.length >= 5 && g.facts.length >= 3 && g.sections.length >= 4, `${g.slug}: five or more questions, three or more key facts, four or more sections`);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(g.date) && g.checkedOn, `${g.slug}: a date, and the day the law was last checked`);
  // every link on the page that stays on lawdb.ca goes to a page that exists
  const links = [...body.matchAll(/href="(\/[^"#?]*)"/g)].map((m) => m[1]).filter((h) => h !== '/');
  const missing = links.filter((h) => !(existsSync(new URL(`..${h}.html`, import.meta.url)) || existsSync(new URL(`..${h}/index.html`, import.meta.url))));
  ok(!missing.length, `${g.slug}: every internal link goes to a page that exists${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
  ok((g.related || []).every((s) => slugs.has(s)), `${g.slug}: related guides exist`);
  // structured data parses, and the page is indexable with its own canonical
  const ld = [...page.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
  ok(ld.length === 3 && ld.every(Boolean) && ld.some((o) => o['@type'] === 'Article') && ld.some((o) => o['@type'] === 'FAQPage') && ld.some((o) => o['@type'] === 'BreadcrumbList'), `${g.slug}: Article, FAQ and breadcrumb data are valid`);
  ok(page.includes(`<link rel="canonical" href="https://lawdb.ca/blog/${g.slug}">`) && /name="robots" content="index,follow/.test(page), `${g.slug}: indexable, with its own canonical`);
  ok(!/<img /.test(body), `${g.slug}: no picture (a guide is words, tables and sources)`);
  ok(!/<script/.test(body) && !/javascript:/i.test(body), `${g.slug}: nothing in the body can run`);
  ok(blog.includes(`href="/blog/${g.slug}"`) && sitemap.includes(`<loc>https://lawdb.ca/blog/${g.slug}</loc>`), `${g.slug}: on the blog list and in the sitemap`);
  // numbers in the tables are arithmetic, not typed from memory: the estate tax examples are checked here
  if (g.slug === 'ontario-wills-intestacy-probate') {
    const tax = (v) => (v <= 50000 ? 0 : Math.ceil((v - 50000) / 1000) * 15);
    ok(tax(50000) === 0 && tax(100000) === 750 && tax(250000) === 3000 && tax(500000) === 6750 && tax(1000000) === 14250 && tax(400000) === 5250, 'the estate administration tax examples add up');
    ok(/\$750/.test(body) && /\$3,000/.test(body) && /\$6,750/.test(body) && /\$14,250/.test(body) && /\$5,250/.test(body), 'the estate tax table shows those amounts');
    const sp = 350000, residue = 900000 - sp;
    ok(Math.round(residue / 3) === 183333 && Math.round(sp + residue / 3) === 533333, 'the spouse-and-two-children example adds up');
  }
}
// every guide has links pointing to it from the practice page of its case type (data/case-types.json, "guides"), not only from /blog
const types = JSON.parse(read('data/case-types.json')).types;
const linked = new Set();
for (const t of Object.values(types)) for (const slug of t.guides || []) {
  linked.add(slug);
  const page = existsSync(new URL(`../${t.slug}.html`, import.meta.url)) ? read(`${t.slug}.html`) : '';
  ok(slugs.has(slug) && page.includes(`href="/blog/${slug}"`) && /id="guides"/.test(page), `/${t.slug} links to its guide ${slug}`);
}
ok(guides.every((g) => linked.has(g.slug)), 'every guide is linked from a practice page');
ok(/<!-- guides:start -->[\s\S]*<!-- guides:end -->/.test(blog), 'the blog list has the guides section');
ok(/LawDB guides/.test(read('docs/ARCHITECTURE.md')), 'the architecture notes describe the guides');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nguide checks passed');
