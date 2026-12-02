// The thank-you page people land on after paying on Stripe (thank-you.html, thank-you.js):  node --no-warnings scripts/test-thank-you.mjs
//  - it says what was bought and, for a plan, the day of the next charge and that it can be cancelled; for credits, that nothing renews;
//  - the day is a month on, or the last day of a shorter month;
//  - nothing from the web address can put markup or another address on the page;
//  - the page is kept out of search results, and Stripe is sent to it (src/lib/stripe-checkout.js).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { FIRM_PRICE, LAWYER_PRICE } from '../src/lib/plans.js';
import { featuredFields, creditsFields, lawyerFields } from '../src/lib/stripe-checkout.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const box = { module: { exports: {} }, Date, Math, URLSearchParams, console };
vm.runInNewContext(read('thank-you.js'), box, { filename: 'thank-you.js' });
const T = box.module.exports;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---- the day of the next charge
ok(ymd(T.addMonth(new Date(2026, 11, 2))) === '2027-01-02', '2 December is followed by 2 January (across the new year)');
ok(ymd(T.addMonth(new Date(2027, 0, 31))) === '2027-02-28' && ymd(T.addMonth(new Date(2028, 0, 31))) === '2028-02-29', '31 January becomes the last day of February (28, or 29 in a leap year), never 3 March');
ok(ymd(T.addMonth(new Date(2026, 11, 31))) === '2027-01-31' && ymd(T.addMonth(new Date(2027, 2, 31))) === '2027-04-30' && ymd(T.addMonth(new Date(2027, 5, 15))) === '2027-07-15', 'other month ends and ordinary days work too');
ok(T.dayText(new Date(2027, 0, 2)) === 'January 2, 2027', 'the day is written out in words ("January 2, 2027")');

// ---- what it says
const when = 'January 2, 2027';
const firm = T.copyFor('firm', 'xclusive-law-toronto', when), credits = T.copyFor('credits', 'xclusive-law-toronto', when), lawyer = T.copyFor('lawyer', 'xclusive-law-toronto', when);
ok(firm.renews.includes(`You will be charged $${FIRM_PRICE} again on ${when}, and every month after that, until you cancel.`) && /Featured is \$199 CAD a month/.test(firm.renews), 'Featured: the next charge, its amount and the day, every month after that, until cancelled');
ok(/cancel any time/i.test(firm.renews) && /info@lawdb\.ca/.test(firm.renews) && /end of the month you have paid for/.test(firm.renews), 'and how to cancel, and that it stays on until the end of the month paid for');
ok(firm.title.includes('Featured') && /within a minute/.test(firm.lead) && firm.href === '/account/#edit/xclusive-law-toronto' && firm.button === 'Go to my dashboard', 'Featured: says the firm turns Featured within a minute and sends them to their dashboard');
ok(/receipt/.test(firm.note) && /refresh/.test(firm.note), 'and where the amount paid is (Stripe\'s receipt), and what to do if it still says Basic');
ok(lawyer.renews.includes(`You will be charged $${LAWYER_PRICE} again on ${when}, and every month after that, until you cancel.`) && /\$49 CAD a month/.test(lawyer.renews) && lawyer.href === '/xclusive-law-toronto/lawyers', 'the lawyer plan: its own amount and day, and a link to the firm\'s Lawyers page');
ok(/Nothing renews/.test(credits.renews) && !/charged \$/.test(credits.renews) && !/until you cancel/.test(credits.renews) && credits.href === '/account/#market/xclusive-law-toronto' && /balance/.test(credits.lead), 'credits: a one-time purchase, nothing renews, back to the Lead Marketplace tab');
ok(T.copyFor('firm', '', when).href === '/account/' && T.copyFor('credits', '', when).href === '/account/#market' && T.copyFor('lawyer', '', when).href === '/', 'with no firm named the buttons go somewhere sensible');
ok(T.FIRM_PRICE === FIRM_PRICE && T.LAWYER_PRICE === LAWYER_PRICE, 'the prices on the page are the ones in plans.js');

// ---- nothing from the web address is trusted
ok(['xclusive-law-toronto', 'a', 'firm-2'].every((s) => T.slugOf(s) === s) && ['', '../x', '<script>', 'Firm', 'a b', '-x', 'a/b', 'a'.repeat(101), null, undefined, 'javascript:alert(1)'].every((s) => T.slugOf(s) === ''), 'only a plain firm address is used in a link; anything else is dropped');
ok(!/[<>"']/.test(T.copyFor('firm', T.slugOf('"><img src=x onerror=alert(1)>'), when).href) && T.copyFor('lawyer', T.slugOf('//evil.example'), when).href === '/', 'a forged address cannot put markup or another site in the page');
const js = read('thank-you.js');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js) && /textContent/.test(js), 'the page is written with text only, never markup');

// ---- the page itself
const html = read('thank-you.html');
ok(/<meta name="robots" content="noindex,nofollow">/.test(html) && !/<loc>[^<]*thank-you/.test(read('sitemap.xml')) && /<link rel="canonical" href="https:\/\/lawdb\.ca\/thank-you">/.test(html), 'it is kept out of search results and the sitemap');
ok(['tyTitle', 'tyLead', 'tyBox', 'tyRenews', 'tyGo', 'tyNote'].every((id) => html.includes(`id="${id}"`)) && html.includes('<script src="thank-you.js" defer></script>') && html.includes('<script src="site.js" defer></script>'), 'it has the places the script fills in, and loads its script and the site\'s');
ok(/<div class="mk-ok" id="tyBox" role="status" tabindex="-1" hidden>/.test(html) && /<noscript>[\s\S]*renew every month until you cancel/.test(html), 'the "charged next" box is announced to screen readers, and a visitor without JavaScript still reads that plans renew');
ok(!/rlForm|request-a-lawyer\.js|application\/ld\+json/.test(html) && html.includes('id="menuToggle"') && html.includes('class="menu-promo"'), 'it is not the request form, has no structured data, and has the site\'s header and menu');

// ---- Stripe sends people to it
const o = 'https://lawdb.ca';
ok(featuredFields({ origin: o, slug: 'f', email: 'a@b.co', firmName: 'F' }).success_url === `${o}/thank-you?for=firm&firm=f` && creditsFields({ origin: o, slug: 'f', email: 'a@b.co', firmName: 'F', dollars: 100 }).success_url === `${o}/thank-you?for=credits&firm=f` && lawyerFields({ origin: o, firmSlug: 'f', lawyerSlug: 'l', lawyerName: 'L', firmName: 'F' }).success_url === `${o}/thank-you?for=lawyer&firm=f`, 'after paying, Stripe sends a firm, a credit buyer and a lawyer to the thank-you page');

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nthank-you page: all checks passed');
