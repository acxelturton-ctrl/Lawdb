// Builds the national case-type guide pages (/family-lawyers, /criminal-defence-lawyers ... ten of them) from data/case-types.json, the
// case-type tiles in the hero of /find-lawyers (between <!--case-cards--> markers) and the "Or pick a case type" list on the
// home page (index.html, between <!--home-cases--> markers; the icons are symbols in the page's own sprite). Each guide is answer-first, general
// information about one kind of case, with plain links down to every province page and city page that exists for it, so the national page,
// the province page and the city page of a case type form one chain: /family-lawyers -> /ontario/family-lawyers -> /ontario/toronto/family-lawyers.
//   node scripts/build-case-pages.mjs          rewrites the pages and the cards
//   node scripts/build-case-pages.mjs --check  fails if anything is out of date
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { loadSiteFirms } from './lib/site-firms.mjs';

const CHECK = process.argv.includes('--check');
const DATA = JSON.parse(readFileSync('data/case-types.json', 'utf8'));
const TYPES = Object.entries(DATA.types);
const SHELL = readFileSync('scripts/case-page.shell.html', 'utf8');
const SITE = 'https://lawdb.ca';
const PROVINCES = [['ontario', 'Ontario'], ['quebec', 'Quebec'], ['british-columbia', 'British Columbia'], ['alberta', 'Alberta'], ['manitoba', 'Manitoba']];
const CODE = { ontario: 'ON', quebec: 'QC', 'british-columbia': 'BC', alberta: 'AB', manitoba: 'MB' };
const FIRMS = JSON.parse(readFileSync('firms_data.json', 'utf8'));
const SITE_FIRMS = loadSiteFirms(); // the firm a guide features (`spotlight`) is read from the same data the city pages use, so its rating can never differ from them
// a province block lists at most this many cities (the cities that have a page of their own for this kind of case always count, the rest fill what is left)
const MAX_CITIES = 24;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const unesc = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const indexable = (html) => !/<meta[^>]+name="robots"[^>]+noindex/i.test(html);
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

// the province pages and city pages that exist (and are indexable) for one case type, with the heading each page uses
function pagesFor(slug, id, name) {
  const out = [];
  for (const [dir, name] of PROVINCES) {
    const h1Of = (file) => {
      if (!existsSync(file)) return null;
      const html = readFileSync(file, 'utf8');
      const h = html.match(/<h1[^>]*>([^<]+)<\/h1>/);
      return h && indexable(html) ? unesc(h[1].trim()) : null;
    };
    const prov = h1Of(`${dir}/${slug}.html`);
    const cities = [];
    if (existsSync(dir)) {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (!d.isDirectory() || !existsSync(`${dir}/${d.name}/index.html`)) continue;
        const hub = readFileSync(`${dir}/${d.name}/index.html`, 'utf8').match(/<h2>Law firms in ([^<,]+), ([^<]+)<\/h2>/);
        const label = h1Of(`${dir}/${d.name}/${slug}.html`);
        if (hub && label) cities.push({ city: unesc(hub[1]), label, href: `/${dir}/${d.name}/${slug}` });
      }
    }
    // A city with firms for this kind of case but no page of its own for it (a small practice area, a small city) is still listed, and opens the Find page already
    // narrowed to that city and case, so "browse by city" never comes up empty for a province that has firms (the pages that exist are linked first and always kept).
    const have = new Set(cities.map((c) => c.city.toLowerCase()));
    const counts = new Map();
    for (const f of FIRMS) if (f.province === CODE[dir] && (f.caseTypes || []).includes(id) && f.city) counts.set(f.city, (counts.get(f.city) || 0) + 1);
    const extra = [...counts].filter(([city]) => !have.has(city.toLowerCase())).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en')).slice(0, Math.max(0, MAX_CITIES - cities.length));
    for (const [city] of extra) cities.push({ city, label: `${name} lawyers in ${city}`, href: `/find-lawyers?case=${id}&city=${encodeURIComponent(city)}&province=${CODE[dir]}`, find: true });
    cities.sort((a, b) => a.city.localeCompare(b.city, 'en'));
    if (prov || cities.length) out.push({ dir, name, prov: prov ? { label: prov, href: `/${dir}/${slug}` } : null, cities });
  }
  return out;
}

