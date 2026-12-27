// The List Your Firm page (the page most firms land on) and the For Law Firms page: a firm-name box that carries the typed name through sign-up, three plain steps, real numbers only,
// no generated pictures, and no "$49 lawyer page" line in the selling copy.
//   node --no-warnings scripts/test-list-your-firm.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { leadEmail, leadTeaserEmail, passOnEmail } from '../src/lib/email.js';
import { LEAD_SCRIPT } from '../src/render/firm-chunks.generated.js';
import { BASIC_GETS_ENQUIRY_EMAILS, TRIAL_DAYS } from '../src/lib/plans.js';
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
ok(/id="lySticky"/.test(ly) && /IntersectionObserver/.test(ly) && /\.ly-sticky\{[^}]*bottom:0;/.test(ly), 'a "List your firm, free" bar stays at the bottom of a phone once the first screen has gone (the cookie strip it used to sit above is gone)');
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

// ---- the plans: no dark band behind the cards, and who gets an enquiry by email
ok(/\.tiers\{ padding:10px 0 6px; margin:8px 0 46px; \}/.test(ff) && !/\.tiers\{[^}]*background/.test(ff) && /\.tiers h2\{ color:#2a2a2a; \}/.test(ff), 'there is no black band behind the plans on For Law Firms: the heading and the line under it are dark text on the page');
const cards = (page) => { const t = (page.match(/<div class="pp" id="plan-compare"[\s\S]*?<\/div>\n/) || [''])[0]; const [b, f] = t.split('id="planFeatured"'); return { basic: b || '', feat: f || '' }; };
for (const [name, page] of [['For Law Firms', ff], ['List Your Firm', ly]]) {
  const { basic, feat } = cards(page);
  ok(!/Every enquiry emailed/.test(basic) && /A heads-up when someone sends an enquiry/.test(basic) && /Every enquiry emailed to you in full/.test(feat) && !/Every enquiry emailed/.test(basic + ' ' + (page.match(/<details class="faq-item"><summary>Is the Basic listing free/) ? page.match(/<details class="faq-item"><summary>Is the Basic listing free[\s\S]*?<\/details>/)[0] : '')), `${name}: on the free card an enquiry is a heads-up, and the full enquiry by email is on the Featured card`);
}
ok(BASIC_GETS_ENQUIRY_EMAILS === false, 'one switch in plans.js says a Basic firm does not get the words of an enquiry by email');
const lead = { name: 'Pat Lee', email: 'pat@example.com', phone: '613 555 0142', message: 'I need help with a lease' };
const full = leadEmail('https://lawdb.ca', 'Sample Law', lead), teaser = leadTeaserEmail('https://lawdb.ca', 'Sample Law', { days: TRIAL_DAYS });
ok(['Pat Lee', 'pat@example.com', '613 555 0142', 'I need help with a lease'].every((v) => full.text.includes(v) && full.html.includes(v.replace('@', '@'))), 'a Featured firm is sent the name, email, phone and message');
ok(['Pat', 'pat@', '613', 'lease'].every((v) => !teaser.text.includes(v) && !teaser.html.includes(v)) && /Sample Law/.test(teaser.text) && new RegExp(`free ${TRIAL_DAYS} days`).test(teaser.text) && /\/account\/#leads/.test(teaser.html), 'a Basic firm is only told that an enquiry arrived, and how to read it, with nothing about the person');
const pub = read('src/routes/public.js');
ok(/firm\.featured \|\| BASIC_GETS_ENQUIRY_EMAILS \? leadEmail\(/.test(pub) && /leadTeaserEmail\(origin, firm\.name/.test(pub), 'the enquiry handler sends the full email to Featured firms (paid or in the free week) and the notice to the others');
ok(/A firm with a free Basic listing is only told that an inquiry arrived/.test(read('privacy-policy.html')), 'the privacy policy says so');
const firmPages = readdirSync('firms').filter((f) => f.endsWith('.html'));
ok(firmPages.length > 300 && firmPages.every((f) => { const t = read(join('firms', f)); return /Message sent to LawDB\. We will pass it on to /.test(t) && !/has been notified|will be in touch soon/.test(t); }), `the saved copies, which only reach LawDB, never say the firm was told (${firmPages.length} firm pages)`);

// ---- what a person is told after writing to a firm: the live form is run against each answer the server can give (24 December 2026: firms nobody manages were never told, yet the page said they were)
const formScript = LEAD_SCRIPT.replace(/<\/?script>/g, '').replaceAll('{{NAME}}', 'Sample Law').replaceAll('{{SLUG}}', 'sample-law');
const sendForm = async (own, copy) => {
  let submit; const status = { style: {} }, btn = {}, field = { style: {}, value: 'x' };
  const form = { name: field, email: field, phone: field, message: field, botcheck: {}, addEventListener: (_, f) => { submit = f; }, querySelectorAll: () => [field] };
  const answer = (a) => (a === null ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: a.status < 300, json: async () => a.body }));
  new Function('document', 'FormData', 'fetch', 'location', formScript)({ getElementById: (id) => (id.startsWith('leadForm') ? form : id.startsWith('leadStatus') ? status : btn) }, class {}, (u) => answer(u === '/api/leads' ? own : copy), { pathname: '/samplelaw' });
  submit({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 5));
  return { said: status.textContent, sent: field.style.display === 'none', again: btn.disabled === false };
};
const good = { status: 200, body: { success: true } }, saved = (notified) => ({ status: 201, body: { ok: true, notified } });
const told = await sendForm(saved(true), good), nobody = await sendForm(saved(false), good), onlyCopy = await sendForm(null, good), noCopy = await sendForm(saved(false), null), neither = await sendForm({ status: 500, body: {} }, null);
ok(told.sent && /Sample Law has been notified\./.test(told.said), 'when somebody at the firm is emailed, the person reads that the firm has been notified');
ok(nobody.sent && !/notified/.test(nobody.said) && /does not manage its page here yet, so we will pass your message on/.test(nobody.said) && /call the firm/.test(nobody.said), 'when nobody at the firm can be emailed, the person reads that LawDB will pass the message on, and to call if it is urgent');
ok(noCopy.said === nobody.said && noCopy.sent, 'a message we saved counts as sent even if the outside copy fails');
ok(onlyCopy.sent && !/notified/.test(onlyCopy.said) && /We will pass it on to Sample Law/.test(onlyCopy.said), 'if only the outside copy went through, nothing is promised about the firm');
ok(!neither.sent && neither.again && /Something went wrong/.test(neither.said), 'if nothing went through, the person can try again');
const pass = passOnEmail('https://lawdb.ca', 'Sample <Law>', '613 555 0100', { name: 'Pat Lee', email: 'pat@example.com', phone: '613 555 0142', message: 'I need help <b>with</b> a lease' });
ok(['Pat Lee', 'pat@example.com', '613 555 0142', '613 555 0100', 'has not been told', '/admin/#leads'].every((v) => pass.text.includes(v) && pass.html.includes(v)) && /^Please pass on/.test(pass.subject) && !/<b>with|<Law>/.test(pass.html), 'the alert to the admin carries the whole message and the firm\'s phone number, with the person\'s text escaped');
ok(/If nobody at the firm manages its listing yet, the page tells you so, and LawDB reads your message/.test(read('privacy-policy.html')), 'the privacy policy says LawDB reads those messages');
ok(!/enquiry emails carry on as before|Your enquiry emails keep coming either way/.test(read('src/lib/email.js')), 'no email still tells a Basic firm its enquiry emails carry on');

// ---- the hamburger menu and the For Law Firms buttons
const drawerLinks = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.wrangler', '.git'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (p.endsWith('.html') || p === 'scripts/case-page.shell.html') { const t = read(p); const i = t.indexOf('id="menuDrawer"'); if (i > 0) drawerLinks.push([p, t.slice(i, t.indexOf('</nav>', i))]); }
  }
})('.');
ok(drawerLinks.length > 700 && drawerLinks.every(([, d]) => d.includes('<a href="/list-your-firm">List Your Firm</a>') && !d.includes('Grow Leads to Your Law Firm</a>') && d.includes('<a href="/list-your-firm">List Your Firm</a>\n') && /List Your Firm<\/a>\s*<a href="\/for-firms">For Law Firms<\/a>/.test(d)), `the hamburger menu on all ${drawerLinks.length} pages has "List Your Firm" and then "For Law Firms", and no "Grow Leads to Your Law Firm"`);
ok(/@media \(max-width:680px\)\{\s*\.hx \.promo-links\{ flex-direction:column; align-items:stretch;/.test(ff), 'on a phone the four buttons and links on For Law Firms stack in one column');

// ---- the totals typed into pages stay current
const typed = [...(ff.matchAll(/data-live="(firms|cities|provinces)">([\d,]+)</g))].map((m) => m[1] + ':' + m[2]);
ok(['firms', 'cities', 'provinces'].every((k) => typed.some((t) => t.startsWith(k + ':'))) && !typed.some((t) => /1,092/.test(t)) && !/across Ontario, Quebec, British Columbia, Alberta and Manitoba/.test(ff), 'For Law Firms shows firm, city and province totals (filled in live, and kept current in the file), with no hand-typed list of provinces');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
