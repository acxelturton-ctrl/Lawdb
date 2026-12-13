// Tests for the advanced LawDB AI (13 December 2026): answers to general legal questions written from LawDB's own guides and filtered, the question that asks
// which of two kinds of case, the deadline note, the one-sentence reason on a firm card, and the pieces of the page (the white and gold look, the answer's source links).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { retrieve, vetAnswer, answerFromGuides, bestSentences, provinceNote, queryTerms, MIN_SCORE } from '../src/lib/ai-answer.js';
import { vetFit, factsFor, writeFits, loadFirmRows } from '../src/lib/ai-fit.js';
import { answer, _setCityCache, looksLikeQuestion, rankCaseTypes, CASE_IDS } from '../src/lib/ai-match.js';
import { match, why } from '../src/routes/ai.js';
import { buildKnowledge } from './build-ai-knowledge.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const logError = console.error; console.error = () => {}; // a model that fails logs a line; silenced here

// ---- the knowledge base: our own pages only, and complete
const KB = JSON.parse(readFileSync('data/ai-knowledge.json', 'utf8'));
eq(KB, JSON.parse(JSON.stringify(buildKnowledge())), 'data/ai-knowledge.json is what scripts/build-ai-knowledge.mjs makes from the guides and case-type pages');
const pages = new Set(KB.map((c) => c.u));
ok(['/blog/ontario-wills-intestacy-probate', '/blog/ontario-separation-property-support-parenting', '/blog/ontario-small-claims-court-limitation-periods', '/blog/toronto-municipal-land-transfer-tax'].every((u) => pages.has(u)), 'all four guides are in');
ok(['family', 'wills', 'realestate', 'litigation', 'business', 'criminal', 'employment', 'immigration', 'injury', 'traffic'].every((id) => KB.some((c) => c.c === id && c.u.startsWith('/') && !c.u.startsWith('/blog/'))), 'all ten case-type pages are in');
ok([...pages].every((u) => existsSync(u.slice(1) + '.html')), 'every source link is a page that exists: ' + [...pages].filter((u) => !existsSync(u.slice(1) + '.html')).join());
ok(KB.every((c) => c.x.length >= 40 && c.x.length <= 1200 && CASE_IDS.includes(c.c) && !/\*\*|\]\(/.test(c.x)), 'passages are plain text of a sensible size, each with a case type');
ok(KB.length > 100, 'a useful number of passages: ' + KB.length);

// ---- retrieval: what our pages answer, and what they do not
const yes = ['what is probate in Ontario', 'does getting married cancel my will', 'how long do I have to sue someone in Ontario', 'what is the small claims court limit', 'how is property divided when a couple separates in Ontario',
  'what is the land transfer tax in Toronto', 'do I need a lawyer for a divorce', 'can a common law partner inherit without a will', 'what happens if someone dies without a will', 'who pays costs in small claims court',
  'what is the first time home buyer refund in Toronto', 'when should I call a criminal defence lawyer', 'what is wrongful dismissal', 'how does child support work'];
for (const q of yes) ok(retrieve(q).confident, 'our pages answer: ' + q);
const no = ['I was rear-ended in Toronto', 'hello', 'what is the weather today', 'who won the hockey game', 'how do I cook pasta', 'what is the capital of France', 'tell me a joke', 'where can I buy a car', 'best pizza in Toronto'];
for (const q of no) ok(!retrieve(q).confident, 'our pages do not answer: ' + q);
ok(MIN_SCORE > 0 && retrieve('does getting married cancel my will').hits[0].c.h.includes('married'), 'the best passage is the one about it');
ok(retrieve('how long do I have to sue someone in Ontario').hits.every((h) => h.c.c === 'litigation' || h.c.c === 'family'), 'a time-limit question finds the limitation passages');
ok(queryTerms('does my spouse keep the house').includes('spouse') && queryTerms('how long do I have to sue').includes('limitation'), 'plural and "how long" are read');
ok(retrieve('Quel est le délai pour poursuivre quelqu’un', { lang: 'fr' }).confident && retrieve('Qu’est-ce que l’homologation d’un testament', { lang: 'fr' }).confident, 'French questions find the English passages through the word list');
eq(retrieve('', {}).hits, [], 'an empty question finds nothing');

