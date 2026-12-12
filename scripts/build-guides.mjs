// LawDB guides: long, sourced guides to a legal topic, one JSON file each in data/guides/<slug>.json. This script writes the page (blog/<slug>.html), the card on
// /blog (between the guides markers) and the address in sitemap.xml. It is safe to run again: nothing changes unless a guide file or the template changed.
//   node scripts/build-guides.mjs          write everything
//   node scripts/build-guides.mjs --check  fail if a page, the blog list or the sitemap is out of date (part of npm run check)
//
// A guide file:
//   { slug, title, seoTitle (the search title, about 60 characters), description (meta, up to 160 characters), date, updated, area ("Wills & Estates"), place ("Ontario"), practice: { label, href },
//     lead (the opening paragraph), facts: [{ k, v }] (the short version, shown as tiles), checkedOn ("November 27, 2026"),
//     sections: [{ h, blocks: [{ p } | { ul: [] } | { ol: [] } | { table: { head: [], rows: [[]] } } | { note }] }],
//     faqs: [{ q, a }], sources: [{ label, url, note }], related: [slug, ...] (other guides), whenToCall: [] (reasons to see a lawyer),
//     reviewer: { name, href, role, date } (optional: add it once a licensed lawyer has read the guide; it shows on the page) }
// Text may use **bold** and [text](https://link) or [text](/path); everything else is escaped. There is no picture: a guide is words, tables and sources.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const TEMPLATE = join(ROOT, 'blog/losing-your-job-in-alberta-notice-and-severance.html'); // the site's current blog page: its head styles, menu and footer are reused as they are
const SHARE_IMAGE = 'https://lawdb.ca/images/og-lawdb.jpg';
const MARK_A = '<!-- guides:start -->', MARK_B = '<!-- guides:end -->';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// **bold** and [text](url): the rest is plain text
const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (m, t, u) => `<a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);
const plain = (s) => String(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
const prettyDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

function blocks(list) {
  return list.map((b) => {
    if (b.p) return `<p>${inline(b.p)}</p>`;
    if (b.ul) return `<ul>${b.ul.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
    if (b.ol) return `<ol>${b.ol.map((x) => `<li>${inline(x)}</li>`).join('')}</ol>`;
    if (b.note) return `<div class="g-note">${inline(b.note)}</div>`;
    if (b.table) return `<div class="g-table"><table><thead><tr>${b.table.head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    throw new Error('unknown block ' + JSON.stringify(b).slice(0, 60));
  }).join('\n    ');
}

const GUIDE_CSS = `
  .g-lead{ font-size:18px; line-height:1.7; color:#3a3a3a; margin:0 0 22px; }
  .g-facts{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin:0 0 26px; }
  .g-facts.n4{ grid-template-columns:repeat(2,1fr); }
  @media (max-width:640px){ .g-facts, .g-facts.n4{ grid-template-columns:1fr; } }
  .g-facts div{ background:var(--card); border:1px solid var(--line); border-top:3px solid var(--brass); border-radius:8px; padding:14px 16px; }
  .g-facts b{ display:block; font-family:'Source Serif 4',serif; font-size:21px; color:var(--ink); margin:0 0 4px; }
  .g-facts span{ display:block; font-size:13.5px; line-height:1.55; color:var(--ink-soft); }
  .g-table{ overflow-x:auto; margin:0 0 22px; }
  .g-table table{ border-collapse:collapse; width:100%; font-size:14px; background:var(--card); }
  .g-table th{ text-align:left; background:#f7f1e0; color:var(--ink); font-weight:700; padding:9px 10px; border:1px solid var(--line); }
  .g-table td{ padding:9px 10px; border:1px solid var(--line); vertical-align:top; line-height:1.55; }
  .g-table td:last-child{ white-space:nowrap; width:1%; }
  .g-table td:first-child:not(:last-child){ width:26%; }
  .g-note{ background:var(--cream); border:1px solid var(--line); border-left:3px solid var(--brass); border-radius:6px; padding:12px 16px; margin:0 0 20px; font-size:14.5px; line-height:1.65; color:#3a3a3a; }
  .post-body ol{ margin:0 0 18px; padding-left:22px; }
  .post-body li{ margin:0 0 8px; }
  .g-check{ font-size:13px; color:var(--ink-soft); margin:0 0 22px; }
  .g-src{ margin:34px 0 0; }
  .g-src h2{ font-family:'Source Serif 4',serif; font-size:19px; margin:0 0 10px; }
  .g-src li{ font-size:14px; line-height:1.6; color:#3a3a3a; margin:0 0 8px; }
  .g-src a{ color:var(--brass-deep); font-weight:600; }
`;

export function loadGuides() {
  const dir = join(ROOT, 'data/guides');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
}

export function guidePage(g, all, tpl) {
  const url = `https://lawdb.ca/blog/${g.slug}`;
  const firstLd = tpl.indexOf('<script type="application/ld+json">');
  const beforeLd = tpl.slice(0, firstLd)
    // the search title is short enough to show whole (60 or so characters); the page's own headline can be longer
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(plain(g.seoTitle || g.title))} | LawDB</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(g.description)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(plain(g.seoTitle || g.title))}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(g.description)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
    // the site's one share picture (1200 x 630, nothing on it that can go out of date), as on every other page (scripts/apply-open-graph.mjs)
    .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${SHARE_IMAGE}">\n<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`)
    .replace(/<meta name="twitter:card" content="[^"]*">/, `<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${SHARE_IMAGE}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  const article = {
    '@context': 'https://schema.org', '@type': 'Article', headline: plain(g.title), description: g.description, datePublished: g.date, dateModified: g.updated || g.date,
    author: { '@type': 'Organization', name: 'LawDB.ca' }, publisher: { '@type': 'Organization', name: 'LawDB.ca' }, mainEntityOfPage: url, url, image: SHARE_IMAGE, inLanguage: 'en-CA', articleSection: g.area,
    about: g.place,
  };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faqs.map((f) => ({ '@type': 'Question', name: plain(f.q), acceptedAnswer: { '@type': 'Answer', text: plain(f.a) } })) };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', 'https://lawdb.ca/'], ['Blog', 'https://lawdb.ca/blog'], [plain(g.title), url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  const ld = [article, faq, crumbs].map((o) => `<script type="application/ld+json">\n${JSON.stringify(o, null, 2)}\n</script>`).join('\n');

  // everything between the last structured-data block and </head> (the page's stylesheet) is kept, with the guide styles added after it
  const afterHead = tpl.slice(tpl.lastIndexOf('</script>', tpl.indexOf('</head>')) + '</script>'.length, tpl.indexOf('</head>'));
  const headTail = afterHead + `<style>${GUIDE_CSS}</style>\n`;
  const bodyStart = tpl.indexOf('<body');
  const wrapAt = tpl.indexOf('<div class="wrap">');
  const footer = tpl.slice(tpl.indexOf('<footer'));
  const related = (g.related || []).map((s) => all.find((x) => x.slug === s)).filter(Boolean);
  const more = related.length ? `<div class="more"><h2>More guides</h2>${related.map((r) => `<a href="/blog/${r.slug}">${inline(r.title)}<span>${esc(r.area)} &middot; ${esc(r.place)}</span></a>`).join('')}</div>` : '';

  const body = `<div class="wrap">
  <div class="crumb"><a href="/">Home</a> &rsaquo; <a href="/blog">Blog</a> &rsaquo; ${esc(g.area)}</div>
  <div class="post-meta"><span class="city-pill">${esc(g.place)} &middot; ${esc(g.area)}</span> &middot; ${prettyDate(g.date)}${g.updated && g.updated !== g.date ? ` &middot; updated ${prettyDate(g.updated)}` : ''}</div>
  <h1>${inline(g.title)}</h1>
  <p class="g-lead">${inline(g.lead)}</p>
  <div class="g-facts n${g.facts.length}">${g.facts.map((f) => `<div><b>${inline(f.k)}</b><span>${inline(f.v)}</span></div>`).join('')}</div>
  <p class="g-check">Checked against the law itself on ${esc(g.checkedOn)}. Written by the LawDB team.${g.reviewer ? ` Reviewed by ${g.reviewer.href ? `<a href="${esc(g.reviewer.href)}">${esc(g.reviewer.name)}</a>` : esc(g.reviewer.name)}${g.reviewer.role ? `, ${esc(g.reviewer.role)}` : ''}${g.reviewer.date ? `, on ${esc(g.reviewer.date)}` : ''}.` : ''} This is general information, not legal advice.</p>
  <div class="post-body">
${g.sections.map((s) => `    <h2>${inline(s.h)}</h2>\n    ${blocks(s.blocks)}`).join('\n')}
  </div>
  ${g.whenToCall ? `<div class="post-cta"><h3>When it is worth talking to a lawyer</h3><ul style="margin:8px 0 0;padding-left:20px;font-size:14.5px;line-height:1.7;color:#3a3a3a;">${g.whenToCall.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></div>` : ''}
  <div class="faq"><h2>Frequently asked questions</h2>${g.faqs.map((f) => `<div class="q"><h3>${inline(f.q)}</h3><p>${inline(f.a)}</p></div>`).join('')}</div>
  <div class="post-cta"><h3>${esc(g.practice.label)}</h3><p>Compare real firms by city, with their public Google ratings. <a href="${esc(g.practice.href)}">${esc(g.practice.cta || 'See the firms')}</a></p></div>
  <div class="g-src"><h2>Sources</h2><ul>${g.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>${s.note ? ` &mdash; ${inline(s.note)}` : ''}</li>`).join('')}</ul></div>
  ${more}
  <div class="fine">General information for readers in ${esc(g.place)}, not legal advice for any specific situation. Laws, thresholds and deadlines change, so confirm current rules with a lawyer before relying on anything above. LawDB is an independent directory.</div>
