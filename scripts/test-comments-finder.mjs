// Client comments found on a newly approved firm's own website (src/lib/comments-finder.js, its hook in src/routes/admin.js and the admin's "Look now" button):
//   node --no-warnings scripts/test-comments-finder.mjs
// The pages are pretend (no internet); the database is the real one built from the migrations (scripts/lib/intake-harness.mjs).
import { readFileSync } from 'node:fs';
import { readBlocks, jsonLdReviews, candidateLinks, candidatesOnPage, genuine, splitNameChunk, splitAuthor, decodeHtml, findComments, fillCommentsFromSite } from '../src/lib/comments-finder.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};
const enc = (s) => new TextEncoder().encode(s);

const A = 'I had a wonderful experience with this firm. They explained every step of my case clearly and always answered my calls right away.';
const B = 'Professional, kind and very responsive. I would recommend them to anyone who needs help with a real estate purchase in Ottawa.';
const C = 'My lawyer was thorough and patient with me. I always felt that my questions mattered and the whole process was less stressful than I feared.';
const page = (body, head = '') => `<!doctype html><html><head><meta charset="utf-8">${head}<style>.x{color:red}</style><script>var t = "<blockquote>I would recommend them to anyone really, a great script string</blockquote>";</script></head><body>${body}</body></html>`;

// ---------------------------------------------------------------- reading one page
const ld = jsonLdReviews(page('<p>x</p>', `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'LegalService', review: [{ '@type': 'Review', reviewBody: A, author: { '@type': 'Person', name: 'Maria Gonzalez' } }, { '@type': 'Review', reviewBody: B, author: 'Alex P.' }] })}</script>`));
ok(ld.length === 2 && ld[0].text === A && ld[0].author === 'Maria Gonzalez' && ld[1].author === 'Alex P.', 'schema.org reviews (JSON-LD) are read, with the reviewer');
ok(jsonLdReviews('<script type="application/ld+json">{ not json </script>').length === 0, 'JSON-LD that is not JSON is ignored');
const micro = candidatesOnPage(page(`<div itemprop="reviewBody">${A}</div><div itemprop="reviewBody">Too short to be a comment</div>`));
ok(micro.length === 1 && micro[0].text === A, 'microdata (itemprop="reviewBody") is read, and a line too short to be a comment is not');

const tBlocks = page(`
  <nav class="testimonial-nav"><div class="testimonial">${A}</div></nav>
  <section class="testimonials-wrapper">
    <div class="testimonial-item"><h4>Maria Gonzalez</h4><p>${A}</p></div>
    <div class="testimonial-item"><p>${B}</p><span>Alex P.</span></div>
    <div class="testimonial-item"><p>${C} &mdash; Sam R.</p></div>
  </section>
  <div class="get-quote"><p>Get a free quote today from our friendly team, we would love to help you with all of your legal matters.</p></div>
  <footer><div class="testimonial">${A}</div></footer>`);
const got = candidatesOnPage(tBlocks);
ok(got.length === 3 && got.map((x) => x.author).join('|') === 'Maria Gonzalez|Alex P.|Sam R.' && got.every((x) => !/Maria|Alex P|Sam R/.test(x.text)), 'testimonial blocks: the reviewer\'s name above, below or after a dash is taken out of the words and kept as the author');
ok(!got.some((x) => /free quote/.test(x.text)) && got.filter((x) => x.text === A).length === 1, 'a "get a free quote" box, text in navigation or a footer, and the same words twice are not comments, and text in scripts is ignored');
ok(readBlocks(tBlocks).every((b) => !/script string/.test(b.text)), 'the text inside a script is never read as a block');

const bq = (cls = '', cite = '') => page(`<blockquote ${cls}>${A}${cite}</blockquote>`);
ok(candidatesOnPage(bq()).length === 0 && candidatesOnPage(bq(), { onReviewsPage: true }).length === 1 && candidatesOnPage(bq('', '<cite>Maria Gonzalez</cite>')).length === 1 && candidatesOnPage(bq('class="testimonial"')).length === 1, 'a block quote counts on a testimonials page, with a cite, or with a testimonial class: a stray quotation on an ordinary page does not');
const nested = page(`<div class="testimonial-slider"><div class="testimonial"><p>${A}</p></div><div class="testimonial"><p>${B}</p></div></div>`);
ok(candidatesOnPage(nested).length === 2 && candidatesOnPage(nested).every((x) => x.text === A || x.text === B), 'when blocks are nested only the innermost, each comment on its own, is taken');

// what reads like a client and what reads like the firm
ok(genuine(A) && genuine(B) && genuine(C) && genuine('Nous avons eu une excellente expérience avec ce cabinet, merci pour leur aide. Je les recommande.'), 'a client\'s words pass (English and French)');
ok(!genuine('We carefully study your family and financial background and provide excellent professional guidance in all our wills and estate work.')
  && !genuine('Our lawyers provide professional and responsive service in real estate law across Ottawa, and we are dedicated to your success.')
  && !genuine('Read more testimonials from our happy clients who recommend us to everyone they know about legal issues in Ontario.')
  && !genuine('Lease agreements, commercial and residential. Our experienced team offers excellent professional service for your business needs.'), 'the firm describing itself, service copy addressed to "your", and headings are not client comments');