const EXTRA_CSS = `<style>
  /* the guide reads like a blog post: a headline, a photo, one readable column and a sticky side card (palette colours only) */
  .cg-wrap{ max-width:1100px; margin:0 auto; padding:0 20px; }
  .cg-top{ background:#fffdf8; padding:26px 0 0; }
  .cg-crumb{ margin:0 0 18px; font-size:12.5px; color:#5f5f5f; }
  .cg-crumb a{ color:#c9a050; text-decoration:none; }
  .cg-eyebrow{ margin:0 0 10px; font:600 12px/1.6 Inter,sans-serif; letter-spacing:.2em; text-transform:uppercase; color:#c9a050; }
  .cg-top h1{ margin:0 0 14px; font:700 clamp(32px,6.6vw,54px)/1.08 'Source Serif 4',serif; letter-spacing:-.01em; color:#2a2a2a; max-width:17em; text-wrap:balance; }
  .cg-meta{ display:flex; flex-wrap:wrap; gap:4px 16px; margin:0; padding:0; list-style:none; font:500 13.5px/1.5 Inter,sans-serif; color:#5f5f5f; }
  .cg-feature{ margin:0 0 24px; }
  .cg-feature img{ display:block; width:100%; height:auto; aspect-ratio:16 / 9; object-fit:cover; object-position:50% 62%; border-radius:18px; }
  .cg-layout{ max-width:1100px; margin:0 auto; padding:30px 20px 10px; display:grid; grid-template-columns:minmax(0,1fr); gap:30px; }
  .cg-article{ font-size:17px; line-height:1.75; color:#3a3a3a; min-width:0; }
  .cg-lede{ margin:0 0 22px; font:400 clamp(19px,2.4vw,22px)/1.6 'Source Serif 4',serif; color:#2a2a2a; }
  .cg-cta{ display:flex; flex-wrap:wrap; align-items:center; gap:12px 22px; margin:0 0 6px; }
  .cg-btn{ display:inline-flex; align-items:center; justify-content:center; min-height:52px; padding:0 28px; border-radius:999px; background:linear-gradient(180deg,#e2bd6a 0%,#c9a050 100%); color:#2a2a2a; font:600 16.5px Inter,sans-serif; text-decoration:none; box-shadow:0 8px 20px rgba(42,42,42,0.2); }
  .cg-btn:hover{ background:#e2bd6a; }
  .cg-jump{ color:#c9a050; font:600 15px Inter,sans-serif; text-decoration:none; }
  .cg-jump:hover{ text-decoration:underline; }
  .cg-article h2{ margin:46px 0 14px; font:700 clamp(24px,3.4vw,30px)/1.2 'Source Serif 4',serif; color:#2a2a2a; text-wrap:balance; scroll-margin-top:84px; }
  .cg-article h2::before{ content:''; display:block; width:44px; height:3px; margin:0 0 14px; background:#c9a050; }
  .cg-list{ list-style:none; margin:0; padding:0; }
  .cg-list li{ position:relative; margin:0 0 12px; padding-left:34px; }
  .cg-list li::before{ content:'\\2713'; position:absolute; left:0; top:4px; width:22px; height:22px; border-radius:50%; background:#f4ecd8; color:#c9a050; font:700 12px/22px Inter,sans-serif; text-align:center; }
  ol.cg-list{ counter-reset:q; }
  ol.cg-list li{ counter-increment:q; }
  ol.cg-list li::before{ content:counter(q); background:#c9a050; color:#2a2a2a; }
  .cg-note{ margin:34px 0 0; padding:22px 24px; background:#f4ecd8; border:1px solid #e6d4a4; border-left:5px solid #c9a050; border-radius:18px; }
  .cg-note h2{ margin:0 0 10px; font-size:22px; }
  .cg-note h2::before{ display:none; }
  .cg-note p{ margin:0; }
  .cg-figure{ margin:34px 0 0; max-width:520px; }
  .cg-figure img{ display:block; width:100%; height:auto; aspect-ratio:16 / 10; object-fit:cover; border-radius:18px; }
  .cg-figure figcaption{ margin:10px 4px 0; font-size:13.5px; line-height:1.55; color:#5f5f5f; }
  .cg-faq details{ background:#fff; border:1px solid #ece6d3; border-radius:14px; margin:0 0 8px; }
  .cg-faq summary{ cursor:pointer; padding:15px 18px; font:600 15.5px/1.45 Inter,sans-serif; color:#2a2a2a; }
  .cg-faq details[open] summary{ color:#c9a050; }
  .cg-faq p{ margin:0; padding:0 18px 16px; font-size:15.5px; line-height:1.7; }
  .cg-side{ display:none; }
  .cg-card{ background:#fff; border:1px solid #ece6d3; border-radius:20px; padding:22px; }
  .cg-card h2{ margin:0 0 6px; font:700 19px/1.25 'Source Serif 4',serif; color:#2a2a2a; }
  .cg-card h2::before{ display:none; }
  .cg-card p{ margin:0 0 14px; font-size:14.5px; line-height:1.55; color:#5f5f5f; }
  .cg-card .cg-btn{ width:100%; min-height:48px; font-size:15.5px; }
  .cg-toc{ list-style:none; margin:0; padding:0; font-size:14.5px; line-height:1.4; }
  .cg-toc li{ margin:0; border-top:1px solid #ece6d3; }
  .cg-toc li:first-child{ border-top:0; }
  .cg-toc a{ display:block; padding:9px 0; color:#2a2a2a; text-decoration:none; font-weight:500; }
  .cg-toc a:hover{ color:#c9a050; }
  .cg-after{ max-width:1100px; margin:0 auto; padding:0 20px 64px; display:grid; gap:34px; }
  .cg-after h2{ margin:0 0 14px; font:700 clamp(22px,3vw,26px)/1.25 'Source Serif 4',serif; color:#2a2a2a; }
  .cg-where{ scroll-margin-top:84px; }
  .cg-where > p{ margin:-6px 0 16px; font-size:15px; color:#5f5f5f; }
  .cg-provs{ background:#fff; border:1px solid #ece6d3; border-radius:20px; padding:2px 20px; }
  .cg-prov{ display:grid; grid-template-columns:minmax(0,1fr); gap:10px; padding:16px 0; border-top:1px solid #ece6d3; }
  .cg-prov:first-child{ border-top:0; }
  .cg-prov h3{ margin:0; font:700 17px/1.3 'Source Serif 4',serif; }
  .cg-prov h3 a{ color:#2a2a2a; text-decoration:none; border-bottom:2px solid #e6d4a4; }
  .cg-prov h3 a:hover{ border-bottom-color:#c9a050; }
  .cg-pills, .cg-chips{ display:flex; flex-wrap:wrap; gap:7px; }
  .cg-pills a, .cg-chips a{ display:inline-block; padding:7px 13px; border:1px solid #ece6d3; border-radius:999px; background:#fffdf8; color:#2a2a2a; font:600 13.5px/1.3 Inter,sans-serif; text-decoration:none; }
  .cg-chips a{ background:#fff; }
  .cg-pills a:hover, .cg-chips a:hover{ background:#f4ecd8; border-color:#c9a050; }
  /* the optional blocks (only a guide whose data has them): the featured firm, the market figures, the numbered steps of a closing */
  .cg-spot{ margin:6px 0 8px; padding:22px; background:#fff; border:1px solid #e6d4a4; border-top:4px solid #c9a050; border-radius:20px; }
  .cg-spot-tag{ display:inline-block; margin:0 0 12px; padding:5px 12px; border-radius:999px; background:#c9a050; color:#2a2a2a; font:700 11.5px/1.3 Inter,sans-serif; letter-spacing:.08em; text-transform:uppercase; }
  .cg-spot-head{ display:flex; align-items:center; gap:14px; margin:0 0 12px; }
  .cg-spot-logo{ flex:none; width:72px; height:72px; padding:8px; box-sizing:border-box; background:#fff; border:2px solid #c9a050; border-radius:18px; object-fit:contain; }
  .cg-article .cg-spot h2{ margin:0 0 4px; font-size:clamp(22px,3vw,26px); }
  .cg-article .cg-spot h2::before{ display:none; }
  .cg-spot-where{ margin:0; font:500 14px/1.45 Inter,sans-serif; color:#5f5f5f; }
  .cg-spot-rate{ display:inline-block; margin:2px 0 0; font:500 14px/1.45 Inter,sans-serif; color:#3a3a3a; }
  .cg-spot-rate b{ font-weight:700; color:#2a2a2a; }
  .cg-spot p{ margin:0 0 14px; }
  .cg-spot .cg-list{ margin:0 0 16px; font-size:15.5px; line-height:1.6; }
  .cg-spot-cta{ display:flex; flex-wrap:wrap; gap:10px; margin:0 0 12px; }
  .cg-btn2{ display:inline-flex; align-items:center; justify-content:center; min-height:48px; padding:0 22px; border-radius:999px; border:2px solid #2a2a2a; background:#fff; color:#2a2a2a; font:600 15px Inter,sans-serif; text-decoration:none; }
  .cg-btn2:hover{ border-color:#c9a050; }
  .cg-article .cg-spot .cg-btn{ min-height:48px; font-size:15.5px; }
  .cg-spot-note, .cg-asof, .cg-src{ margin:0; font-size:13px; line-height:1.6; color:#5f5f5f; }
  .cg-asof{ margin:-6px 0 16px; }
  .cg-stats{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:0 0 20px; }
  .cg-stat{ padding:16px 16px 14px; background:#fff; border:1px solid #ece6d3; border-radius:16px; }
  .cg-stat b{ display:block; font:700 clamp(24px,4.4vw,30px)/1.1 'Source Serif 4',serif; color:#2a2a2a; }
  .cg-stat span{ display:block; margin:6px 0 2px; font:600 13.5px/1.35 Inter,sans-serif; color:#2a2a2a; }
  .cg-stat small{ display:block; font:400 12.5px/1.45 Inter,sans-serif; color:#5f5f5f; }
  .cg-src{ margin-top:14px; }
  .cg-src a{ color:#c9a050; }
  .cg-lead{ color:#2a2a2a; }
  .cg-small{ margin:0; font-size:12.5px; line-height:1.6; color:#5f5f5f; }
  .cg-small a{ color:#c9a050; }
  @media(min-width:760px){
    .cg-meta li + li::before{ content:'\\00b7'; margin-right:16px; color:#8c8c8c; }
    .cg-top{ padding-top:34px; }
    .cg-feature img{ aspect-ratio:2 / 1; }
    .cg-stats{ grid-template-columns:repeat(4,minmax(0,1fr)); }
    .cg-layout{ padding-top:40px; }
    .cg-prov{ grid-template-columns:minmax(0,290px) minmax(0,1fr); gap:28px; align-items:center; }
    .cg-provs{ padding:4px 28px; }
  }
  @media(min-width:1000px){
    .cg-layout{ grid-template-columns:minmax(0,700px) 300px; justify-content:space-between; gap:56px; padding:46px 32px 10px; }
    .cg-wrap, .cg-after{ padding-left:32px; padding-right:32px; }
    .cg-side{ display:grid; gap:16px; align-content:start; position:sticky; top:84px; align-self:start; }
  }
</style>`;