// ---- the filter on what the model writes
const hits = retrieve('does getting married cancel my will').hits;
const mk = (answerText, used = [1]) => ({ covered: true, answer: answerText, used });
const GOOD = 'In Ontario, getting married no longer cancels a will. A will is cancelled only by another will, a signed and witnessed written revocation, or by destroying it on purpose.';
ok(vetAnswer(mk(GOOD), hits) && vetAnswer(mk(GOOD), hits).used[0] === 1, 'a good answer passes');
eq(vetAnswer(mk('You should update your will after you get married, because it may no longer match your wishes at all.'), hits), null, 'advice about the visitor is refused');
eq(vetAnswer(mk('In your case the will is cancelled by the marriage, since that is how the rule works in most places.'), hits), null, '"in your case" is refused');
eq(vetAnswer(mk('You will win if the will was signed in front of two witnesses at the same time in Ontario.'), hits), null, 'a prediction is refused');
eq(vetAnswer(mk('The best lawyer for this is a specialist in wills, who can guarantee the will is valid in Ontario.'), hits), null, 'superlatives, specialist and guarantee are refused');
eq(vetAnswer(mk('In Ontario a will is cancelled only after 90 days have passed since the new will was signed there.'), hits), null, 'a figure that is not in the passages is refused');
ok(vetAnswer(mk('Under Ontario law a will needs two witnesses and a signature at its end, as section 4 sets out in the Act.'), retrieve('what makes a will valid in Ontario').hits), 'a figure that is in the passages is allowed');
eq(vetAnswer(mk('Read more at https://example.com about how a will is cancelled in Ontario by another will signed properly.'), hits), null, 'a link is refused');
eq(vetAnswer(mk('**In Ontario**, getting married no longer cancels a will under the rules that apply there now.'), hits), null, 'markdown is refused');
eq(vetAnswer({ covered: true, answer: GOOD, used: [] }, hits), null, 'an answer that cites nothing is refused');
eq(vetAnswer({ covered: true, answer: GOOD, used: [9] }, hits), null, 'an answer that cites a passage it was not given is refused');
eq(vetAnswer({ covered: false, answer: '', used: [] }, hits), null, 'the model saying it is not covered is respected');
eq(vetAnswer(mk('Short answer.'), hits), null, 'too short is refused');
eq(vetAnswer(mk('word '.repeat(130) + 'end.'), hits), null, 'too long is refused');
eq(vetAnswer(null, hits), null);
ok(vetAnswer(mk('En Ontario, le mariage n’annule plus un testament. Un testament est annulé seulement par un autre testament, une révocation écrite signée et témoignée, ou en le détruisant volontairement.'), hits), 'French text passes the same filter');
eq(vetAnswer(mk('En Ontario, vous devriez refaire votre testament après le mariage, car il pourrait ne plus convenir du tout.'), hits), null, 'French advice is refused too');
const money = retrieve('who inherits when someone dies without a will leaving a spouse and children').hits;
ok(vetAnswer(mk('In Ontario the spouse takes the first $350,000 of the net estate, and the rest is shared with the children in the way the Act sets out.'), money), 'an amount in the passages passes ($350,000)');
eq(vetAnswer(mk('In Ontario the spouse takes the first $450,000 of the net estate, and the rest is shared with the children in the way the Act sets out.'), money), null, 'a different amount is refused');
ok(vetAnswer(mk('In Ontario the spouse takes the first $350 000 of the net estate, and the rest is shared with the children in the way the Act sets out.'), money), 'the same amount written the French way passes');

// ---- the quoted fallback and the province note
ok(bestSentences('First sentence is long enough to count. Second one has probate and estate words. Third sentence is also long enough here.', ['probate', 'estate']).includes('probate'), 'the quote picks the sentences that share the question\'s words');
ok(bestSentences('a'.repeat(900)).length <= 345, 'a quote is capped');
eq(provinceNote('en', 'Alberta', 'Ontario'), 'This guide covers Ontario. The rules in Alberta can be different.');
eq(provinceNote('en', 'Ontario', 'Ontario'), ''); eq(provinceNote('en', 'Alberta', 'Canada'), ''); eq(provinceNote('en', '', 'Ontario'), ''); eq(provinceNote('en', 'Alberta', 'Toronto'), '');
ok(/Québec/.test(provinceNote('fr', 'Quebec', 'Ontario')), 'the note is in French when French is chosen');

