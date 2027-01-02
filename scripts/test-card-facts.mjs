// A client's words and the languages on a firm's card in the results (src/lib/card-facts.js, lawdb-map.js), and the "What's going on?" row on the home page:
//   node --no-warnings scripts/test-card-facts.mjs
import { existsSync, readFileSync } from 'node:fs';
import { QUOTE_MAX, cardFacts, knowOf, quoteOf } from '../src/lib/card-facts.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const long = 'They explained every step to us and called back the same day. Then they went on to help with the rest of the file, which took many more months than any of us had expected at the start of it.';

const site = 'https://a.example', firmWith = (...texts) => ({ featured: true, province: 'ON', website: site, comments: texts.map((text) => ({ text, author: 'Sam Woods', url: site + '/x' })) });
const firm = firmWith(long);
ok(quoteOf(firm).t === 'They explained every step to us and called back the same day.' && quoteOf(firm).a === 'Sam W.', 'whole sentences only, with the first name and an initial');
ok(quoteOf(firmWith('I turned my pain and suffering into something great. Joel and the team kept me up to date with my case as often as they could.')).t === 'Joel and the team kept me up to date with my case as often as they could.', 'the calm sentence about the service is taken, not the emotional one');
ok(quoteOf(firmWith('They got us an amazing result and a big settlement. We won everything that we had asked them for.')) === null, 'a comment that only speaks of results gives none');
ok(quoteOf(firmWith('…he was always easy to reach and we felt that we were in good hands from beginning to end of it', 'He thoroughly explained each and every one of the papers that we had to sign...')) === null, 'nor does half a sentence');
ok(quoteOf(firmWith('What stood out the most was how he answered. Whenever I had a question or concern, he replied promptly, no matter the day.')).t.length <= QUOTE_MAX, 'and it is never long');
ok(quoteOf({ ...firm, province: 'QC' }) === null, 'a Quebec firm shows none: praise from clients may not be used in a lawyer’s advertising there');
ok(quoteOf({ ...firm, featured: false }) === null, 'only a Featured firm shows one');
ok(quoteOf({ ...firm, commentsOff: true }) === null, 'a firm that switched its comments off shows none');
ok(quoteOf({ ...firm, comments: [{ text: 'They are the best lawyers in Toronto and I guarantee that they will win your case for you.', url: 'https://a.example/' }] }) === null, 'words lawyers may not advertise with are never shown');
ok(quoteOf({ ...firm, comments: [{ text: long, url: 'https://elsewhere.example/' }] }) === null, 'nor a comment that is not from the firm’s own website');
ok(knowOf({ province: 'ON', languages: ['English', 'Punjabi'] }).join() === 'Speaks Punjabi' && knowOf({ province: 'QC', languages: ['English', 'French'] }).length === 0 && knowOf({ province: 'ON', languages: ['French', 'Hindi', 'Urdu', 'Tamil'] })[0] === 'Speaks French, Hindi and 2 more', 'languages: not English, not French in Quebec, and never a long list');

const year = new Date().getFullYear(), solo = (callYear) => knowOf({ province: 'ON', featured: true, lawyersSolo: true, lawyers: [{ name: 'Ann Lee', callYear, confirmed: true, featured: true, solo: true, education: ['LL.M., McGill University, Canada'], verified: { at: '2026-12-20', society: 'ON' } }] });
ok(solo(year - 12).join() === '12 years in practice,McGill University', 'a firm of one lawyer: years in practice and the school, without the country');
ok(solo(year - 2).join() === 'McGill University', 'a short time in practice is left off the card');

const { raw, d1 } = makeDb();
const put = (slug, featured, data) => raw.prepare("INSERT INTO firms (slug, handle, name, city, province, region, featured, data, status) VALUES (?, ?, ?, 'Toronto', 'ON', 'gta', ?, ?, 'live')").run(slug, slug, slug, featured, JSON.stringify(data));
put('paid', 1, firm); put('basic', 0, firm); put('talks', 0, { languages: ['Tamil'] }); put('odd', 1, { comments: 'x', lawyers: 7 });
const f = await cardFacts({ DB: d1 });
ok(Object.keys(f.say).join() === 'paid' && Object.keys(f.know).join() === 'talks', 'the list for the Find page has each firm’s own words only, and odd data breaks nothing');
ok(/cardFacts\(env\)/.test(read('src/routes/calls.js')) && /esc\(say\.t\)/.test(read('lawdb-map.js')) && /on the firm\\u2019s website/.test(read('lawdb-map.js')), 'the card shows it as text, and says where it is from');

const home = read('index.html'), row = home.slice(home.indexOf('id="wgRow"'), home.indexOf('</ul>', home.indexOf('id="wgRow"')));
const cases = [...row.matchAll(/href="\/find-lawyers\?case=([a-z]+)" data-say="([^"]+)"/g)];
ok(cases.length === 4 && cases.every((c) => read('suggest.js').includes(`{id:'${c[1]}'`)), 'a problem without a case page of its own is a kind of case we list (the rest: scripts/test-home-problems.mjs)');
ok(home.indexOf('id="heroForm"') < home.indexOf('id="wgRow"') && home.indexOf('id="wgRow"') < home.indexOf('class="h5-stats"') && /id="heroSuggest" class="ls-sug"/.test(home), 'it sits under the search bar, which is unchanged');
ok(existsSync(new URL('../find-lawyers.html', import.meta.url)), 'and works as plain links without scripts');

console.log(bad ? `\n${bad} check(s) failed` : '\nCard facts checks passed');
process.exit(bad ? 1 : 0);
