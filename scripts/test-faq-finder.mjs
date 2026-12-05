// The questions a firm answers on its own website (src/lib/faq-finder.js, its hook in src/routes/admin.js, scripts/find-firm-faqs.mjs and scripts/apply-firm-faqs.mjs):
//   node --no-warnings scripts/test-faq-finder.mjs
// The pages are pretend (no internet); the database is the real one built from the migrations (scripts/lib/intake-harness.mjs).
import { readFileSync, existsSync } from 'node:fs';
import { jsonLdFaqs, faqLinks, faqsOnPage, pageLines, pairsFromLines, cleanFaqs, findFaqs, fillFaqsFromSite, MAX_FAQS } from '../src/lib/faq-finder.js';
import { robotsDisallows } from '../src/lib/site-enrich.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};
const enc = (s) => new TextEncoder().encode(s);

const SITE = 'https://faq-law.example';
const Q1 = 'How long does it take to probate an estate?';
const A1 = 'It depends on the size of the estate and whether anyone disagrees with the will. A simple estate often takes a few months, while a contested one can take much longer, because the court has to approve each step.';
const Q2 = 'Do I need a lawyer to make a will?';
const A2 = 'You are not required to have one, but a lawyer can make sure the will is signed and witnessed correctly, which is where homemade wills most often go wrong. A lawyer can also point out things you may not have thought about.';
const Q3 = 'What happens if I die without a will?';
const A3 = 'The law of your province decides who receives your property, in a fixed order that starts with your spouse and children. That may not be what you would have chosen, and it can take the court longer to appoint someone to deal with the estate.';
const Q4 = 'Can I change my will later on?';
const A4 = 'Yes. You can change a will at any time while you have capacity, either by making a new one or by adding a codicil. A new will usually states that it replaces every earlier will, which avoids any confusion later.';
const Q5 = 'Who should I choose as my executor?';
const A5 = 'Choose someone you trust who is organised and willing, and think about a replacement in case they cannot act. The role involves paperwork, deadlines and dealing with banks, so it is often a lot of work for a family member.';
const page = (body, head = '') => `<!doctype html><html><head><meta charset="utf-8">${head}<style>.x{color:red}</style><script>var t = "<details><summary>Fake question in a script?</summary>${A1}</details>";</script></head><body><nav><h3>Is this in the menu?</h3><p>${A2}</p></nav>${body}<footer><h3>Why choose us?</h3><p>Because.</p></footer></body></html>`;

// ---------------------------------------------------------------- reading one page
const ld = jsonLdFaqs(page('<p>x</p>', `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: Q1, acceptedAnswer: { '@type': 'Answer', text: `<p>${A1}</p>` } }, { '@type': 'Question', name: Q2, acceptedAnswer: { '@type': 'Answer', text: A2 } }] })}</script>`));
ok(ld.length === 2 && ld[0].q === Q1 && ld[0].a === A1 && ld[1].a === A2, 'schema.org FAQPage markup (JSON-LD) is read, with the answer as plain text');
ok(jsonLdFaqs('<script type="application/ld+json">{ not json </script>').length === 0 && jsonLdFaqs('<p>none</p>').length === 0, 'JSON-LD that is not JSON, or no markup, is nothing');
const graph = jsonLdFaqs(`<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'WebSite' }, { '@type': ['FAQPage'], mainEntity: { '@type': 'Question', name: Q3, acceptedAnswer: [{ '@type': 'Answer', text: A3 }] } }] })}</script>`);
ok(graph.length === 1 && graph[0].q === Q3, 'a FAQPage inside @graph, with one question and a list of answers, is read too');
const det = faqsOnPage(page(`<details><summary>${Q1}</summary><p>${A1}</p></details><details><summary><h3>${Q2}</h3></summary><div>${A2}</div></details>`));
ok(det.length === 2 && det[0].q === Q1 && det[0].a === A1 && det[1].q === Q2, '<details> and <summary> blocks are read on any page');
const loose = page(`<h2>Welcome</h2><p>We are a law firm.</p><h3>${Q1}</h3><p>${A1}</p>`);
ok(faqsOnPage(loose).length === 0 && faqsOnPage(loose, { onFaqPage: true }).length === 1, 'a question heading is taken from a FAQ page only, not from any page');
const heads = pairsFromLines(pageLines(page(`<h1>FAQ</h1><h2>1. ${Q1}</h2><p>${A1}</p><p>${A2}</p><h2>${Q3}</h2><p>${A3}</p><h2>Not a question</h2><p>Some words under a heading that is not a question, so they are nobody's answer.</p><p><strong>${Q4}</strong> ${A4}</p>`)));
ok(heads.length === 3 && heads[0].q.endsWith('estate?') && heads[0].a.includes(A2.slice(0, 30)) && heads[2].q === Q4 && heads[2].a.startsWith('Yes.'), 'headings that end in "?" and a bold lead-in are paired with the paragraphs under them, up to the next heading');
const all = faqsOnPage(page(`<details><summary>${Q1}</summary><p>${A1}</p></details>`), { onFaqPage: true }).map((x) => x.q);
ok(!all.includes('Fake question in a script?') && !all.includes('Is this in the menu?') && !all.includes('Why choose us?'), 'scripts, the menu and the footer are not read');