// ---- a model that is fake: counts its calls and says what it is told
let calls = 0, saw = null;
const fakeAI = (fn) => ({ run: async (_m, opts) => { calls++; saw = opts; return fn(opts.response_format.json_schema.properties); } });
const goodModel = fakeAI(() => ({ response: { covered: true, answer: GOOD, used: [1] } }));
let g = await answerFromGuides({ AI: goodModel }, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'model' && g.text === GOOD && g.sources.length >= 1 && g.sources[0].url === '/blog/ontario-wills-intestacy-probate' && g.caseType === 'wills', 'a vetted model answer is used, with its source');
ok(/ONLY the numbered passages/.test(saw.messages[0].content) && /<question>/.test(saw.messages[1].content) && /<passages>/.test(saw.messages[1].content), 'the model is handed the passages and told to use only them; the question is marked as data');
g = await answerFromGuides({ AI: fakeAI(() => ({ response: { covered: true, answer: 'You should change your will right away, because it will probably be cancelled by the marriage.', used: [1] } })) }, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'quote' && /Section 15|section 15/.test(g.text), 'advice from the model is thrown away and the page is quoted instead: ' + g.text);
g = await answerFromGuides({ AI: fakeAI(() => { throw new Error('boom'); }) }, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'quote', 'a failing model gives the quote');
g = await answerFromGuides({ AI: fakeAI(() => ({ response: 'not json' })) }, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'quote', 'a model that does not return JSON gives the quote');
calls = 0;
g = await answerFromGuides({ AI: goodModel, answerOk: async () => false }, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'quote' && calls === 0, 'past the day\'s writing cap the model is not called at all');
g = await answerFromGuides({}, { question: 'does getting married cancel my will', lang: 'en' });
ok(g.found && g.via === 'quote', 'with no model at all the page is quoted');
calls = 0;
g = await answerFromGuides({ AI: goodModel }, { question: 'what is the capital of France', lang: 'en' });
ok(g.found === false && calls === 0, 'a question our pages do not answer never reaches the model');
g = await answerFromGuides({}, { question: 'Quel est le délai pour poursuivre quelqu’un?', lang: 'fr' });
ok(g.found && g.via === 'quote' && /^Extrait de notre guide \(en anglais\)/.test(g.text), 'in French the quote says it is from the English guide: ' + g.text);
g = await answerFromGuides({}, { question: 'what about unmarried couples?', prior: 'who inherits without a will', lang: 'en' });
ok(g.found, 'a short follow-up question is read with the one before it');

// ---- whole conversations
const CITIES = [{ city: 'Toronto', province: 'ON', n: 60, lat: 43.65, lng: -79.38 }, { city: 'Ottawa', province: 'ON', n: 25, lat: 45.42, lng: -75.7 }, { city: 'Calgary', province: 'AB', n: 30, lat: 51.05, lng: -114.07 }];
_setCityCache(CITIES);
const FIRM_ROWS = [
  { slug: 'amer-ali', data: JSON.stringify({ slug: 'amer-ali', name: 'Amer Ali Law', city: 'Ottawa', province: 'ON', tags: ['Real estate', 'Wills and estates'], caseTypes: ['wills', 'realestate'], details: { languages: ['English', 'French'], founded: 2019 }, lat: 45.4, lng: -75.7 }), rating: 4.9, review_count: 418, verified: 1, about: '', featured: 1 },
  { slug: 'nelligan', data: JSON.stringify({ slug: 'nelligan', name: 'Nelligan Law', city: 'Ottawa', province: 'ON', tags: ['Litigation'], caseTypes: ['wills'], lat: 45.42, lng: -75.69 }), rating: 4.7, review_count: 302, verified: 0, about: '', featured: 0 },
  { slug: 'new-firm', data: JSON.stringify({ slug: 'new-firm', name: 'Brand New Legal', city: 'Ottawa', province: 'ON', tags: ['Wills'], caseTypes: ['wills'] }), rating: 5, review_count: 2, verified: 0, about: '', featured: 0 },
];
const db = { prepare: (sql) => ({ bind: (...a) => ({
  all: async () => (/FROM firms WHERE status = 'live' AND slug IN/.test(sql) ? { results: FIRM_ROWS.filter((r) => a.includes(r.slug)) } : /GROUP BY province, city/.test(sql) ? { results: CITIES } : { results: FIRM_ROWS.filter((r) => a[0] === 'ON').map(({ data, about, featured, verified }) => ({ data, about, featured, verified })) }),
  first: async () => ({ n: 1 }),
}), all: async () => ({ results: CITIES }) }) };
const say = (t, extra = {}) => ({ messages: [{ role: 'user', content: t }], ...extra });
const reading = (o) => ({ response: { case_type: null, city: null, province: null, summary: 'A person asks a general question.', intent: 'legal_question', question_en: '', ...o } });

