// The two paid plans and their prices (src/lib/plans.js): every page that talks about what Featured costs says the same two numbers.
//   node --no-warnings scripts/test-plans.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { FIRM_PRICE, LAWYER_PRICE, FIRM_LAWYER_PAGES, FIRM_PRICE_LABEL, LAWYER_PRICE_LABEL, TRIAL_DAYS } from '../src/lib/plans.js';
import { FEATURED_PRICE_LABEL } from '../src/lib/stripe.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

ok(FIRM_PRICE === 199 && LAWYER_PRICE === 49 && FIRM_LAWYER_PAGES === 3 && FIRM_PRICE_LABEL === '$199 / month' && LAWYER_PRICE_LABEL === '$49 / month' && FEATURED_PRICE_LABEL === FIRM_PRICE_LABEL && TRIAL_DAYS === 7, 'a firm is $199 a month with pages for 3 lawyers included, an individual lawyer is $49 a month, and the billing code reads the firm price from the same place');
const PROMO = readFileSync('index.html', 'utf8').match(/<div class="menu-promo">[\s\S]*?\n  <\/div>/)[0]; // the box is the same on every page (apply-featured-promo.mjs --check says so)
ok(PROMO.includes('$199 a month for a firm') && PROMO.includes('pages for up to 3 of its lawyers included') && !PROMO.includes('$49') && !PROMO.includes('$99') && PROMO.includes('>Get Featured<') && PROMO.includes('Pages for your lawyers'), 'the menu box sells the firm plan and the 3 included lawyer pages, does not pitch a separate lawyer price, and keeps its Get Featured button');

// every page and source file that states a price next to the word Featured states one of the two
const SKIP = new Set(['node_modules', '.wrangler', '.git', '.github', 'images', 'data', 'db', 'migrations', 'email-previews']);
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(html|js|mjs|md|jsonc)$/.test(e.name) && !/generated|ARCHITECTURE|STRIPE_SETUP|test-/.test(e.name)) files.push(p);
  }
})('.');
const PRICE = /\$\s?(\d{2,4})(?:\.\d\d)?\s*(?:\/\s*month|a month|per month|\/month)/g;
const wrong = [];
let stated = 0;
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(PRICE)) {
    const around = text.slice(Math.max(0, m.index - 140), m.index + 60);
    if (!/Featured|subscribe|billed/i.test(around)) continue; // a price in some other sentence (a guide on marketing costs) is not ours
    stated++;
    if (![FIRM_PRICE, LAWYER_PRICE].includes(Number(m[1]))) wrong.push(`${f}: ${m[0]}`);
  }
}
ok(stated > 600 && wrong.length === 0, `${stated} price statements about Featured in ${files.length} files, none but $${FIRM_PRICE} and $${LAWYER_PRICE}${wrong.length ? ` (${wrong.slice(0, 4).join(' | ')})` : ''}`);

// the old $89 price is gone from every page and source file (it was the first Featured price; nothing may quote it any more)
const oldPrice = files.filter((f) => /\$\s?89\b/.test(readFileSync(f, 'utf8')));
ok(oldPrice.length === 0, `the old $89 price is nowhere on the site or in its code${oldPrice.length ? ` (${oldPrice.slice(0, 4).join(', ')})` : ''}`);

// the old lawyer price is gone from every page and source file (it was $99 a month, for a lawyer at a Featured firm; the plan is now $49 a month and does not need the firm)
const oldLawyer = files.filter((f) => /\$\s?99\b[^<\n]{0,40}(?:a month|per month|\/ ?month|\/month)/.test(readFileSync(f, 'utf8')) && /Featured|lawyer/i.test(readFileSync(f, 'utf8')));
ok(oldLawyer.length === 0, `the old $99 lawyer price is nowhere on the site or in its code${oldLawyer.length ? ` (${oldLawyer.slice(0, 4).join(', ')})` : ''}`);