const home = (links) => page(`<h1>Welcome</h1>${links.map(([h, t]) => `<a href="${h}">${t}</a>`).join(' ')}<a href="https://other.example/faq">Other FAQ</a><a href="/blog/faq-about-wills">A blog post</a>`);
const l = faqLinks(home([['/faq', 'FAQ'], ['/about', 'About us'], ['/frequently-asked-questions', 'Questions']]), `${SITE}/`);
ok(l.length === 2 && l[0] === `${SITE}/faq` && !l.some((u) => /other\.example|blog/.test(u)), 'the links to a FAQ page on the same site are found, and nothing else');

// ---------------------------------------------------------------- what is fit to show
const good = (q, a, url = `${SITE}/faq`) => ({ q, a, url });
const kept = cleanFaqs([good(Q1, A1), good(Q2, A2)], { website: SITE });
ok(kept.length === 2 && kept[0].q === Q1 && kept[0].a === A1 && kept[0].url === `${SITE}/faq`, 'a clear question with a plain answer from the firm\'s own site is kept as it was written');
ok(cleanFaqs([good(Q1, A1), good(Q1.toUpperCase(), A1)], { website: SITE }).length === 1, 'the same question twice is shown once');
ok(cleanFaqs([good(Q1, A1), good(Q2, A2), good(Q3, A3), good(Q4, A4), good(Q5, A5)], { website: SITE }).length === MAX_FAQS, `at most ${MAX_FAQS}`);
ok(cleanFaqs([good(Q1, A1, 'https://elsewhere.example/faq')], { website: SITE }) === null && cleanFaqs([good(Q1, A1, 'http://faq-law.example/faq')], { website: SITE }) === null && cleanFaqs([good(Q1, A1, '')], { website: SITE }) === null, 'an answer must come from a https page of the firm\'s own website');
const n = cleanFaqs([good('2. ' + Q1, 'A: ' + A1.replace('estate often', 'estate  often ,'))], { website: SITE });
ok(n && n[0].q === Q1 && n[0].a.startsWith('It depends') && !/ ,/.test(n[0].a), 'a question number, an "A:" and a stray space before a comma are tidied');
const sub = (q, a) => cleanFaqs([good(q, a)], { website: SITE, name: 'MG Law' });
ok(sub('Why choose MG Law for your injury claim?', A1) === null && sub('How is MG Law different?', A1) === null && sub('What sets our team apart from other lawyers?', A1) === null && sub('Do you offer a free consultation for estate matters?', A1) === null, 'questions that are marketing (why choose us, how are we different, a free consultation) are left out');
ok(sub('How does MG Law handle an estate?', A1) === null && sub('How long does an estate take to settle in Ontario?', A1) !== null, 'a question that names the firm is left out; one about the work is kept');
const subN = (q, a, name) => cleanFaqs([good(q, a)], { website: SITE, name });
ok(subN('What outcomes can Saggi Law Firm achieve for criminal charges?', A1, 'Mandeep Saggi Criminal Lawyer') === null && subN('What legal services does James Deep Law offer?', A1, 'James Deep Law Professional Corporation') === null
  && subN('How is child support worked out in a case like mine?', A1, 'Align Family Law') !== null && subN('What happens to a criminal charge when the accused has no record?', A1, 'Smith Criminal Defence') !== null && subN('Do I need a lawyer to buy a home in Toronto?', A1, 'Toronto Law') !== null, 'a firm\'s own name or surname in a question is left out; its practice area or its city is not');
