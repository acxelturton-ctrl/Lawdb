// The hamburger menu must work on every page that has one:  node --no-warnings scripts/test-menu.mjs
//  - every public page with the button also has the dark area, the drawer and the close button, once each, and a script that wires them (its own, or site.js);
//  - site.js wires the menu itself, for every page, so a page whose own small script is missing, stripped or late still opens it (run here against a stand-in page);
//  - a page never loads site.js twice (the second copy used to stop with an error, and every part of the file after it did not run on that page);
//  - the "Browse by province and city" jump on the practice-area pages lands with its heading clear of the sticky header.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// ---- every public page with the button
const SKIP = new Set(['node_modules', '.wrangler', '.git', '.github', 'images', 'data', 'db', 'migrations', 'email-previews', 'docs', 'admin', 'account']);
const pages = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) pages.push(p);
  }
})('.');
const count = (s, re) => (s.match(re) || []).length;
const broken = [], doubled = [];
let withMenu = 0;
for (const p of pages) {
  const s = read(p);
  if (!s.includes('id="menuToggle"')) continue;
  withMenu++;
  const once = ['menuToggle', 'menuOverlay', 'menuDrawer', 'menuClose'].every((id) => count(s, new RegExp(`id="${id}"`, 'g')) === 1);
  const wired = /getElementById\('menuToggle'\)/.test(s) || /<script[^>]+site\.js/.test(s);
  if (!once || !wired) broken.push(p);
  if (count(s, /<script[^>]+src="[^"]*site\.js[^"]*"/g) > 1) doubled.push(p);
}
ok(withMenu > 600 && broken.length === 0, `every one of the ${withMenu} public pages with the button has the overlay, drawer and close button once each, and something that wires them${broken.length ? ` (broken: ${broken.slice(0, 4).join(', ')})` : ''}`);
ok(doubled.length === 0, `no page loads site.js twice${doubled.length ? ` (${doubled.slice(0, 4).join(', ')})` : ''}`);

// the pages the Worker builds from the shared header and footer
for (const f of ['src/render/news-page.js', 'src/render/new-firms-page.js']) {
  const s = read(f);
  ok(/C\.FOOTER/.test(s) && !/<script src="\/site\.js" defer><\/script>/.test(s), `${f} takes site.js from the shared footer and adds no second copy`);
}
ok(count(read('src/render/firm-chunks.generated.js'), /site\.js/g) === 1, 'the shared footer loads site.js once');