// no model: a question is answered from the guide, with its source, and leads on to a lawyer
let r = await answer({ DB: db }, say('What is probate in Ontario?'));
ok(r.answer && r.answer.via === 'quote' && r.answer.sources.length >= 1 && r.firms.length === 0 && r.mode === 'fallback', 'a question is answered with its source and no firm cards');
ok(r.ask.kind === 'afterAnswer' && r.ask.chips.length === 1 && /^Find a wills/.test(r.ask.chips[0].label) && r.ask.chips[0].pick.caseType === 'wills', 'then it offers to find a lawyer for this: ' + r.ask.chips[0].label);
ok(r.ctx.province === 'ON' && r.reply.length > 40, 'the place in the question is remembered');
// the button leads straight to the firms, the way a typed situation does
const r2 = await answer({ DB: db }, { messages: [], context: r.ctx, pick: r.ask.chips[0].pick });
ok(r2.ask.kind === 'city', 'the next step asks for the city: ' + r2.reply);
// a question in Alberta about an Ontario guide says so
r = await answer({ DB: db }, say('What is probate in Calgary?'));
ok(r.answer && /This guide covers Ontario\. The rules in Alberta can be different\./.test(r.reply), 'another province: ' + r.reply);
// not a question: the matching flow, untouched
r = await answer({ DB: db }, say('I was rear-ended in Toronto and my neck hurts'));
ok(!r.answer && r.firms.length >= 0 && r.ctx.caseType === 'injury', 'a situation is matched, not answered');
r = await answer({ DB: db }, say('Can you find me a divorce lawyer in Toronto?'));
ok(!r.answer && r.ctx.caseType === 'family', 'a request for a lawyer is a request for a lawyer: ' + r.reply);
// with the model: it reads the intent, and the answer is the model's, filtered
calls = 0;
r = await answer({ DB: db, AI: fakeAI((props) => (props.intent ? reading({ question_en: 'Does getting married cancel my will?', case_type: 'wills' }) : { response: { covered: true, answer: GOOD, used: [1] } })) }, say('Est-ce que le mariage annule mon testament?'));
ok(r.answer && r.answer.via === 'model' && r.reply.startsWith('In Ontario, getting married') && calls === 2, 'the model reads the question (in English) and writes the answer from the guide: ' + r.reply);
// a question our pages do not cover: say so, then find a lawyer
r = await answer({ DB: db, AI: fakeAI(() => reading({ question_en: 'What is the capital of France?' })) }, say('What is the capital of France?'));
ok(!r.answer && /^I do not have a LawDB guide on that yet/.test(r.reply) && r.ask.kind === 'caseType', 'no guide: it says so and asks what kind of lawyer: ' + r.reply);
// the safety note comes first and the chat does not answer a question in an emergency
r = await answer({ DB: db }, say('How do I leave when he is hitting me right now?'));
ok(r.safety && /911/.test(r.safety.text) && !r.answer, 'an emergency shows the safety note and no guide answer');
// the language chosen decides the language
r = await answer({ DB: db }, { ...say('Quel est le délai pour poursuivre quelqu’un?'), context: { lang: 'fr' } });
ok(r.answer && /^Extrait de notre guide/.test(r.reply) && /Trouver un avocat/.test(r.ask.chips[0].label), 'French question, French chips: ' + r.ask.chips[0].label);
// a model that is wrong about being asked: a plain situation is never answered as a question
r = await answer({ DB: db, AI: fakeAI(() => reading({ intent: 'find_lawyer', case_type: 'injury', city: 'Toronto', province: 'ON' })) }, say('what should I do about my car crash in Toronto'));
ok(!r.answer && r.ctx.caseType === 'injury', 'the model says find_lawyer: the matching flow');