ok(subN(Q1, 'The firm has secured the withdrawal or dismissal of thousands of criminal charges, many of them resolved well before any trial date was set.', 'X') === null && subN(Q1, 'With over 20 years of experience in estate matters we can guide families through every step of an application to the court.', 'X') === null && subN(Q1, 'Our lawyers specialize in estate disputes and have a proven track record in front of the court at every level in the province.', 'X') === null, 'an answer that boasts about the firm\'s results, its years or its speciality is left out');
ok(cleanFaqs([good('How long does it take?', 'Please call us at 613-555-0100 and we will explain how long a typical estate takes to settle in Ontario in your case.')], { website: SITE }) === null
  && sub(Q1, 'Contact us today to find out how long probate takes for an estate like yours, because each situation is different and the timeline depends on the court.') === null
  && sub(Q1, `${A1} Our fee for this is $1,500 plus tax and disbursements in a typical estate.`) === null
  && sub(Q1, `${A1} The first meeting is free of charge.`) === null
  && sub(Q1, `${A1} Read more at https://faq-law.example/probate.`) === null
  && sub(Q1, `${A1} E-mail info@faq-law.example with questions.`) === null, 'an answer with a phone number, a "contact us", a price, "free", a link or an e-mail address is left out');
ok(sub(Q1, 'Yes.') === null && sub(Q1, A1 + ' ' + A1 + ' ' + A1)[0].a.split(' ').length <= 71, 'an answer too short to help is left out; a very long one is cut');
ok(sub(Q1, 'We are the best estate lawyers in Ontario and we guarantee the result of every probate application we file for our clients.') === null, 'a claim the site\'s text rules refuse ("best", "guarantee") is left out');
ok(cleanFaqs(null) === null && cleanFaqs([null, 5, {}, { q: 1, a: 2 }]) === null && cleanFaqs([]) === null, 'rubbish in is nothing out');

// ---------------------------------------------------------------- robots.txt (a bug that stopped every Squarespace site from being read)
const SQ = 'User-agent: GPTBot\nUser-agent: *\nDisallow: /config\nDisallow: /search\nDisallow: /account$\nDisallow: /api/\nDisallow:/*?author=*\nDisallow:/*&author=*\nDisallow:/*?tag=*';
ok(!robotsDisallows(SQ, '/') && !robotsDisallows(SQ, '/faq') && robotsDisallows(SQ, '/config') && robotsDisallows(SQ, '/account') && !robotsDisallows(SQ, '/account/x') && robotsDisallows(SQ, '/api/x'), 'a Squarespace robots.txt (rules that start with "/*?") allows the pages and still refuses the folders it names');