// ---- site.js wires the menu by itself: run that part against a stand-in page
const site = read('site.js');
const a = site.indexOf('// The hamburger menu, for every page'), b = site.indexOf('// Once someone has signed in');
ok(a > 0 && b > a, 'site.js has its own menu wiring, near the top');
{
  const mk = () => { const s = new Set(); return { s, add: (c) => s.add(c), remove: (c) => s.delete(c), toggle: (c, on) => (on ? s.add(c) : s.delete(c)), contains: (c) => s.has(c) }; };
  const els = { menuToggle: { classList: mk() }, menuOverlay: { classList: mk() }, menuDrawer: { classList: mk() }, menuClose: { classList: mk() } };
  const attrs = {};
  els.menuToggle.setAttribute = (k, v) => { attrs[k] = v; };
  const handlers = {}, winHandlers = {};
  const sandbox = {
    window: { addEventListener: (t, f) => { winHandlers[t] = f; } },
    document: { getElementById: (id) => els[id] || null, addEventListener: (t, f) => { handlers[t] = f; } },
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(site.slice(a, b), sandbox);
  // a click lands on an element; `closest` says which menu part it is inside
  const click = (inside, tag = 'span') => handlers.click({ target: { tagName: tag, closest: (sel) => (inside.includes(sel) ? {} : null) } });
  const isOpen = () => els.menuDrawer.classList.contains('open') && els.menuOverlay.classList.contains('open');
  click(['#menuToggle']);
  ok(isOpen() && attrs['aria-expanded'] === 'true', 'tapping the hamburger (or the lines inside it) opens the drawer and the dark area');
  click(['#menuDrawer a'], 'a');
  ok(!isOpen() && attrs['aria-expanded'] === 'false', 'tapping a link in the drawer closes it');
  click(['#menuToggle']); click(['#menuClose'], 'button');
  ok(!isOpen(), 'the X closes it');
  click(['#menuToggle']); click(['#menuOverlay'], 'div');
  ok(!isOpen(), 'tapping the dark area closes it');
  click(['#menuToggle']); handlers.keydown({ key: 'Escape' });
  ok(!isOpen(), 'the Escape key closes it');
  click(['#menuToggle']); winHandlers.pageshow({ persisted: true });
  ok(!isOpen(), 'coming back with the Back button never shows it left open');
  click(['.something-else'], 'p');
  ok(!isOpen(), 'a tap anywhere else does nothing');
  sandbox.document.getElementById = () => null; // a page with no menu at all
  let threw = false; try { click(['#menuToggle']); } catch { threw = true; }
  ok(!threw, 'a page without the menu parts does not cause an error');
}
ok(/Array\.isArray\(window\.lwq\)/.test(site), 'the traffic counter copes with a second copy of itself (it no longer assumes window.lwq is a list)');

// ---- the "Browse by province and city" jump
const TYPES = JSON.parse(read('data/case-types.json')).types;
const FIRMS = JSON.parse(read('firms_data.json'));
const CODE = { ontario: 'ON', quebec: 'QC', 'british-columbia': 'BC', alberta: 'AB', manitoba: 'MB' };
const noOffset = [], noJump = [], emptyBlocks = [];
let blocks = 0;
for (const [id, t] of Object.entries(TYPES)) {
  const s = read(`${t.slug}.html`);
  if (!/\.cg-where\{ scroll-margin-top:\d+px; \}/.test(s)) noOffset.push(t.slug);
  if (!/class="cg-jump" href="#where"/.test(s) || !/<section class="cg-where" id="where">/.test(s)) noJump.push(t.slug);
  const sec = (s.match(/<section class="cg-where" id="where">([\s\S]*?)<\/section>/) || [])[1] || '';
  for (const b of sec.split('<div class="cg-prov">').slice(1)) {
    const dir = Object.keys(CODE).find((d) => b.includes(`href="/${d}/`) || b.includes(`province=${CODE[d]}`)) || Object.keys(CODE).find((d) => b.toLowerCase().includes(d.replace('-', ' ')));
    if (!dir) continue;
    blocks++;
    const hasFirms = FIRMS.some((f) => f.province === CODE[dir] && (f.caseTypes || []).includes(id));
    if (hasFirms && !/class="cg-pills"/.test(b)) emptyBlocks.push(`${t.slug}/${dir}`);
  }
}
ok(noJump.length === 0, `each of the ${Object.keys(TYPES).length} practice-area pages has the "Browse by province and city" jump and the section it goes to${noJump.length ? ` (${noJump.join(', ')})` : ''}`);
ok(blocks > 30 && emptyBlocks.length === 0, `every province listed shows its cities whenever we have firms for that kind of case there (${blocks} provinces checked)${emptyBlocks.length ? `; none shown for: ${emptyBlocks.join(', ')}` : ''}`);
ok(noOffset.length === 0, `the section it lands on keeps clear of the sticky header, so its heading is not hidden${noOffset.length ? ` (${noOffset.join(', ')})` : ''}`);
const trafficOn = (read('traffic-ticket-lawyers.html').match(/<div class="cg-prov"><h3><a href="\/ontario\/traffic-ticket-lawyers">[\s\S]*?<\/div><\/div>/) || [''])[0];
ok(/href="\/find-lawyers\?case=traffic&amp;city=[^"]+&amp;province=ON" title="[^"]+" rel="nofollow"/.test(trafficOn), 'a city with firms but no page of its own for the case opens the Find page already narrowed to that city and case (Ontario traffic tickets: no city page exists)');

// ---- the order of the two menus (the owner's order, December 2026): most important first, About Us and Contact Us last, "Jobs" called "Apply for Jobs"
{
  const { DRAWER_LINKS, NAV_LINKS } = await import('./apply-menu-order.mjs');
  ok(DRAWER_LINKS.map((l) => l[1]).join() === 'Find Your Lawyer,List Your Firm,For Law Firms,LawDB News,Apply for Jobs,New listed firms,About Us,Contact Us', 'the hamburger menu runs Find Your Lawyer, List Your Firm, For Law Firms, LawDB News, Apply for Jobs, New listed firms, About Us, Contact Us');
  ok(NAV_LINKS.map((l) => l[1]).join() === 'Find Your Lawyer,List Your Firm,For Law Firms,LawDB News', 'the desktop header runs Find Your Lawyer, List Your Firm, For Law Firms, LawDB News');
  const site = read('site.js');
  ok(/put\(nav\.querySelector\('a\[href="\/for-firms"\]'\), m\)/.test(site) && /drawer\.querySelector\('a\[href="\/for-firms"\]'\)/.test(site), 'site.js adds Lead Marketplace right after For Law Firms, in the header and in the hamburger menu');
  ok(!/nav-ai/.test(site + read('site.css')) && !/<span>LawDB AI<\/span>/.test(site) && /ai-search\.js/.test(site), 'LawDB AI is not in the menu any more; the round button still loads');
  const ours = pages.filter((p) => /href=["']\/book-a-call["'][^>]*>\s*Request a Consultation/i.test(read(p)));
  ok(ours.length === 0 && /<a class="nav-cta" href="\/book-a-call">Book a Call<\/a>/.test(read('about.html')) && /Book a Call/.test(read('src/render/firm-chunks.generated.js')), `our own booking link says "Book a Call" everywhere${ours.length ? ` (not on ${ours.slice(0, 3).join(', ')})` : ''}`);
  const labelsIn = (h) => [...h.matchAll(/<a[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  for (const f of ['index.html', 'about.html', 'scripts/case-page.shell.html']) {
    const h = read(f);
    const d = (h.match(/<nav class="menu-drawer"[^>]*>([\s\S]*?)<a class="menu-cta"/) || [])[1] || '';
    ok(labelsIn(d).join() === DRAWER_LINKS.map((l) => l[1]).join() && !/>Jobs</.test(h.match(/<nav class="menu-drawer"[\s\S]*?<\/nav>/)[0]), `${f}: the hamburger menu is in order, with no second About Us and no plain "Jobs"`);
  }
}

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nmenu and browse-by-city: all checks passed');