const noisy = page(`<div class="testimonial"><p>Voted best law firm in Ottawa and recognized as an award winner by our professional peers, a great honour for me and for us all.</p></div><div class="testimonial"><p>© 2026 All rights reserved. Read more reviews and leave us a review, we would be so happy to hear from you.</p></div><div class="testimonial"><p>${A.slice(0, 40)}</p></div>`);
ok(candidatesOnPage(noisy).length === 0, 'awards, boilerplate and fragments are dropped');
const [w, nm] = splitNameChunk(['Maria Gonzalez', A], A + ' Maria Gonzalez');
ok(nm === 'Maria Gonzalez' && w === A && splitNameChunk(['Great job.', A], 'x')[1] === '' && splitNameChunk([A], A)[1] === '' && splitNameChunk(['Maria 3', A], 'x')[1] === '' && splitAuthor('Great lawyer, very kind and thorough with everything. - Maria G.')[1] === 'Maria G.', 'a name is only a short, capitalised piece of text of its own');
ok(decodeHtml(new Uint8Array([60, 109, 101, 116, 97, 32, 99, 104, 97, 114, 115, 101, 116, 61, 34, 119, 105, 110, 100, 111, 119, 115, 45, 49, 50, 53, 50, 34, 62, 233])).endsWith('é') && decodeHtml(enc('<p>é</p>')) === '<p>é</p>', 'a page in windows-1252 is read in it, a UTF-8 page as UTF-8');
ok(candidatesOnPage(page(`<div class="testimonial"><p>${A} Caf�</p></div>`)).length === 0, 'a comment with a broken character is dropped');

// ---------------------------------------------------------------- finding the pages
const home = (links) => page(`<a href="${links[0]}">${links[1]}</a><a href="/blog/great-reviews-2024">Our blog</a><a href="https://other.example/testimonials">Elsewhere</a><a href="mailto:a@b.ca">Mail</a><a href="/a/b/c/d/testimonials">Deep</a>`);
ok(candidateLinks(home(['/client-testimonials', 'Testimonials']), 'https://test-law.example/').join() === 'https://test-law.example/client-testimonials', 'the testimonials page is found from a link, and a blog, another site, a mailto and a deep page are not');
ok(candidateLinks(page('<a href="/temoignages">Témoignages</a><a href="/our-team">Our team</a>'), 'https://www.test-law.example/').join() === 'https://www.test-law.example/temoignages', 'a French link is found too');

