// The public Lead Marketplace page (marketplace.html):  node --no-warnings scripts/test-marketplace.mjs
// It sells the marketplace to law firms (a headline, the price of an inquiry, samples of what a firm sees and gets, how it works, the questions) and says honestly
// what is available today; it has no form and collects nothing (the owner does not want a waitlist; the working marketplace behind it is opened by the admin);
// it shows no consumer data; its words follow the rules in docs/MARKETPLACE_LEGAL.md; the prices on it are the real ones; and the rest of the site links to it.
// (Redesigned on 5 December 2026: the owner said the old page was ugly and was not selling anyone.)
import { readFileSync } from 'node:fs';
import { LEAD_SLIM } from '../src/render/firm-chunks.generated.js';
import { DEFAULTS } from '../src/lib/marketplace.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

const html = readFileSync('marketplace.html', 'utf8');
const main = html.slice(html.indexOf('<div class="wrap3 mk">'), html.indexOf('<footer class="site-footer">'));
const mainText = main.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

// ---- SEO
const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
ok(title.length >= 30 && title.length <= 65 && /Lead Marketplace/.test(title) && title.endsWith('| LawDB.ca'), `the title names the Lead Marketplace and the site (${title.length} characters)`);
ok(desc.length >= 100 && desc.length <= 160 && /Lead Marketplace/.test(desc) && /unlock/i.test(desc) && !/nothing is available|coming soon/i.test(desc), `the meta description says what it is and is true on any day, whether or not an inquiry is waiting (${desc.length} characters)`);
ok(html.includes('<link rel="canonical" href="https://lawdb.ca/marketplace">') && html.includes('<meta property="og:url" content="https://lawdb.ca/marketplace">') && html.includes('<meta property="og:title"') && html.includes('<meta name="twitter:card"'), 'canonical, Open Graph and Twitter tags are set');
ok(!/noindex/i.test(html), 'the page is open to search engines');
ok((html.match(/<h1\b/g) || []).length === 1 && /<h1[^>]*>Inquiries from people looking for a lawyer\. Pay only for the ones you unlock\.<\/h1>/.test(html) && /LawDB Lead Marketplace &middot;/.test(main), 'one h1 that says what a firm gets, with "LawDB Lead Marketplace" above it');
const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const faq = ld.find((d) => d['@type'] === 'FAQPage');
ok(ld.some((d) => d['@type'] === 'WebPage' && d.url === 'https://lawdb.ca/marketplace') && faq && faq.mainEntity.length === (html.match(/<details>/g) || []).length && faq.mainEntity.length >= 5 && faq.mainEntity.every((q) => html.includes(`<summary>${q.name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</summary>`)), 'structured data: a WebPage and an FAQPage with every visible question');
ok(/<loc>https:\/\/lawdb\.ca\/marketplace<\/loc>/.test(readFileSync('sitemap.xml', 'utf8')), 'it is in the sitemap');
ok(/href="\/marketplace"/.test(readFileSync('for-firms.html', 'utf8')) && /Lead Marketplace: coming soon/.test(readFileSync('for-firms.html', 'utf8')), 'the For Law Firms page links to it');
const FOOT = '<li><a href="/marketplace">Lead Marketplace</a></li>';
ok(html.includes(FOOT) && readFileSync('scripts/case-page.shell.html', 'utf8').includes(FOOT) && readFileSync('src/render/firm-chunks.generated.js', 'utf8').includes('href=\\"/marketplace\\">Lead Marketplace</a>'), 'the footer has the Lead Marketplace link (page, template, the pages the Worker draws)');