function pageHtml([id, t]) {
  const url = `${SITE}/${t.slug}`;
  const title = `${t.h1} | LawDB.ca`;
  const pages = pagesFor(t.slug, id, t.name);
  const crumbName = `${t.name} Lawyers`;
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: t.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  const pageLd = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url, description: t.description, dateModified: t.updated || DATA.updated, isPartOf: { '@type': 'WebSite', name: 'LawDB.ca', url: `${SITE}/` } };
  const crumbLd = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: 'Find a lawyer', item: `${SITE}/find-lawyers` },
    { '@type': 'ListItem', position: 3, name: crumbName, item: url }] };
  const ld = [pageLd, crumbLd, faqLd].map((o) => `<script type="application/ld+json">\n${JSON.stringify(o, null, 1)}\n</script>`).join('\n');
  const head = [
    '<link rel="icon" type="image/png" sizes="32x32" href="/images/favicon-32.png"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="/images/apple-touch-icon.png">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(t.description)}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:site_name" content="LawDB.ca"><meta property="og:locale" content="en_CA">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(t.description)}">`,
    `<meta property="og:image" content="${SITE}/images/og-lawdb.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${SITE}/images/og-lawdb.jpg">`,
    ld, EXTRA_CSS].join('\n');

  const list = (items, tag = 'ul') => `<${tag} class="cg-list">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;
  // one block per province: the province page (full descriptive link) and a pill for each city page
  const where = pages.filter((p) => p.prov || p.cities.length).map((p) => `<div class="cg-prov"><h3>${p.prov ? `<a href="${p.prov.href}">${esc(p.prov.label)}</a>` : esc(p.name)}</h3>${p.cities.length ? `<div class="cg-pills">${p.cities.map((c) => `<a href="${esc(c.href)}" title="${esc(c.label)}"${c.find ? ' rel="nofollow"' : ''}>${esc(c.city)}</a>`).join('')}</div>` : ''}</div>`).join('');
  const others = TYPES.filter(([k]) => k !== id).map(([, o]) => `<a href="/${o.slug}">${esc(o.name)}</a>`).join('');
  const faq = t.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');

  // optional photos (only the guides whose data has them): a featured photo under the headline and one inside the article
  const img = (p, attrs) => `<img src="${p.src}" srcset="${p.small} 640w, ${p.src} ${p.w}w" width="${p.w}" height="${p.h}" alt="${esc(p.alt)}" ${/^\d+% \d+%$/.test(p.pos || '') ? `style="object-position:${p.pos}" ` : ''}${attrs} decoding="async">`; // `pos` (optional, like "50% 8%") keeps the important part of a photo in frame when it is cropped
  const feature = t.photos && t.photos.hero ? `<figure class="cg-feature">${img(t.photos.hero, 'sizes="(min-width:1000px) 700px, 100vw" fetchpriority="high"')}</figure>` : '';
  const figure = (p) => (p ? `<figure class="cg-figure">${img(p, 'sizes="(min-width:560px) 520px, 100vw" loading="lazy"')}${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>` : '');
  const inline = figure(t.photos && t.photos.side);
  const extra = figure(t.photos && t.photos.extra); // an optional third photo, after the questions to ask
  // ---- the optional blocks (only a guide whose data has them; today the real estate guide)
  const lead = (i) => (typeof i === 'string' ? esc(i) : `<strong class="cg-lead">${esc(i.lead)}</strong> ${esc(i.text)}`);
  const leadList = (items) => `<ul class="cg-list">${items.map((i) => `<li>${lead(i)}</li>`).join('')}</ul>`;
  const ext = (u) => `<a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.label)}</a>`;
  let spotlight = '';
  if (t.spotlight) {
    const sp = t.spotlight, f = SITE_FIRMS.find((x) => x.slug === sp.slug);
    if (!f) throw new Error(`${id}: the featured firm ${sp.slug} is not in the site's firm data`);
    const path = `/${f.handle || f.slug}`;
    const rate = f.rating > 0 && f.count > 0 ? `<span class="cg-spot-rate"><b>${Number(f.rating).toFixed(1)}</b> from ${Number(f.count).toLocaleString('en-CA')} Google reviews</span>` : '';
    spotlight = `<section class="cg-spot" id="featured-firm" aria-label="${esc(sp.label)}"><span class="cg-spot-tag">${esc(sp.label)}</span>
      <div class="cg-spot-head">${f.src ? `<img class="cg-spot-logo" src="/${esc(f.src)}" alt="${esc(f.name)} logo" width="72" height="72" loading="lazy" decoding="async">` : ''}<div><h2><a href="${path}" style="color:inherit;text-decoration:none">${esc(f.name)}</a></h2><p class="cg-spot-where">${esc(f.city)}, Ontario &middot; acts across the province</p>${rate}</div></div>
      <p>${esc(sp.intro)}</p>${list(sp.points)}
      <div class="cg-spot-cta"><a class="cg-btn" href="${path}">View the profile</a><a class="cg-btn2" href="${path}#contact">Request a consultation</a></div>
      <p class="cg-spot-note">${esc(sp.note)}</p></section>`;
  }
  const market = t.market ? `<section id="market"><h2>${esc(t.market.heading)}</h2><p class="cg-asof">As of ${longDate(t.market.asOf)}. National figures from the Canadian Real Estate Association (CREA).</p><p>${esc(t.market.intro)}</p>
    <div class="cg-stats">${t.market.stats.map((x) => `<div class="cg-stat"><b>${esc(x.figure)}</b><span>${esc(x.label)}</span><small>${esc(x.note)}</small></div>`).join('')}</div>
    ${leadList(t.market.points)}<p>${esc(t.market.note)}</p><p class="cg-src">Sources: ${t.market.sources.map(ext).join('; ')}.</p></section>` : '';
  const why = t.why ? `<section id="why"><h2>${esc(t.why.heading)}</h2><p>${esc(t.why.intro)}</p>${leadList(t.why.points)}</section>` : '';
  const closing = t.closing ? `<section id="closing"><h2>${esc(t.closing.heading)}</h2><p>${esc(t.closing.intro)}</p>${list(t.closing.steps, 'ol')}<p>${esc(t.closing.costs)}</p></section>` : '';
  const sectionWords = [t.market && [t.market.intro, t.market.note, ...t.market.points.map((p) => `${p.lead} ${p.text}`)], t.why && [t.why.intro, ...t.why.points.map((p) => `${p.lead} ${p.text}`)], t.closing && [t.closing.intro, ...t.closing.steps, t.closing.costs], t.spotlight && [t.spotlight.intro, ...t.spotlight.points]].filter(Boolean).flat();

  const words = [t.lede, t.differ, ...t.when, ...t.does, ...t.ask, ...t.faqs.flatMap((f) => [f.q, f.a]), ...sectionWords].join(' ').split(/\s+/).length;
  const minutes = Math.max(2, Math.round(words / 200));
  // in-depth guides (data/guides/*.json, scripts/build-guides.mjs) for this case type: a link to each, with its headline and its description, so a guide has links pointing to it
  const guideList = (t.guides || []).map((slug) => JSON.parse(readFileSync(`data/guides/${slug}.json`, 'utf8')));
  const guidesSection = guideList.length ? `<section class="cg-note" id="guides"><h2>In-depth guides</h2>${guideList.map((g) => `<p style="margin:0 0 12px"><a href="/blog/${g.slug}"><strong>${esc(g.title)}</strong></a><br>${esc(g.description)}</p>`).join('')}</section>` : '';
  const heads = { ...(t.market ? { market: t.market.heading } : {}), ...(t.why ? { why: t.why.heading } : {}), when: `When to speak to a ${t.noun}`, does: `What a ${t.noun} does`, ...(t.closing ? { closing: t.closing.heading } : {}), ...(guideList.length ? { guides: 'In-depth guides' } : {}), rules: 'How the rules differ across Canada', ask: `Questions to ask before you hire a ${t.noun}`, faq: 'Frequently asked questions' };
  const toc = Object.entries(heads).map(([k, h]) => `<li><a href="#${k}">${esc(h)}</a></li>`).join('') + `<li><a href="#where">${esc(t.name)} lawyers by province and city</a></li>`;

  const body = `
<header class="cg-top">
  <div class="cg-wrap">
    <div class="cg-crumb"><a href="/">Home</a> &rsaquo; <a href="/find-lawyers">Find a lawyer</a> &rsaquo; ${esc(crumbName)}</div>
    <p class="cg-eyebrow">Case guide</p>
    <h1>${esc(t.h1)}</h1>
    <ul class="cg-meta"><li>Updated ${longDate(t.updated || DATA.updated)}</li><li>${minutes} min read</li><li>General information, not legal advice</li></ul>
  </div>
</header>
<div class="cg-layout">
  <article class="cg-article">
    ${feature}
    <p class="cg-lede">${esc(t.lede)}</p>
    <div class="cg-cta"><a class="cg-btn" href="/find-lawyers?case=${id}">Find a ${esc(t.noun)}</a><a class="cg-jump" href="#where">Browse by province and city &darr;</a></div>
    ${spotlight}
    ${market}
    ${why}
    <h2 id="when">${esc(heads.when)}</h2>
    ${list(t.when)}
    <h2 id="does">${esc(heads.does)}</h2>
    ${list(t.does)}
    ${inline}
    ${closing}${guidesSection ? '\n    ' + guidesSection : ''}
    <section class="cg-note" id="rules"><h2>${esc(heads.rules)}</h2><p>${esc(t.differ)}</p></section>
    <h2 id="ask">${esc(heads.ask)}</h2>
    ${list(t.ask, 'ol')}
    ${extra}
    <section class="cg-faq" id="faq"><h2>${esc(heads.faq)}</h2>${faq}</section>
  </article>
  <aside class="cg-side" aria-label="About this guide">
    <div class="cg-card"><h2>Find a ${esc(t.noun)}</h2><p>Search by city and see public Google ratings. Firms cannot pay to change them.</p><a class="cg-btn" href="/find-lawyers?case=${id}">Start your search</a></div>
    <div class="cg-card"><h2>In this guide</h2><ul class="cg-toc">${toc}</ul></div>
  </aside>
</div>
<div class="cg-after">
  <section class="cg-where" id="where"><h2>${esc(t.name)} lawyers by province and city</h2><p>Pick a province for every firm we list there, or a city to go straight to its lawyers.</p><div class="cg-provs">${where}</div></section>
  <section class="cg-more"><h2>Other practice areas</h2><div class="cg-chips">${others}</div></section>
  <p class="cg-small">This page is general information about legal topics in Canada, not legal advice. Laws change and differ by province, so speak to a licensed lawyer about your situation. LawDB is an independent directory: ratings shown are public Google ratings, and a firm cannot pay to change them. <a href="/find-lawyers">Search by city or case type</a>.</p>
</div>`;
  return SHELL.replace('%%HEAD%%', () => head).replace('%%BODY%%', () => body);
}