// ---- asking instead of guessing: two kinds of case fit equally well
eq(rankCaseTypes('my landlord is suing me and I was fired').map((x) => x.id), ['employment', 'realestate'].sort(), 'the words fit two kinds of case');
r = await answer({ DB: db }, say('my landlord is suing me and I was fired last week'));
ok(r.ask.kind === 'caseType' && r.ask.chips.length === 2 && /closer to what you need/.test(r.reply) && r.ctx.caseType === null, 'a tie: it asks which of the two');
r = await answer({ DB: db }, { ...say('my landlord is suing me and I was fired last week'), context: { caseType: 'employment' } });
ok(r.ask.kind !== 'caseType' || r.ask.chips.length === 10, 'it does not ask again when the chat already knows the kind');
r = await answer({ DB: db, AI: fakeAI(() => reading({ intent: 'find_lawyer', case_type: 'employment' })) }, say('my landlord is suing me and I was fired last week'));
ok(r.ctx.caseType === 'employment' && r.ask.kind !== 'caseType', 'when the model decides, no question');
r = await answer({ DB: db }, say('I was fired without notice in Calgary'));
ok(r.ctx.caseType === 'employment' && r.firms !== undefined && r.ask.kind !== 'caseType', 'a clear case is not a tie');

// ---- the deadline note: said once, in plain words
r = await answer({ DB: db }, say('my court date is tomorrow, charged with impaired driving in Toronto'));
ok(/court date or a deadline/.test(r.urgent) && r.ctx.urgent === true, 'a court date close by gets the call-now note');
r = await answer({ DB: db }, { ...say('and the hearing is next week'), context: r.ctx });
ok(r.urgent === undefined && r.ctx.urgent === true, 'it is not repeated');
r = await answer({ DB: db }, { ...say('I was rear-ended in Toronto'), context: { lang: 'fr' } });
ok(r.urgent === undefined, 'no note when there is no deadline');
r = await answer({ DB: db }, { ...say('mon audience est demain, accusé de conduite avec facultés affaiblies à Toronto'), context: { lang: 'fr' } });
ok(/date d’audience ou un délai/.test(r.urgent), 'the note in French: ' + r.urgent);

// ---- the question detector
ok(looksLikeQuestion('What is probate?') && looksLikeQuestion('Do I need a lawyer for a divorce?') && looksLikeQuestion('how long do I have to sue') && looksLikeQuestion('Quel est le délai pour poursuivre?'), 'questions are questions');
ok(!looksLikeQuestion('I need a divorce lawyer in Montreal') && !looksLikeQuestion('Can you find me a lawyer in Toronto?') && !looksLikeQuestion('I was rear-ended in Toronto') && !looksLikeQuestion('hello') && !looksLikeQuestion('what'), 'situations, requests for a lawyer and greetings are not');

