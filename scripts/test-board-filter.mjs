// The Lead Marketplace board shows EVERY inquiry to every signed-in firm, wherever it is; a tick narrows it to the firm's own area (5 December 2026):
//   node --no-warnings scripts/test-board-filter.mjs     A real in-memory database built from the migrations (scripts/lib/intake-harness.mjs).
import { readFileSync } from 'node:fs';
import * as mk from '../src/lib/marketplace.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};

const { raw: sql, d1 } = makeDb();
sql.exec("INSERT INTO marketplace_config (key, value) VALUES ('open', 'true')");
const env = { DB: d1 };
const firm = (slug, province, city, areas) => {
  sql.prepare("INSERT INTO firms (slug, name, city, province, region, featured, data, status) VALUES (?, ?, ?, ?, 'x', 1, ?, 'live')").run(slug, slug, city, province, JSON.stringify({ caseTypes: areas }));
  sql.prepare("INSERT INTO firm_verifications (firm_slug, status, law_society, registrant_name, checked_registration) VALUES (?, 'verified', ?, 'A Lawyer', 1)").run(slug, province);
};
firm('on-firm', 'ON', 'Toronto', ['injury']); firm('bc-firm', 'BC', 'Vancouver', ['family']);
await mk.joinMarketplace(env, 'on-firm'); await mk.joinMarketplace(env, 'bc-firm');
let n = 0;
const lead = async (practiceArea, province, city, extra = {}) => {
  n++;
  const l = await mk.createInquiry(env, { name: 'Pat Lee', email: `p${n}@example.com`, phone: '613 555 0142', practiceArea, province, city, urgency: 'week', description: 'I need help with a legal matter and I would like a lawyer to call me as soon as they can, please.' }, { source: 'general', ipHash: 'h' + n, ...extra });
  sql.exec(`UPDATE marketplace_leads SET approved_at = datetime('now', '-2 hours') WHERE id = ${l.id}`);
  return l.id;
};
const ids = { torInj: await lead('injury', 'ON', 'Toronto'), ottFam: await lead('family', 'ON', 'Ottawa'), vanInj: await lead('injury', 'BC', 'Vancouver'), monWills: await lead('wills', 'QC', 'Montreal'), winImm: await lead('immigration', 'MB', 'Winnipeg') };
const seen = async (slug, opts = {}) => (await mk.board(env, await mk.firmState(env, slug), opts)).map((l) => l.id).sort((a, b) => a - b);
const all = Object.values(ids).sort((a, b) => a - b);
const pick = (...k) => k.map((x) => ids[x]).sort((a, b) => a - b);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(eq(await seen('on-firm'), all), 'a firm sees every inquiry by default, in every province and every practice area, whatever its own city or the kind of law it does');
ok(eq(await seen('bc-firm'), all), 'a firm in British Columbia sees the Ontario ones too: where it is based makes no difference');
ok(eq(await seen('on-firm', { widen: true }), all), 'the old "widen" request still works and is the same as the default');
ok(eq(await seen('on-firm', { local: true }), pick('torInj', 'ottFam')), 'with the tick, an Ontario firm sees only the Ontario inquiries (its own province from Settings)');
ok(eq(await seen('bc-firm', { local: true }), pick('vanInj')), 'with the tick, a British Columbia firm sees only British Columbia');
await mk.savePrefs(env, 'on-firm', { cities: ['Toronto'] });
ok(eq(await seen('on-firm', { local: true }), pick('torInj')), 'if the firm named cities in Settings, the tick narrows it to those cities');
ok(eq(await seen('on-firm'), all), 'and without the tick the cities do not matter');
await mk.savePrefs(env, 'on-firm', { cities: [], provinces: ['BC', 'QC'] });
ok(eq(await seen('on-firm', { local: true }), pick('vanInj', 'monWills')), 'the provinces in Settings (not the firm\'s own) are what "my area" means');
ok(eq(await seen('on-firm', { area: 'injury' }), pick('torInj', 'vanInj')) && eq(await seen('on-firm', { area: 'injury', local: true }), pick('vanInj')), 'the practice area box still narrows it by hand, alone or with the tick');
ok(eq(await seen('on-firm', { local: true, province: 'MB' }), pick('winImm')) && eq(await seen('on-firm', { city: 'ottawa' }), pick('ottFam')), 'a province or a city typed by hand overrides the tick and is not case sensitive');
await mk.savePrefs(env, 'on-firm', { provinces: ['ON'] });

// what never shows, on any setting
const own = await lead('injury', 'ON', 'Toronto', { sourceFirm: 'on-firm' });
ok(!(await seen('on-firm')).includes(own) && (await seen('bc-firm')).includes(own), 'an inquiry that came through the firm\'s own page is never offered to that firm, and is offered to others');
sql.exec(`UPDATE marketplace_leads SET status = 'unlocked', firm_slug = 'bc-firm', unlocked_at = datetime('now') WHERE id = ${ids.torInj}`);
ok(!(await seen('on-firm')).includes(ids.torInj) && !(await seen('bc-firm')).includes(ids.torInj), 'an inquiry another firm has unlocked is gone for everyone');
sql.exec(`UPDATE marketplace_leads SET approved_at = datetime('now', '-9 days') WHERE id = ${ids.winImm}`);
ok(!(await seen('on-firm')).includes(ids.winImm), 'an expired inquiry is not shown');

// the screens and the docs
const acct = read('account/marketplace.js'), dash = read('account/dashboard.js'), routes = read('src/routes/marketplace.js');
ok(/local: q\.get\('local'\) === '1'/.test(routes) && !/widen: q\.get/.test(routes), 'the board route reads ?local=1');
ok(/LOCAL_KEY = `lawdb\.mk\.local\.\$\{slug\}`/.test(acct) && /Only show inquiries in my area/.test(acct) && !/Show every province and practice area/.test(acct) && /All practice areas/.test(acct) && /qs\.set\('local', '1'\)/.test(acct), 'the firm\'s page has the "only in my area" tick (remembered per firm) and no longer says "My practice areas"');
ok(/lawdb\.mk\.local\.\$\{m\.slug\}/.test(dash) && /Only leads in my area/.test(dash) && /\?local=1/.test(dash) && /dxm-local/.test(read('account/dash.css')), 'so does the dashboard card, with the same remembered choice');
ok(/Your area and alerts/.test(acct) && /You see every inquiry on the Inquiries tab/.test(acct), 'Settings now says what it is for: the emails and what "my area" means');
ok(/every signed-in firm sees every inquiry/i.test(read('docs/ARCHITECTURE.md')), 'the docs say who sees which inquiries');

console.error = quiet;
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nBoard filter checks passed');