const SITE = 'https://test-law.example';
const serve = (map, log = []) => async (env, url) => { log.push(url); const u = String(url); const hit = Object.keys(map).find((k) => u === k || u === k + '/'); if (!hit) throw new Error('404'); return { url: hit, bytes: enc(map[hit]) }; };
const testimonials = page(`<h1>Testimonials</h1><div class="testimonial"><p>${A}</p><p class="by">Maria Gonzalez</p></div><div class="testimonial"><p>${B}</p><p class="by">Alex P.</p></div><div class="testimonial"><p>${C}</p><p class="by">Sam R.</p></div>`);
let log = [];
let r = await findComments({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /admin/', [`${SITE}/`]: home(['/testimonials', 'Client testimonials']), [`${SITE}/testimonials`]: testimonials }, log) });
ok(r.candidates.length === 3 && r.candidates.every((c) => c.url === `${SITE}/testimonials`) && r.pages.length === 2 && log.length === 3, 'the home page and the testimonials page it links to are read: 3 comments, from the page they are on, in 3 requests');
log = [];
r = await findComments({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /', [`${SITE}/`]: testimonials }, log) });
ok(r.candidates.length === 0 && /asks not to be read/.test(r.note) && log.length === 1, 'a website whose robots.txt disallows everything is not read at all');
log = [];
r = await findComments({}, SITE, { get: serve({ [`${SITE}/robots.txt`]: 'User-agent: *\nDisallow: /testimonials', [`${SITE}/`]: home(['/testimonials', 'Testimonials']), [`${SITE}/testimonials`]: testimonials }, log) });
ok(r.candidates.length === 0 && !log.includes(`${SITE}/testimonials`), 'a page robots.txt disallows is not read either');
log = [];
r = await findComments({}, SITE, { get: serve({ [`${SITE}/`]: page('<p>Welcome</p>'), [`${SITE}/testimonials`]: testimonials }, log) });
ok(r.candidates.length === 3 && log.includes(`${SITE}/testimonials`) && log.length <= 4, 'with no link, /testimonials is tried, with no robots.txt on the site, and never more than four requests');
r = await findComments({}, SITE, { get: serve({}) });
ok(r.candidates.length === 0 && /could not be read/.test(r.note), 'a website that does not answer is a note, not an error');
r = await findComments({}, '', {});
ok(r.candidates.length === 0 && /no website/.test(r.note) && (await findComments({}, 'http://127.0.0.1/x', {})).candidates.length === 0, 'no website, or a private address, is nothing');

// ---------------------------------------------------------------- the job
const { raw: sql, d1 } = makeDb();
const env = { DB: d1 };
const firm = (slug, extra = {}, status = 'live') => sql.prepare("INSERT INTO firms (slug, name, city, province, region, data, status) VALUES (?, ?, 'Ottawa', 'ON', 'eastern', ?, ?)").run(slug, slug, JSON.stringify({ name: slug, website: SITE, ...extra }), status);
const comments = (slug) => JSON.parse(sql.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data).comments;
const audits = () => sql.prepare("SELECT detail FROM audit_log WHERE action = 'site.comments' ORDER BY id").all().map((x) => JSON.parse(x.detail));
const get = serve({ [`${SITE}/robots.txt`]: '', [`${SITE}/`]: home(['/testimonials', 'Testimonials']), [`${SITE}/testimonials`]: testimonials });
firm('new-firm'); firm('has-some', { comments: [{ text: 'x', author: '', url: `${SITE}/` }] }); firm('switched-off', { commentsOff: true }); firm('no-site', { website: '' }); firm('pending-firm', {}, 'pending'); firm('empty-site', { website: 'https://empty.example' });
const f1 = await fillCommentsFromSite(env, null, 'new-firm', { get });
const stored = comments('new-firm');
ok(f1.found === 3 && stored.length === 3 && stored.every((c) => c.url === `${SITE}/testimonials` && c.text && /^[A-Z][a-z]+ [A-Z]\.$/.test(c.author)) && stored[0].author === 'Maria G.', 'an approved firm gets its three comments, shown as the firm published them, reviewers by first name and last initial');
ok(audits().length === 1 && audits()[0].found === 3 && audits()[0].read === 2, 'and the run is written to the activity log');
const again = await fillCommentsFromSite(env, null, 'new-firm', { get });
ok(again.skipped === 'it already has comments' && comments('new-firm').length === 3, 'a second run changes nothing');
ok((await fillCommentsFromSite(env, null, 'has-some', { get })).skipped === 'it already has comments' && comments('has-some').length === 1, 'a firm that already has comments keeps exactly those');
ok((await fillCommentsFromSite(env, null, 'switched-off', { get })).skipped && comments('switched-off') === undefined, 'a firm with comments switched off is never given any');
ok((await fillCommentsFromSite(env, null, 'no-site', { get })).skipped === 'no website on file' && (await fillCommentsFromSite(env, null, 'pending-firm', { get })).skipped === 'not a live listing' && (await fillCommentsFromSite(env, null, 'nope', { get })).skipped === 'not a live listing', 'no website, not live, or no such firm: nothing to do');
const none = await fillCommentsFromSite(env, null, 'empty-site', { get: serve({ 'https://empty.example/': page('<p>Welcome to our firm</p>') }) });
ok(none.found === 0 && /no comments found/.test(none.note) && comments('empty-site') === undefined, 'a website with no readable comments adds nothing and says so');
const boom = await fillCommentsFromSite(env, null, 'empty-site', { get: async () => { throw new Error('network down'); } });
ok(boom.found === 0 && typeof boom.note === 'string', 'a failure never throws (approving a listing must not depend on somebody else\'s website)');
firm('race-firm');
await Promise.all([fillCommentsFromSite(env, null, 'race-firm', { get }), fillCommentsFromSite(env, null, 'race-firm', { get })]);
ok(Array.isArray(comments('race-firm')) && comments('race-firm').length === 3, 'two runs at once still leave three comments, not six (the update only writes while there are none)');

// ---------------------------------------------------------------- the wiring
const admin = read('src/routes/admin.js'), ui = read('admin/ui.js'), docs = read('docs/ARCHITECTURE.md');
ok(/exec\(fillFromSite\(env, admin, m\.slug\)\.then\(\(\) => fillCommentsFromSite\(env, admin, m\.slug\)\)(?:\.then\(\(\) => fillFaqsFromSite\(env, admin, m\.slug\)\))?\)/.test(admin) && /comments: await fillCommentsFromSite\(env, admin, params\.slug\)/.test(admin), 'approving a listing looks for comments after the logo and cover, and the admin\'s "Look now" does both');
ok(/client comments it publishes itself/.test(ui) && /Added \$\{r\.comments\.found\} client comment/.test(ui), 'the button says it looks for comments and reports what it added');
ok(/Testimonials when a firm is approved/.test(docs) && /comments-finder\.js/.test(docs), 'the docs describe it');
ok(/test-comments-finder\.mjs/.test(read('package.json')), 'the test is part of npm run check');

console.error = quiet;
console.log(bad ? `\n${bad} check(s) failed` : '\nClient comment finder checks passed');
process.exit(bad ? 1 : 0);