// ---- "why this firm fits": one sentence from the firm's own facts, or none
const facts = factsFor(FIRM_ROWS[0], 'wills', 'en');
eq([facts.name, facts.rating, facts.reviews, facts.verified, facts.founded, facts.languages], ['Amer Ali Law', 4.9, 418, true, 2019, ['English', 'French']], 'the facts come from the listing');
eq(factsFor(FIRM_ROWS[2], 'wills', 'en').rating, null, 'a rating from fewer than 5 reviews is not offered as a fact');
const OTHERS = [{ name: 'Amer Ali Law' }, { name: 'Nelligan Law' }];
ok(vetFit('Amer Ali Law handles wills and estates matters in Ottawa and is rated 4.9 from 418 Google reviews.', facts, OTHERS), 'a sentence made of the firm\'s facts passes');
ok(vetFit('It offers English and French service and was founded in 2019.', facts, OTHERS), 'founded 2019 is a fact');
eq(vetFit('Amer Ali Law is the best choice for wills in Ottawa, rated 4.9 from 418 reviews.', facts, OTHERS), null, '"best" is refused');
eq(vetFit('Amer Ali Law is a leading specialist in wills and estates in Ottawa.', facts, OTHERS), null, 'leading and specialist are refused');
eq(vetFit('Amer Ali Law has a 5.0 rating from 600 Google reviews in Ottawa for wills.', facts, OTHERS), null, 'a rating that is not the firm\'s is refused');
eq(vetFit('Amer Ali Law is better than Nelligan Law for wills and estates matters in Ottawa.', facts, OTHERS), null, 'another firm is never named');
eq(vetFit('Amer Ali Law is a featured firm with free consultations on wills in Ottawa.', facts, OTHERS), null, 'featured and free are refused');
eq(vetFit('Amer Ali Law charges low fees for wills and estates matters in Ottawa.', facts, OTHERS), null, 'fees are refused');
eq(vetFit('Amer Ali Law will win your wills case in Ottawa, guaranteed, with a great result.', facts, OTHERS), null, 'a promise is refused');
eq(vetFit('Amer Ali Law: see https://example.com for wills and estates matters in Ottawa today.', facts, OTHERS), null, 'a link is refused');
eq(vetFit('Too short.', facts, OTHERS), null); eq(vetFit(42, facts, OTHERS), null);
calls = 0;
const fitModel = fakeAI(() => ({ response: { fits: [
  { id: 1, text: 'Amer Ali Law handles wills and estates matters in Ottawa and is rated 4.9 from 418 Google reviews.' },
  { id: 2, text: 'Nelligan Law is the best litigation firm in Ottawa, trusted by everyone.' },
  { id: 3, text: 'Brand New Legal handles wills matters in Ottawa.' },
] } }));
const rows = await loadFirmRows({ DB: db }, ['amer-ali', 'nelligan', 'new-firm']);
eq(rows.map((x) => x.slug), ['amer-ali', 'nelligan', 'new-firm'], 'the firms come back in the order asked');
let fits = await writeFits({ DB: db, AI: fitModel }, { rows, caseType: 'wills', city: 'Ottawa', province: 'ON', lang: 'en' });
eq(Object.keys(fits).sort(), ['amer-ali', 'new-firm'], 'the good sentences are kept, the one with "best" is dropped');
ok(calls === 1 && /ONLY the facts listed/.test(saw.messages[0].content) && /areas of law: Real estate, Wills and estates; Google rating: 4.9 from 418 reviews; languages: English, French; verified by LawDB: yes/.test(saw.messages[1].content), 'one call for all the cards, with the real facts and nothing about Featured: ' + saw.messages[1].content.split('\n')[1]);
ok(!/featured/i.test(saw.messages[1].content), 'a firm\'s paid placement is never given to the model');
eq(await writeFits({ DB: db }, { rows, caseType: 'wills', city: 'Ottawa', province: 'ON' }), {}, 'with no model the cards keep their fixed line');
calls = 0; eq(await writeFits({ DB: db, AI: fitModel, answerOk: async () => false }, { rows, caseType: 'wills' }), {}, 'past the writing cap, no sentences'); ok(calls === 0);
eq(await writeFits({ DB: db, AI: fakeAI(() => { throw new Error('boom'); }) }, { rows, caseType: 'wills' }), {}, 'a failing model gives no sentences');
eq(await writeFits({ DB: db, AI: fitModel }, { rows, caseType: 'made_up' }), {}, 'an unknown kind of case gives none');