// ---- what the page says
ok(/Nothing available right now/.test(main) && /Inquiries will come soon/.test(main) && (main.match(/role="status"/g) || []).length === 2, 'while it is closed it says nothing is available right now and that inquiries will come soon (and when open, how many are waiting)');
ok(!/waitlist|wait list|join the|sign up|subscribe|notify me/i.test(mainText), 'there is no waitlist and no sign-up wording');
ok(!/<form\b|<input\b|<textarea\b|<select\b/i.test(main) && (main.match(/<button\b/g) || []).length === 2 && (main.match(/<button class="mk-unlock" type="button" disabled>/g) || []).length === 2, 'the page has no form: its only buttons are the switched-off Unlock buttons of the two sample inquiries');
ok(JSON.stringify([...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])) === '["site.js"]' && !/\/api\//.test(main), 'the only script is the site\'s own, and the page sends nothing anywhere');
ok(/data-market-price="injury"/.test(main) && /\[data-market-price=/.test(readFileSync('site.js', 'utf8')) && /prices: cfg\.prices, rules: \{ discountPercent: cfg\.discountPercent/.test(readFileSync('src/routes/marketplace.js', 'utf8')) && /featuredFree: !!cfg\.featuredFree/.test(readFileSync('src/routes/marketplace.js', 'utf8')), 'the prices and rules are filled in from the public status, so a change the admin makes shows on the page');
ok((main.match(/<p class="mk-flag">Example lead, not a real inquiry<\/p>/g) || []).length === 2 && (main.match(/aria-label="Example inquiry card, not a real inquiry"/g) || []).length === 2 && /<p class="mk-flag">After you unlock it \(example, not real\)<\/p>/.test(main), 'there are two sample inquiries labelled "Example lead, not a real inquiry", and a third, labelled as an example, for what a firm gets after unlocking');
// the sample view shows what a firm sees: practice area, place, urgency, how long ago, a short summary, and details that are hidden
const cards = [...main.matchAll(/<figure class="mk-card" aria-label="Example inquiry card[\s\S]*?<\/figure>/g)].map((m) => m[0]);
ok(cards.length === 2 && cards.every((c) => /class="mk-chip mk-hot">Urgent:/.test(c) && /class="mk-age">Posted /.test(c) && /<p class="mk-sum">[^<]{60,}<\/p>/.test(c) && /class="mk-hide" aria-hidden="true"/.test(c)), 'each sample card shows the urgency, how long ago it came in, a short brief and hidden contact details');
ok(/Personal injury/.test(cards[0] || '') && /Family law/.test(cards[1] || '') && /needs help today/.test(cards[0] || '') && /this week/.test(cards[1] || ''), 'the two samples differ: an injury inquiry that needs help today and a family inquiry for this week');
// "available right now" is a number from the status, never an inquiry
ok(/data-market-count/.test(main) && /data-market-some hidden/.test(main) && /data-market-none hidden/.test(main) && /waiting right now/.test(main) && /No inquiries waiting right now/.test(main), 'when it is open the board says how many inquiries are waiting (or that none are)');
ok(/\[data-market-count\]/.test(readFileSync('site.js', 'utf8')) && /n === 1 \? '1 inquiry' : n \+ ' inquiries'/.test(readFileSync('site.js', 'utf8')) && /available: await mk\.countAvailable\(env\)/.test(readFileSync('src/routes/marketplace.js', 'utf8')), 'the number comes from the public status, which returns a count and nothing about any inquiry');
ok(/data-market-closed>Opening soon<\/span><span data-market-open="inline" hidden>Now open/.test(main) && /It changes from day to day/.test(main), 'the page says "Now open" when it is open, and its answer about inquiries to unlock is true on any day');
ok(/Featured firms see a new inquiry 20 minutes before everyone else/.test(main), 'it says Featured firms see a new inquiry 20 minutes first');
ok(!/@(?!example\.com)[a-z0-9-]+\.[a-z]{2,}/i.test(main) && !/\(\d{3}\) \d{3}-\d{4}/.test(main.replace(/\(555\) 010-0100/g, '')), 'no real-looking consumer data: the only email is @example.com and the only phone is a 555 example');
ok(/class="mk-hide" aria-hidden="true"/.test(main) && /\.mk-blur\{[^}]*filter:blur/.test(html), 'the contact details in the sample are blurred and hidden from screen readers');
const section = (title) => { const i = main.indexOf(`<h2>${title}</h2>`); return i < 0 ? '' : main.slice(i, main.indexOf('<h2>', i + 5) < 0 ? undefined : main.indexOf('<h2>', i + 5)); };
const steps = (s) => (s.match(/<li><span class="mk-n"/g) || []).length;
ok(steps(section('How it works')) === 3, 'a three-step "How it works"');
const pays = section('How a firm gets started and pays');
ok(steps(pays) === 3 && /Sign in and get verified/.test(pays) && /Add credits/.test(pays) && /Unlock the inquiries you want/.test(pays) && /href="\/account\/#market"/.test(pays), 'a three-step "How a firm gets started and pays": get verified, add credits, unlock, with a button to the account');
ok(/one credit is one Canadian dollar/i.test(pays) && /Stripe/.test(pays) && /never sees your card/.test(pays) && /from 25 to 5,000/.test(pays), 'it says what a credit is, who takes the card, and the range a firm can add');
for (const b of ['Exclusive inquiries', 'Pay only when you unlock', 'See everything, or only your area', 'Verified firms only', 'Junk comes back as credits', 'Honest about what it is']) ok(main.includes(`<h3>${b}</h3>`), `benefit: ${b}`);
ok(/href="\/list-your-firm"/.test(main) && /href="\/for-firms"/.test(main), 'the only thing to do for now is to list or claim a firm, and see what Featured adds');
const withoutReferralAnswer = mainText.replace(/Is this a referral service\?/g, '').replace(/No\. LawDB is an independent directory[^.]*\./, '');
ok(!/\b(referral|referrals|commission|client for sale|clients for sale|success fee|percentage of)\b/i.test(withoutReferralAnswer), 'the page avoids "referral", "commission" and "client for sale" (it says "inquiry", "unlock", "advertising")');
ok(/flat advertising fee set by LawDB\. It does not depend on whether the person hires you, and LawDB takes no share of any fee/.test(mainText), 'it says the fee is flat and never depends on whether the person hires the firm');
ok(!/\b(best|top-rated|guarantee[sd]?|#1|leading)\b/i.test(mainText), 'no restricted advertising claims on the page');
const AREAS = ['injury', 'criminal', 'business', 'family', 'immigration', 'employment', 'litigation', 'wills', 'realestate', 'traffic'];
const shown = Object.fromEntries(AREAS.map((a) => [a, Number((main.match(new RegExp(`data-market-price="${a}">(\\d+)<`)) || [])[1])]));
ok(AREAS.every((a) => shown[a] === DEFAULTS.prices[a]), 'the price shown for each of the ten practice areas is the real one (DEFAULTS in src/lib/marketplace.js): change one and this test says to change the page');
const lo = Math.min(...Object.values(DEFAULTS.prices)), hi = Math.max(...Object.values(DEFAULTS.prices));
ok(new RegExp(`data-market-minprice>${lo}<`).test(main) && new RegExp(`data-market-maxprice>${hi}<`).test(main) && new RegExp(`data-market-discount>${DEFAULTS.discountPercent}<`).test(main) && new RegExp(`data-market-hours>${DEFAULTS.fullHours}<`).test(main) && new RegExp(`data-market-expiry>${DEFAULTS.expiryDays}<`).test(main) && new RegExp(`${DEFAULTS.headStartMinutes} minutes before everyone else`).test(main), 'the lowest and highest price, the discount, the hours, the days to expiry and the Featured head start on the page are the real ones');
ok(/data-market-free hidden/.test(main) && /Firms that pay for Featured unlock inquiries at no cost/.test(main) && DEFAULTS.featuredFree === true, 'the "Featured firms unlock at no cost" band is hidden until the status says it is on, and it is on by default');
ok(!/\b\d+\s*(leads|inquiries) (a|per) (week|month|day)\b/i.test(mainText) && !/\b(thousands|hundreds) of (leads|inquiries)\b/i.test(mainText) && !/\b\d+%\s*(of (people|clients)|hire|convert)/i.test(mainText), 'prices are real, but there are still no volume or conversion claims');
ok(/not legal advice/.test(mainText) && /can be wrong/.test(mainText) && /automated/.test(mainText) && /gives no legal advice/.test(mainText), 'the page says the assistant is automated, gives no legal advice, and that its brief can be wrong');

// ---- the page itself is inert: the working parts (request page, firm tab, admin) are tested in test-lead-marketplace.mjs and scripts/smoke.mjs
ok(LEAD_SLIM.includes('will share these details with {{NAME}} so they can respond'), 'a firm\'s own form still says the enquiry goes to that firm (the optional box for the marketplace is separate and hidden until it opens)');

console.log(bad ? `\n${bad} check(s) failed` : '\nmarketplace checks passed');
process.exit(bad ? 1 : 0);
