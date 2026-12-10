// The home page's Featured firms strip: only Featured firms, labelled Featured, in a random order every time, and no strip at all when there is nothing honest to show.
//   node scripts/test-home-featured.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { withFeaturedFirms, shuffle, SHOWN, MAX_CARDS } from '../src/routes/home-firms.js';
import { homeFirmCard } from '../src/render/home-cards.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

// ---- the page as saved: the section is hidden and empty, and says Featured
const index = readFileSync('index.html', 'utf8');
const section = index.slice(index.indexOf('<section class="top-c"'), index.indexOf('</section>', index.indexOf('<section class="top-c"')) + 10);
ok(/<section class="top-c" id="firms" hidden /.test(section) && /<!--featured-firms--><!--\/featured-firms-->/.test(section) && !/class="lc"/.test(section), 'the saved page has the strip hidden and empty: nothing shows unless the Worker fills it');
ok(section.includes('<h2 id="topH">Featured law firms</h2>') && !/top-rated/i.test(section), 'the section is called Featured law firms, not top-rated: a paid placement is never presented as a ranking');
ok((index.match(/class="lc"/g) || []).length === 0 && !index.includes('<!--more-firms-->'), 'no firm is written into index.html any more');

// ---- the Worker: a fake database
const FEATURED = (slug, extra = {}, data = {}) => ({ slug, handle: slug.replace(/-/g, ''), name: slug.toUpperCase(), city: 'Ottawa', province: 'ON', rating: 4.9, count: 120, data: JSON.stringify({ tags: ['Real Estate'], phone: '+16135550100', type: 'logo', src: 'images/logos/x.png', heroImage: 'images/hero/x.webp', ...data }), ...extra });
let sqlSeen = '', queries = 0;
const env = (rows) => ({ DB: { prepare: (sql) => { sqlSeen = sql; return { all: async () => { queries++; return { results: rows }; } }; } } });
const page = `<html><body><section class="top-c" id="firms" hidden aria-labelledby="topH"><div class="top-track"><!--featured-firms--><!--/featured-firms--></div></section></body></html>`;
const inside = (html) => (html.match(/<!--featured-firms-->([\s\S]*)<!--\/featured-firms-->/) || [, ''])[1];
const names = (html) => [...html.matchAll(/<h3><a href="\/[^"]+">([^<]+)<\/a><\/h3>/g)].map((m) => m[1]);
const rows7 = ['amer-ali-law', 'barbarian-law', 'blottman-legal-services', 'hammerco', 'jindal', 'nelligan-law', 'nutakor-law'].map((s) => FEATURED(s));

const out = await withFeaturedFirms(page, env(rows7));
ok(/live/.test(sqlSeen) && /featured = 1/.test(sqlSeen) && !/featured = 0/.test(sqlSeen), 'only live Featured firms are asked for');
ok((inside(out).match(/<article class="lc"[^>]*>/g) || []).length === 7 && names(out).sort().join() === rows7.map((r) => r.name).sort().join(), 'every Featured firm gets a card, and only they do');
ok(!/<section class="top-c" id="firms" hidden/.test(out) && /<section class="top-c" id="firms" aria-labelledby/.test(out), 'the section is un-hidden once there are cards');
ok((inside(out).match(/<span class="lc-feat">Featured<\/span>/g) || []).length === 7, 'every card says Featured');

// the owner's first partners (src/lib/partners.js: Amer Ali Law) always lead; everyone else is still shuffled after them
{
  let always = true, restOrders = new Set();
  for (let i = 0; i < 80; i++) { const n = names(await withFeaturedFirms(page, env(rows7))); if (n[0] !== 'AMER-ALI-LAW') always = false; restOrders.add(n.slice(1).join('|')); }
  ok(always, 'Amer Ali Law is the first card on every build of the strip');
  ok(restOrders.size > 10, 'the other Featured firms are still in a random order after it');
  ok(/data-first="1"/.test(inside(await withFeaturedFirms(page, env(rows7)))) && (inside(await withFeaturedFirms(page, env(rows7))).match(/data-first="1"/g) || []).length === 1, 'only the first partner\'s card is marked data-first');
  ok(/c=c\.filter\(function\(e\)\{return e\.hasAttribute\('data-first'\)\}\)\.concat\(/.test(readFileSync('index.html', 'utf8')), 'the in-page shuffle keeps the data-first card at the front');
}

// random order, every time
const orders = new Set();
for (let i = 0; i < 60; i++) orders.add(names(await withFeaturedFirms(page, env(rows7))).join('|'));
ok(orders.size >= 20 && [...orders].every((o) => o.split('|').length === 7), `the order is different on almost every render (${orders.size} different orders in 60 renders of 7 firms), always the same seven firms`);
const first = {}; for (let i = 0; i < 700; i++) { const f = shuffle(['a', 'b', 'c', 'd', 'e', 'f', 'g'])[0]; first[f] = (first[f] || 0) + 1; }
ok(Object.keys(first).length === 7 && Math.min(...Object.values(first)) > 50, 'every firm comes first about as often as any other (no firm is favoured)');
queries = 0; await withFeaturedFirms(page, env(rows7));
ok(queries === 1, 'the Featured firms are read fresh each time the page is built: a firm that just became Featured is on it (the page cache decides how often that is)');

// too many Featured firms: a bounded page, a random subset each time
const many = Array.from({ length: 50 }, (_, i) => FEATURED(`firm-${i}`));
const big = await withFeaturedFirms(page, env(many));
ok((inside(big).match(/<article class="lc"[^>]*>/g) || []).length === MAX_CARDS && SHOWN === 12, `with 50 Featured firms the page carries ${MAX_CARDS} cards (a random ${MAX_CARDS}), and the browser shows ${SHOWN}`);

// nothing to show: the strip stays hidden and empty, the page is untouched
ok(await withFeaturedFirms(page, env([])) === page, 'with no Featured firm the section stays hidden');
ok(await withFeaturedFirms('<html>no markers</html>', env(rows7)) === '<html>no markers</html>', 'a page without the markers is left alone');
let threw = false; try { await withFeaturedFirms(page, { DB: { prepare: () => ({ all: async () => { throw new Error('database down'); } }) } }); } catch { threw = true; }
ok(threw, 'a database error is raised to the caller (src/routes/dynamic.js catches it and serves the page with the strip hidden)');
ok(/try \{ live = await withFeaturedFirms\(live, env\); \} catch/.test(readFileSync('src/routes/dynamic.js', 'utf8')), 'the page route catches that error: the home page never fails because of the strip');

// ---- one card
const rated = homeFirmCard({ slug: 'a-law', handle: 'alaw', name: 'A Law', city: 'Ottawa', province: 'ON', rating: 4.9, count: 120, tags: ['Immigration'], phone: '+13436335997', src: 'images/logos/a.png', heroImage: 'images/hero/a.webp' });
ok(/href="\/alaw"/.test(rated) && /<img src="\/images\/hero\/a\.webp"/.test(rated) && /<img src="\/images\/logos\/a\.png" alt="A Law logo"/.test(rated) && /&#9733; 4\.9<\/b> from 120 Google reviews/.test(rated) && /Ottawa, Ontario/.test(rated) && /\(343\) 633-5997/.test(rated) && /href="tel:\+13436335997"/.test(rated) && /lc-cat">Immigration/.test(rated), 'a card has the cover, the logo, the rating, the place, the phone and the Call button');
const bare = homeFirmCard({ slug: 'b-law', handle: 'blaw', name: 'B <b>Law</b>', city: 'Cambridge', province: 'ON', rating: 0, count: 0 });
ok(!/<img/.test(bare) && !/lc-rate|0\.0|lc-call|lc-phone|lc-cat|lc-logo/.test(bare) && /B &lt;b&gt;Law&lt;\/b&gt;/.test(bare) && /Featured/.test(bare), 'a firm with no cover, logo, reviews, phone or practice area gets a clean card: nothing drawn empty, no "0.0 from 0 reviews", name escaped');
ok(/from 1 Google review</.test(homeFirmCard({ slug: 'c', handle: 'c', name: 'C', city: 'X', province: 'ON', rating: 5, count: 1 })), 'one review is "1 Google review"');
ok(/href="tel:6136701700"/.test(homeFirmCard({ slug: 'd', handle: 'd', name: 'D', city: 'X', province: 'ON', phone: '6136701700' })) && /\(613\) 670-1700/.test(homeFirmCard({ slug: 'd', handle: 'd', name: 'D', city: 'X', province: 'ON', phone: '6136701700' })), 'a phone number saved without +1 is still a Call button and reads well');

// ---- the shuffle in the browser: the few lines in index.html, run against a pretend page
const script = (index.match(/<script>(\(function\(\)\{var t=document\.querySelector\('#firms \.top-track'\)[\s\S]*?)<\/script>/) || [, ''])[1];
ok(script.length > 50, 'index.html carries the shuffle script right after the section');
const run = (count, firstId = -1) => {
  const cards = Array.from({ length: count }, (_, i) => ({ className: 'lc', id: i, parentNode: null, hasAttribute(n) { return n === 'data-first' && this.id === firstId; } }));
  const track = { children: [...cards], scrollLeft: 99, appendChild(e) { this.children = this.children.filter((x) => x !== e); this.children.push(e); }, removeChild(e) { this.children = this.children.filter((x) => x !== e); } };
  for (const c of cards) c.parentNode = track;
  vm.runInNewContext(script, { document: { querySelector: (q) => (q === '#firms .top-track' ? track : null) }, Math });
  return { ids: track.children.map((c) => c.id), scrollLeft: track.scrollLeft };
};
const a = run(7);
{ let lead = true; for (let i = 0; i < 80; i++) { if (run(7, 3).ids[0] !== 3 || run(30, 17).ids[0] !== 17) lead = false; } ok(lead, 'in the browser the card marked data-first stays first, with 7 cards and with 30'); }
ok(a.ids.length === 7 && [...a.ids].sort().join() === '0,1,2,3,4,5,6' && a.scrollLeft === 0, 'in the browser all seven cards stay, shuffled, and the strip starts at its left end');
const seenOrders = new Set(); for (let i = 0; i < 60; i++) seenOrders.add(run(7).ids.join());
ok(seenOrders.size >= 20, `the browser shuffles differently each time it opens the page (${seenOrders.size} orders in 60)`);
const b = run(30);
ok(b.ids.length === SHOWN && new Set(b.ids).size === SHOWN, `with more than ${SHOWN} cards the browser keeps a random ${SHOWN}`);
const picks = new Set(); for (let i = 0; i < 80; i++) for (const id of run(30).ids) picks.add(id);
ok(picks.size >= 25, `over many visits every Featured firm gets its turn (${picks.size} of 30)`);
ok((() => { try { vm.runInNewContext(script, { document: { querySelector: () => null }, Math }); return true; } catch { return false; } })(), 'a page without the strip does not break the script');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nfeatured firms strip checks passed');
