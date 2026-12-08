// The List Your Firm page (the page most firms land on) and the For Law Firms page: a firm-name box that carries the typed name through sign-up, three plain steps, real numbers only,
// no generated pictures, and no "$49 lawyer page" line in the selling copy.
//   node --no-warnings scripts/test-list-your-firm.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const ly = read('list-your-firm.html'), ff = read('for-firms.html'), acct = read('account/account.js');

// ---- the page
const hero = ly.slice(ly.indexOf('<section class="ly-hero">'), ly.indexOf('</section>', ly.indexOf('<section class="ly-hero">')));
ok(/<form class="ly-find" action="\/account\/" method="get"/.test(hero) && /<input type="hidden" name="join" value="1">/.test(hero) && /<input id="lyFirm" name="q" type="search"/.test(hero), 'the hero has a firm-name box that opens the account page on the create tab, with the name in the address (no script needed)');
ok(/Not listed yet\? <a href="\/account\/\?join=1#find">Add your firm, free<\/a>/.test(hero), 'and a way in for a firm that is not listed yet');
ok(/Free to list/.test(hero) && /No credit card/.test(hero) && /data-live="firms"/.test(hero) && /data-live="cities"/.test(hero) && /data-live="provinces"/.test(hero), 'it says free, no card, and shows today\'s real counts (filled in from the database)');
ok(!/\$\d/.test(hero) && !/lawyer can have their own page/.test(ly), 'the hero names no price and no page does the "any lawyer can have their own page" line');
const steps = (ly.match(/<ol class="ly-steps">([\s\S]*?)<\/ol>/) || [])[1] || '';
ok((steps.match(/<li>/g) || []).length === 3 && /email and a password, or continue with Google or LinkedIn/.test(steps) && !/no password/i.test(ly), 'three steps, and step 1 says what sign-up is today (email and password, or Google or LinkedIn)');
ok(!/Google or an email link/.test(ly) && (ly.match(/email and a password \(or with Google or LinkedIn\)/g) || []).length === 2, 'the FAQ answer says the same, in the page and in its structured data');
ok(/id="lySticky"/.test(ly) && /IntersectionObserver/.test(ly) && /bottom:var\(--lwcons-h,0px\)/.test(ly), 'a "List your firm, free" bar stays at the bottom of a phone once the first screen has gone, above the cookie strip');
ok(!/<img[^>]+(list-hero|featured-promo|featured-hero)/.test(ly + ff) && !['featured-hero-981.webp', 'featured-hero-640.webp', 'featured-promo-1536.webp', 'featured-promo-768.webp', 'list-hero-lawdb.jpg', 'list-hero-lawdb-960.webp', 'list-hero-lawdb-1672.webp'].some((f) => existsSync(join('images', f))), 'the generated pictures are gone from both pages and from the images folder');
ok(/<img src="\/images\/logo-icon.png" alt="" width="24" height="24">/.test(hero) && /role="img" aria-label="An example of a LawDB listing/.test(hero) && /An example listing/.test(hero), 'the picture is a plain example listing built from the page itself, labelled as an example');
for (const [name, text] of [['meta description', ly.match(/<meta name="description" content="([^"]*)"/)[1]], ['og description', ly.match(/<meta property="og:description" content="([^"]*)"/)[1]]]) ok(text.includes('$199 a month') && !text.includes('$49'), `the ${name} says the firm price and no lawyer price`);

// ---- For Law Firms
ok(!/hx-stage|hxStage|featured-hero/.test(ff) && (ff.match(/class="hx-feat"/g) || []).length === 4, 'For Law Firms has its four benefits as plain cards, with no picture to tap');
ok(!/any lawyer can have their own page/.test(ff) && /A Featured firm includes a page of their own for up to 3 of its lawyers/.test(ff), 'its plan line says what a Featured firm includes, with no lawyer price');
ok(/id="lawyers"/.test(ff) && /\$49<small> \/ month/.test(ff), 'the lawyers section further down still explains the individual lawyer plan');

// ---- every page
const bad49 = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.wrangler', '.git'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (p.endsWith('.html') && /own page for \$49|\$49 a month on your own|paid by the lawyer/.test(read(p))) bad49.push(p);
  }
})('.');
ok(bad49.length === 0, `no page sells "a lawyer can have their own page for $49 a month"${bad49.length ? ' (' + bad49.slice(0, 3).join(', ') + ')' : ''}`);

// ---- the account screen keeps the typed name
ok(/const FIND_KEY = 'lawdb_find'/.test(acct) && /u\.searchParams\.delete\('q'\)/.test(acct) && /history\.replaceState/.test(acct) && /\.slice\(0, 120\)/.test(acct), 'the account page keeps the typed name (at most 120 characters), and takes it out of the address');
ok(/Date\.now\(\) - v\.t < 864e5/.test(acct), 'for one day');
ok(/if \(user && !location\.hash && peekFind\(\)\)/.test(acct) && /api\('PATCH', '\/api\/account\/profile', \{ complete: true \}\)/.test(acct) && /location\.hash = '#find'/.test(acct), 'a person who came to list a firm skips the four welcome questions and lands on Add or claim a firm');
ok(/const typedBefore = slug \? '' : peekFind\(\)/.test(acct) && /dropFind\(\); search\.value = typedBefore; find\(\)/.test(acct), 'the search there already holds the name and has run, and the name is used once');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