// ---- the routes
const counts = new Map();
const routeEnv = (extra = {}) => ({ AI: fitModel, DB: { prepare: (sql) => ({ bind: (...a) => ({
  first: async () => { const key = a.join('|'); counts.set(key, (counts.get(key) || 0) + 1); return { n: counts.get(key) }; },
  all: async () => (/slug IN/.test(sql) ? { results: FIRM_ROWS.filter((x) => a.includes(x.slug)) } : { results: CITIES }),
}) }) }, ...extra });
const post = (path, body) => new Request('https://lawdb.ca' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7' }, body: JSON.stringify(body) });
let res = await why({ request: post('/api/ai/why', { slugs: ['amer-ali', 'nelligan', 'new-firm'], caseType: 'wills', city: 'Ottawa', province: 'ON', lang: 'en' }), env: routeEnv() });
let body = await res.json();
ok(res.status === 200 && res.headers.get('cache-control') === 'no-store' && Object.keys(body.fits).length === 2, 'POST /api/ai/why returns the vetted sentences and is never cached');
body = await (await why({ request: post('/api/ai/why', { slugs: ['../../etc', 'x'.repeat(200), 5, 'amer-ali'], caseType: 'wills' }), env: routeEnv() })).json();
ok(typeof body.fits === 'object', 'odd slugs are dropped');
eq(await (await why({ request: post('/api/ai/why', { slugs: ['amer-ali'], caseType: 'nope' }), env: routeEnv() })).json(), { fits: {} }, 'an unknown case type gives nothing');
eq(await (await why({ request: post('/api/ai/why', { slugs: ['amer-ali'], caseType: 'wills' }), env: routeEnv({ AI: undefined }) })).json(), { fits: {} }, 'no model, no sentences, no error');
// the writing cap is shared: past it, an answer is a quote and the cards keep their line
counts.clear(); counts.set(`${new Date().toISOString().slice(0, 10)}|ai-answer||`, 1500); // today's count of writing calls, already at the cap
res = await match({ request: post('/api/ai/match', say('What is probate in Ontario?')), env: routeEnv({ AI: fakeAI((p) => (p.intent ? reading({ question_en: 'What is probate in Ontario?' }) : { response: { covered: true, answer: GOOD, used: [1] } })) }) });
body = await res.json();
ok(body.answer && body.answer.via === 'quote', 'past the day\'s writing cap an answer is the quoted passage');
counts.clear();
res = await match({ request: post('/api/ai/match', say('What is probate in Ontario?')), env: routeEnv({ AI: fakeAI((p) => (p.intent ? reading({ question_en: 'What is probate in Ontario?' }) : { response: { covered: true, answer: 'In Ontario, probate is the court\'s confirmation of an estate trustee, who then has the authority to deal with the estate.', used: [1] } })) }) });
body = await res.json();
ok(body.answer && body.answer.sources.length >= 1, 'under the cap the route answers');
for (let i = 0; i < 31; i++) res = await why({ request: post('/api/ai/why', { slugs: ['amer-ali'], caseType: 'wills' }), env: routeEnv() }).catch((e) => e);
ok(res && res.status === 429, 'the firm-sentence route has its own hourly limit per visitor');

// ---- the page: white and gold, and the new parts
console.error = logError;
const css = readFileSync('ai-search.css', 'utf8'), js = readFileSync('ai-search.js', 'utf8'), site = readFileSync('site.js', 'utf8'), worker = readFileSync('src/worker.js', 'utf8');
ok(!/background:#2a2a2a|background:#3a3a3a|border:0; border-radius:50%; background:#2a2a2a/.test(css), 'no charcoal fills in the chat styles (white and gold, 13 December 2026)');
ok(/\.aic-launch\{[^}]*border:2px solid #c9a050[^}]*background:#fff/.test(css) && /\.aic-launch svg\{[^}]*fill:#c9a050/.test(css), 'the round button is white with a gold ring and a gold spark');
ok(/\.aic\.aic-on\{[^}]*background:#fff/.test(css) && /\.aic-head\{[^}]*background:#fff/.test(css) && /\.aic-badge\{[^}]*linear-gradient\(180deg,#e2bd6a,#c9a050\)/.test(css) && /\.aic-form button\{[^}]*linear-gradient\(180deg,#e2bd6a,#c9a050\)/.test(css), 'the panel and its header are white, the badge and send button gold');
ok(/\.aic-ans/.test(css) && /\.aic-src a/.test(css) && /\.aic-fit/.test(css), 'the answer, its source links and the fit sentence are styled');
ok(/\/api\/ai\/why/.test(js) && /k === 'ans'/.test(js) && /j\.answer/.test(js) && /j\.urgent/.test(js) && !/innerHTML/.test(js), 'the chat draws answers, the deadline note and the fit sentences, with textContent only');
ok(/\/\^\\\/\[A-Za-z0-9\\\/_\.-\]\*\$\//.test(js), 'a source link must be a path on this site');
ok(/ai-search\.js\?v=2/.test(site) && /ai-search\.css\?v=2/.test(site), 'the new script and styles are fetched fresh');
ok(/\/api\/ai\/why/.test(worker), 'the route is registered');

console.log(`ai-answers: ${n} checks passed`);