// ---------------------------------------------------------------- the job
const serve = (map, log = []) => async (env, url) => { log.push(url); const u = String(url); const hit = Object.keys(map).find((k) => u === k || u === k + '/'); if (!hit) throw new Error('404'); return { url: hit, bytes: enc(map[hit]) }; };
const faqPage = page(`<h1>FAQ</h1><details><summary>${Q1}</summary><p>${A1}</p></details><details><summary>${Q2}</summary><p>${A2}</p></details><details><summary>${Q3}</summary><p>${A3}</p></details>`);
let log = [];
let r = await findFaqs({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /admin/', [`${SITE}/`]: home([['/faq', 'FAQ']]), [`${SITE}/faq`]: faqPage }, log) });
ok(r.candidates.length === 3 && r.candidates.every((c) => c.url === `${SITE}/faq`) && r.pages.length === 2 && log.length === 3, 'the home page and the FAQ page it links to are read: 3 answers, from the page they are on');
log = [];
r = await findFaqs({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /', [`${SITE}/`]: faqPage }, log) });
ok(r.candidates.length === 0 && /asks not to be read/.test(r.note) && log.length === 1, 'a website whose robots.txt disallows everything is not read at all');
log = [];
r = await findFaqs({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /faq', [`${SITE}/`]: home([['/faq', 'FAQ']]), [`${SITE}/faq`]: faqPage }, log) });
ok(r.candidates.length === 0 && !log.includes(`${SITE}/faq`), 'a page robots.txt disallows is not read either');
log = [];
r = await findFaqs({}, SITE, { get: serve({ [`${SITE}/`]: page('<p>Welcome</p>'), [`${SITE}/faq`]: faqPage }, log) });
ok(r.candidates.length === 3 && log.includes(`${SITE}/faq`) && log.length <= 4, 'with no link, /faq is tried, with no robots.txt on the site, and never more than four requests');
r = await findFaqs({}, SITE, { get: serve({}) });
ok(r.candidates.length === 0 && /could not be read/.test(r.note), 'a website that does not answer is a note, not an error');
ok((await findFaqs({}, '', {})).candidates.length === 0 && (await findFaqs({}, 'http://127.0.0.1/x', {})).candidates.length === 0, 'no website, or a private address, is nothing');

const { raw: sql, d1 } = makeDb();
const env = { DB: d1 };
const firm = (slug, extra = {}, status = 'live') => sql.prepare("INSERT INTO firms (slug, name, city, province, region, data, status) VALUES (?, ?, 'Ottawa', 'ON', 'eastern', ?, ?)").run(slug, slug, JSON.stringify({ name: slug, website: SITE, ...extra }), status);
const faqs = (slug) => JSON.parse(sql.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data).faqs;
const audits = () => sql.prepare("SELECT detail FROM audit_log WHERE action = 'site.faqs' ORDER BY id").all().map((x) => JSON.parse(x.detail));
const get = serve({ [`${SITE}/robots.txt`]: '', [`${SITE}/`]: home([['/faq', 'FAQ']]), [`${SITE}/faq`]: faqPage });
firm('new-firm'); firm('has-some', { faqs: [{ q: Q1, a: A1, url: `${SITE}/faq` }] }); firm('switched-off', { faqsOff: true }); firm('no-site', { website: '' }); firm('pending-firm', {}, 'pending'); firm('empty-site', { website: 'https://empty.example' });
const f1 = await fillFaqsFromSite(env, null, 'new-firm', { get });
const stored = faqs('new-firm');
ok(f1.found === 3 && stored.length === 3 && stored.every((x) => x.url === `${SITE}/faq` && x.q && x.a) && stored[0].q === Q1, 'an approved firm gets its answers, with the page each came from');
ok(audits().length === 1 && audits()[0].found === 3 && audits()[0].read === 2, 'and the run is written to the activity log');
ok((await fillFaqsFromSite(env, null, 'new-firm', { get })).skipped === 'it already has FAQs' && faqs('new-firm').length === 3, 'a second run changes nothing');
ok((await fillFaqsFromSite(env, null, 'has-some', { get })).skipped === 'it already has FAQs' && faqs('has-some').length === 1, 'a firm that already has FAQs keeps exactly those');
ok((await fillFaqsFromSite(env, null, 'switched-off', { get })).skipped && faqs('switched-off') === undefined, 'a firm with FAQs switched off is never given any');
ok((await fillFaqsFromSite(env, null, 'no-site', { get })).skipped === 'no website on file' && (await fillFaqsFromSite(env, null, 'pending-firm', { get })).skipped === 'not a live listing' && (await fillFaqsFromSite(env, null, 'no-such-firm', { get })).skipped === 'not a live listing', 'no website, a firm that is not live and an unknown firm are skipped');
const none = await fillFaqsFromSite(env, null, 'empty-site', { get: serve({ 'https://empty.example/': page('<p>Welcome to our firm</p>') }) });
ok(none.found === 0 && /no FAQs found/.test(none.note) && faqs('empty-site') === undefined, 'a site with no FAQs is a note, and nothing is saved');
const boom = await fillFaqsFromSite({ DB: { prepare() { throw new Error('db down'); } } }, null, 'new-firm', { get });
ok(boom.found === 0 && /something went wrong/.test(boom.note), 'it never throws: a failure is a note');

// ---------------------------------------------------------------- where it is wired in
const admin = read('src/routes/admin.js'), ui = read('admin/ui.js'), dyn = read('src/routes/dynamic.js'), pkg = read('package.json');
ok(/fillFromSite\(env, admin, m\.slug\)\.then\(\(\) => fillCommentsFromSite\(env, admin, m\.slug\)\)\.then\(\(\) => fillFaqsFromSite\(env, admin, m\.slug\)\)/.test(admin), 'approving a listing reads its FAQs too, after the logo, the cover and the comments');
ok(/faqs: await fillFaqsFromSite\(env, admin, params\.slug\)/.test(admin) && /r\.faqs/.test(ui), 'the admin\'s "Look now" button reads them as well and says what it found');
ok(/'faqs', 'faqsOff'/.test(dyn), 'the list every browser downloads leaves the FAQs out (they are only needed on the firm\'s own page)');
ok(/db\/faqs-updates\.sql/.test(pkg) && existsSync(new URL('../db/faqs-updates.sql', import.meta.url)), 'db/faqs-updates.sql is applied with the other updates');
const upd = read('db/faqs-updates.sql');
ok(/json_extract\(data, '\$\.faqs'\) IS NULL AND COALESCE\(json_extract\(data, '\$\.faqsOff'\), 0\) = 0/.test(upd) && upd.split('\n').filter((l) => l && !l.startsWith('--')).every((l) => /^UPDATE firms SET data = json_set\(data, '\$\.faqs', json\('.*'\)\), updated_at = datetime\('now'\) WHERE slug = '[a-z0-9-]+' AND json_extract\(data, '\$\.faqs'\) IS NULL AND COALESCE\(json_extract\(data, '\$\.faqsOff'\), 0\) = 0;$/.test(l)), 'the update only fills a firm that has no FAQs and has not switched them off, and does nothing else');
const stats = (upd.match(/^UPDATE firms/gm) || []).length;
ok(stats > 0, `${stats} firms have answers of their own in the update`);
console.error = quiet;

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