// the case-type tiles in the hero of /find-lawyers (glass tiles on the skyline photo, in the home page's order, with the home page's labels and icons)
function cardsHtml() {
  const order = ['traffic', 'criminal', 'family', 'injury', 'realestate', 'wills', 'business', 'employment', 'immigration', 'litigation'];
  const li = (k) => { const t = DATA.types[k]; return `<li><a class="fyh-tile" href="/${t.slug}" title="${esc(t.card)}"><span class="fyh-ic"><svg width="22" height="22" aria-hidden="true"><use href="#i-${t.icon}"/></svg></span><span class="fyh-cl">${esc(t.homeLabel)}</span><svg class="fyh-chev" width="16" height="16" aria-hidden="true"><use href="#i-chev"/></svg></a></li>`; };
  return '<!--case-cards--><div class="fyh-cases" id="cases"><p class="fyh-ch"><span>Or browse by case type</span></p>'
    + `<ul class="fyh-grid">${order.map(li).join('')}</ul></div><!--/case-cards-->`;
}

// the "Or pick a case type" list on the home page
function homeCasesHtml() {
  const li = ([, t]) => `<li><a href="/${t.slug}"><span class="h4-ic"><svg width="22" height="22" aria-hidden="true"><use href="#i-${t.icon}"/></svg></span><span class="h4-cl">${esc(t.homeLabel)}</span><svg class="h4-chev" width="16" height="16" aria-hidden="true"><use href="#i-chev"/></svg></a></li>`;
  const order = ['traffic', 'criminal', 'family', 'injury', 'realestate', 'wills', 'business', 'employment', 'immigration', 'litigation']; // the order the case types have always had on the site
  return `<!--home-cases--><ul class="h4-case-grid">${order.map((k) => li([k, DATA.types[k]])).join('')}</ul><!--/home-cases-->`;
}

let stale = 0, written = 0;
const put = (file, html) => {
  const old = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (old === html) return;
  if (CHECK) { stale++; console.error(`out of date: ${file}`); return; }
  writeFileSync(file, html); written++;
};
for (const entry of TYPES) put(`${entry[1].slug}.html`, pageHtml(entry));

const find = readFileSync('find-lawyers.html', 'utf8');
if (!find.includes('<!--case-cards-->')) { console.error('find-lawyers.html has no <!--case-cards--> marker'); process.exit(1); }
put('find-lawyers.html', find.replace(/<!--case-cards-->[\s\S]*?<!--\/case-cards-->/, () => cardsHtml()));

const home = readFileSync('index.html', 'utf8');
if (!home.includes('<!--home-cases-->')) { console.error('index.html has no <!--home-cases--> marker'); process.exit(1); }
put('index.html', home.replace(/<!--home-cases-->[\s\S]*?<!--\/home-cases-->/, () => homeCasesHtml()));

if (CHECK) { if (stale) process.exit(1); console.log(`case pages and cards are up to date (${TYPES.length} pages)`); }
else console.log(`${written} file(s) written (${TYPES.length} case pages, the cards on /find-lawyers and the list on the home page)`);