</div>
`;
  return beforeLd + ld + headTail + '</head>\n' + tpl.slice(bodyStart, wrapAt) + body + footer;
}

const card = (g) => `    <a class="card" href="/blog/${g.slug}"><div class="card-banner" style="background:#f7f1e0;border-bottom:3px solid #c9a050;height:auto;padding:14px 18px;"><span style="color:#2a2a2a;">${esc(g.place)} &middot; ${esc(g.area)}</span></div><div class="card-body"><h2>${inline(g.title)}</h2><p>${esc(g.description)}</p></div></a>`;
const urlEntry = (g) => `  <url>\n    <loc>https://lawdb.ca/blog/${g.slug}</loc>\n    <lastmod>${g.updated || g.date}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`;

function main() {
const guides = loadGuides();
const tpl = readFileSync(TEMPLATE, 'utf8');
const out = [];
for (const g of guides) {
  for (const need of ['slug', 'title', 'description', 'date', 'area', 'place', 'lead', 'facts', 'checkedOn', 'sections', 'faqs', 'sources', 'practice']) if (!g[need]) throw new Error(`${g.slug || '(no slug)'}: missing ${need}`);
  if (g.description.length > 160) throw new Error(`${g.slug}: the description is ${g.description.length} characters, 160 at most`);
  out.push([`blog/${g.slug}.html`, guidePage(g, guides, tpl)]);
}

// /blog: the guide cards sit between the markers, above the older cards
let blog = readFileSync(join(ROOT, 'blog.html'), 'utf8');
if (!blog.includes(MARK_A)) blog = blog.replace('<div class="grid">', `<div class="grid">\n    ${MARK_A}\n    ${MARK_B}`);
blog = blog.replace(new RegExp(`${MARK_A}[\\s\\S]*?${MARK_B}`), `${MARK_A}\n${guides.map(card).join('\n')}\n    ${MARK_B}`);
// a guide written over an older post (same address) replaces that post's card instead of sitting beside it
for (const g of guides) blog = blog.replace(new RegExp(`^    <a class="card" href="/blog/${g.slug}">(?:(?!</a>).)*</a>\n`, 'gm'), (m) => (m.includes('card-banner') && m.includes('c9a050;height:auto') ? m : ''));
out.push(['blog.html', blog]);

// sitemap.xml: one entry per guide, replaced in place when it is there already
let map = readFileSync(join(ROOT, 'sitemap.xml'), 'utf8');
for (const g of guides) {
  const re = new RegExp(`  <url>\\n    <loc>https://lawdb\\.ca/blog/${g.slug}</loc>[\\s\\S]*?</url>`);
  map = re.test(map) ? map.replace(re, urlEntry(g)) : map.replace('</urlset>', `${urlEntry(g)}\n</urlset>`);
}
out.push(['sitemap.xml', map]);

let stale = 0;
for (const [file, text] of out) {
  const path = join(ROOT, file);
  const now = existsSync(path) ? readFileSync(path, 'utf8') : '';
  if (now === text) continue;
  if (CHECK) { console.error(`out of date: ${file}`); stale++; } else { writeFileSync(path, text); console.log(`wrote ${file}`); }
}
if (CHECK) { if (stale) { console.error('run: node scripts/build-guides.mjs'); process.exit(1); } console.log(`guides: ${guides.length} guide page(s), the blog list and the sitemap are up to date`); }
}

// run from the command line; importing this file (the test does) only loads loadGuides and guidePage
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