// the pitch pages
const page = (f) => readFileSync(f, 'utf8');
const fx = page('for-firms.html'), ly = page('list-your-firm.html'), how = page('how-it-works.html');
ok(/class="pp-price">\$199<small> \/ month/.test(fx) && /class="pp-price">\$199<small> \/ month/.test(ly) && fx.includes('Featured firm') && fx.includes('A page of their own for up to 3 of your lawyers') && ly.includes('A page of their own for up to 3 of your lawyers') && !fx.includes('paid by the lawyer') && !ly.includes('paid by the lawyer'), 'the plan table on For Law Firms and List Your Firm is the Featured firm at $199 and has a row for the 3 included lawyer pages, without a separate lawyer price');
ok(/id="lawyers"/.test(fx) && fx.includes('For lawyers: claim your listing') && fx.includes('$49<small> / month') && fx.includes('On your own') && fx.includes('whether or not your firm is Featured') && fx.includes('data-lawyer-claim') && fx.includes('/lawyer-claim.js') && fx.includes('Your own pin on the LawDB map'), 'For Law Firms has a lawyers section with the free and Featured lawyer listings, the claim form and the pin');
ok(/I am a lawyer at a listed firm\. Can I claim my listing\?/.test(ly) && (ly.match(/I am a lawyer at a listed firm\. Can I claim my listing\?/g) || []).length === 2, 'the FAQ answers lawyers, in the page and in its structured data');
ok(how.includes('$49 a month') && how.includes('Up to 3 lawyers get a page of their own, included') && how.includes('$199 a month for a firm'), 'How it works says what a firm and a lawyer pay');
ok(page('refund-policy.html').includes('$199 per month for a firm and $49 per month for an individual Featured lawyer listing') && page('terms.html').includes('Featured lawyer listing'), 'the terms and the refund policy cover the lawyer listing');

// the claim form
const js = page('lawyer-claim.js');
ok(js.includes("form: 'lawyer-claim'") && js.includes('/api/leads') && !/innerHTML/.test(js), 'the claim form posts to the leads endpoint as a lawyer-claim and writes only text');

// the free trial is 7 days (it was 30), in the one place the code reads it, and the two trials running on 5 December 2026 follow it
const trialLib = readFileSync('src/lib/trial.js', 'utf8'), stripeLib = readFileSync('src/lib/stripe.js', 'utf8');
ok(/from '\.\/plans\.js'/.test(trialLib) && /from '\.\/plans\.js'/.test(stripeLib) && !/TRIAL_DAYS = \d/.test(trialLib) && !/const TRIAL_DAYS = \d/.test(stripeLib), 'trial.js and stripe.js read the trial length from plans.js, they do not repeat it');
ok(/Your first 7 days are free/.test(PROMO) && !/first 30 days|free month/i.test(PROMO), 'the box in every menu says the first 7 days are free');
const trialDb = new DatabaseSync(':memory:');
for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql') && x < '0053').sort()) trialDb.exec(readFileSync(join('migrations', f), 'utf8'));
for (const slug of ['nutakor-law-ottawa', 'goodmanhalioua', 'other-firm', 'old-trial']) trialDb.prepare("INSERT INTO firms (slug, name, city, province, region, data, status) VALUES (?, ?, 'Ottawa', 'ON', 'eastern', '{}', 'live')").run(slug, slug);
const trial = (slug, started, ends, status = 'active') => trialDb.prepare("INSERT INTO firm_trials (firm_slug, source, started_at, ends_at, status) VALUES (?, 'owner', ?, ?, ?)").run(slug, started, ends, status);
trial('nutakor-law-ottawa', '2026-12-05 18:35:45', '2027-01-04 18:35:45'); trial('goodmanhalioua', '2026-12-01 14:19:43', '2026-12-31 14:19:43');
trial('other-firm', '2026-12-02 10:00:00', '2027-01-01 10:00:00');          // an admin-given trial of another firm: not named, not touched
trial('old-trial', '2026-10-01 10:00:00', '2026-10-31 10:00:00', 'ended');   // already over: not touched
const trialMig = readFileSync('migrations/0053_trial_seven_days.sql', 'utf8');
trialDb.exec(trialMig);
const endsAt = (slug) => trialDb.prepare('SELECT ends_at FROM firm_trials WHERE firm_slug = ?').get(slug).ends_at;
ok(endsAt('nutakor-law-ottawa') === '2026-12-12 18:35:45' && endsAt('goodmanhalioua') === '2026-12-08 14:19:43', 'the two running trials now end 7 days after they started');
ok(endsAt('other-firm') === '2027-01-01 10:00:00' && endsAt('old-trial') === '2026-10-31 10:00:00', 'no other trial is changed');
trialDb.exec(trialMig);
ok(endsAt('goodmanhalioua') === '2026-12-08 14:19:43', 'running the migration again changes nothing');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
