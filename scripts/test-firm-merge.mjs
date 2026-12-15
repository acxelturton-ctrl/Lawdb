// Merging a duplicate listing into the one to keep (src/lib/firm-merge.js): what stops a merge, that every table holding a firm's slug is accounted for, and the wiring.
//   node scripts/test-firm-merge.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { mergeFirms, mergeSameName, sameNameListings, withOffice, officeFrom, MERGE_MOVED, MERGE_DROPPED, MAX_OFFICES } from '../src/lib/firm-merge.js';
import { SLUG_TABLES, listingText, resolveListing } from '../src/lib/firm-slug.js';

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// every table with a firm_slug column is either moved to the kept listing or deliberately dropped with the duplicate
const found = new Set();
for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql'))) {
  const sql = read(`migrations/${f}`);
  // in the order the file says it: a table that is rebuilt (a new copy created, the old one dropped, the copy renamed) counts once, under its final name
  for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\(([\s\S]*?)\n\)[^;\n]*;|ALTER TABLE (\w+) ADD COLUMN firm_slug\b|DROP TABLE (?:IF EXISTS )?(\w+)|ALTER TABLE (\w+) RENAME TO (\w+)/g)) {
    if (m[1]) { if (/\bfirm_slug\b/.test(m[2])) found.add(m[1]); }
    else if (m[3]) found.add(m[3]);
    else if (m[4]) found.delete(m[4]);
    else if (m[5]) { if (found.delete(m[5])) found.add(m[6]); }
  }
}
const handled = new Set([...MERGE_MOVED, ...MERGE_DROPPED]);
const missing = [...found].filter((t) => !handled.has(t)), extra = [...handled].filter((t) => !found.has(t));
ok(missing.length === 0, `every table that stores a firm's slug is moved or dropped on purpose${missing.length ? ' (not handled: ' + missing.join(', ') + ')' : ` (${found.size} tables)`}`);
ok(extra.length === 0 && handled.size === MERGE_MOVED.length + MERGE_DROPPED.length, `the lists name no table that does not exist, and none twice${extra.length ? ' (unknown: ' + extra.join(', ') + ')' : ''}`);
ok([...handled].sort().join() === [...SLUG_TABLES].sort().join(), 'the merge and the page-address change know the same tables');

// each moved table is actually moved by the code, and each dropped one is left to the delete
const src = read('src/lib/firm-merge.js');
const batchText = src.slice(src.indexOf('db.batch('));
ok(MERGE_MOVED.every((t) => new RegExp(`(?:UPDATE(?: OR IGNORE)? ${t} SET firm_slug|INSERT INTO ${t} )`).test(batchText)), 'every table listed as moved has a statement that moves it');
ok(MERGE_DROPPED.every((t) => !batchText.includes(t)) && /DELETE FROM firms WHERE slug = \?/.test(batchText), 'the dropped tables are cleared by deleting the duplicate (their foreign keys cascade)');

// a recording stand-in for the database
function fakeEnv({ firms = {}, subs = 0, lawyerSubs = 0, pics = [], lawyerPics = [], owners = [], same = [] } = {}) {
  const log = [], deleted = [];
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => {
      if (/FROM firms WHERE handle/.test(sql)) { const e = Object.entries(firms).find(([, f]) => f.handle === args[0]); return e ? { slug: e[0], handle: e[1].handle } : null; }
      if (/FROM firms WHERE slug/.test(sql)) return firms[args[0]] || null;
      if (/FROM firm_subscriptions/.test(sql)) return { n: subs };
      if (/FROM lawyer_subscriptions/.test(sql)) return { n: lawyerSubs };
      return null;
    },
    all: async () => {
      if (/FROM firm_images/.test(sql)) return { results: pics.map((id) => ({ id })) };
      if (/FROM lawyer_photos/.test(sql)) return { results: lawyerPics.map((id) => ({ id })) };
      if (/LOWER\(TRIM\(name\)\)/.test(sql)) return { results: same };
      return { results: owners.map((email) => ({ email })) };
    },
    run: async () => ({}),
    sql, args,
  });
  return { log, deleted, IMAGES: { delete: async (keys) => { deleted.push(...keys); } }, DB: { prepare: (sql) => stmt(sql), batch: async (list) => { log.push(...list.map((s) => ({ sql: s.sql, args: s.args }))); return []; } } };
}
const firms = { dup: { slug: 'dup', name: 'Preszler (Toronto)' }, keep: { slug: 'keep', name: 'Preszler Injury Lawyers', status: 'live' } };
const fail = async (env, from, into) => { try { await mergeFirms(env, { id: 1 }, from, into); return null; } catch (e) { return e.status || String(e); } };
ok(await fail(fakeEnv({ firms }), 'dup', 'dup') === 422, 'a listing cannot be merged into itself');
ok(await fail(fakeEnv({ firms }), 'nope', 'keep') === 404 && await fail(fakeEnv({ firms }), 'dup', 'nowhere') === 404, 'both listings must exist');
ok(await fail(fakeEnv({ firms }), 'dup', 'Bad Address!') === 422, 'the address to keep must be a valid address');
// the listing to keep can be typed as the username people see, as well as the old page id
{
  const lt = (s) => JSON.stringify(listingText(s));
  ok(lt('@forumlawllp') === '{"text":"forumlawllp","username":true}' && lt(' @ForumLawLLP ') === '{"text":"forumlawllp","username":true}', 'a username is read with its @, in any case and with spaces round it');
  ok(lt('lawdb.ca/forumlawllp') === '{"text":"forumlawllp","username":true}' && lt('https://www.lawdb.ca/forumlawllp/lawyers?x=1') === '{"text":"forumlawllp","username":true}', 'the address people see is read as a username, with or without https and www, and anything after the username is ignored');
  ok(lt('forum-law-llp-edmonton') === '{"text":"forum-law-llp-edmonton","username":false}' && lt('https://lawdb.ca/firms/forum-law-llp-edmonton') === '{"text":"forum-law-llp-edmonton","username":false}', 'a page id, or an old /firms/ address, is read as a page id');
  ok(lt('') === '{"text":"","username":false}' && lt(null) === '{"text":"","username":false}', 'nothing typed gives nothing');
  const withHandles = { dup: { slug: 'dup', handle: 'forumlawllpcalgary', name: 'Forum Law LLP (Calgary)', data: '{}' }, 'forum-law-llp-edmonton': { slug: 'forum-law-llp-edmonton', handle: 'forumlawllp', name: 'Forum Law LLP', status: 'live', data: '{}' } };
  const rs = async (t) => (await resolveListing(fakeEnv({ firms: withHandles }), t) || {}).slug || null;
  ok(await rs('@forumlawllp') === 'forum-law-llp-edmonton' && await rs('forumlawllp') === 'forum-law-llp-edmonton' && await rs('lawdb.ca/forumlawllp') === 'forum-law-llp-edmonton', 'the username finds the listing, however it is typed');
  ok(await rs('forum-law-llp-edmonton') === 'forum-law-llp-edmonton' && await rs('@forum-law-llp-edmonton') === 'forum-law-llp-edmonton', 'the old page id still finds it (also with an @ in front)');
  ok(await rs('@nobody') === null && await rs('nobody-here') === null, 'a username or page id that belongs to no listing finds nothing');
  let st = null; try { await resolveListing(fakeEnv({ firms: withHandles }), 'Bad Address!'); } catch (e) { st = e.status; }
  ok(st === 422, 'something that is neither a username nor a page id is refused');
  // a username that is also another listing's page id: the @ says which is meant
  const clash = { smithlaw: { slug: 'smithlaw', handle: 'smithlawllp' }, 'smith-law-b': { slug: 'smith-law-b', handle: 'smithlaw' } };
  ok(await (async () => (await resolveListing(fakeEnv({ firms: clash }), 'smithlaw')).slug)() === 'smithlaw' && await (async () => (await resolveListing(fakeEnv({ firms: clash }), '@smithlaw')).slug)() === 'smith-law-b', 'a name that is one listing\'s page id and another\'s username means the page id, unless it is written with an @');
  // merging by username keeps the right listing and redirects the duplicate
  const e = fakeEnv({ firms: withHandles });
  const r = await mergeFirms(e, { id: 1 }, 'dup', '@forumlawllp');
  ok(r.slug === 'forum-law-llp-edmonton' && e.log.some((x) => /INSERT OR REPLACE INTO firm_redirects/.test(x.sql) && x.args[0] === 'dup' && x.args[1] === 'forum-law-llp-edmonton') && e.log.every((x) => !/UPDATE (leads|firm_members)/.test(x.sql) || x.args.includes('forum-law-llp-edmonton')), 'merging into "@forumlawllp" keeps Edmonton and moves everything to its page id');
  ok(await fail(fakeEnv({ firms: withHandles }), 'forum-law-llp-edmonton', '@forumlawllp') === 422, 'a listing cannot be merged into itself by its username either');
  let st404 = null, msg404 = ''; try { await mergeFirms(fakeEnv({ firms: withHandles }), { id: 1 }, 'dup', '@nobody'); } catch (er) { st404 = er.status; msg404 = er.message; }
  ok(st404 === 404 && /username/.test(msg404), 'an unknown username says so, and asks for a username');
}
ok(await fail(fakeEnv({ firms, subs: 1 }), 'dup', 'keep') === 409, 'a listing with a paid Featured subscription is not merged away');
ok(await fail(fakeEnv({ firms, lawyerSubs: 1 }), 'dup', 'keep') === 409, 'nor is a listing where a lawyer pays for an individual plan');
{
  const e = fakeEnv({ firms, pics: ['a'.repeat(24)], lawyerPics: ['b'.repeat(24)] });
  const r = await mergeFirms(e, { id: 1 }, 'dup', 'keep');
  ok(r.pictures === 2 && e.deleted.join() === `img/${'a'.repeat(24)},img/${'b'.repeat(24)}`, 'the duplicate\'s pictures (the firm\'s and its lawyers\') are deleted from storage with it, so no file is left behind');
  const none = fakeEnv({ firms });
  await mergeFirms(none, { id: 1 }, 'dup', 'keep');
  ok(none.deleted.length === 0, 'a duplicate with no pictures deletes no files');
}
const env = fakeEnv({ firms, owners: ['jeffrey@example.com'] });
const done = await mergeFirms(env, { id: 1 }, 'dup', 'keep');
ok(env.log.length > 8 && env.log[0].sql.includes('defer_foreign_keys') && env.log.every((s) => !/UPDATE (leads|firm_members)/.test(s.sql) || s.args.includes('keep')), 'a refused merge changes nothing, and an allowed one runs as one batch with foreign keys checked at the end');
ok(done.slug === 'keep' && done.from === 'dup' && done.owners.join() === 'jeffrey@example.com', 'it reports the kept listing and who to tell');
ok(env.log.some((s) => /INSERT OR REPLACE INTO firm_redirects/.test(s.sql) && s.args[0] === 'dup' && s.args[1] === 'keep'), "the duplicate's address redirects to the kept listing");

// one company, one profile: the address becomes an office of the kept profile
{
  const entry = officeFrom({ city: 'Ottawa', province: 'ON', address: '116 Lisgar St #300, Ottawa, ON K2P 0C2', phone: '+18887289716', website: 'https://www.preszlerlaw.com' });
  ok(entry.name === 'Ottawa' && entry.address.startsWith('116 Lisgar') && entry.phone === '+18887289716' && entry.website === 'https://www.preszlerlaw.com', 'the office is named for the city and keeps the address, phone and website');
  ok(officeFrom({ city: 'X', address: '' }) === null && officeFrom(null) === null, 'a listing with no address gives no office');
  const bad = officeFrom({ city: 'Ottawa', address: '1 A St', phone: 'call me', website: 'javascript:alert(1)' });
  ok(!('phone' in bad) && !('website' in bad), 'a phone that is not a phone, or a website that is not a web address, is left out');
  const kept = { address: '1075 W Georgia St, Vancouver, BC', offices: [{ name: 'Toronto', address: '151 Eglinton Ave W, Toronto, ON M4R 1A6, Canada' }] };
  const a = withOffice(kept, { city: 'Ottawa', address: '116 Lisgar St #300, Ottawa, ON K2P 0C2' });
  ok(a.added && a.offices.length === 2 && a.offices[0].name === 'Toronto' && a.offices[1].name === 'Ottawa', 'it is added after the offices the profile already has');
  ok(!withOffice(kept, { city: 'Toronto', address: '151 eglinton ave w; Toronto, ON M4R 1A6' }).added, 'an address the profile already lists is not added twice (case, punctuation and a trailing "Canada" do not matter)');
  ok(!withOffice(kept, { city: 'Vancouver', address: '1075 W Georgia St, Vancouver, BC' }).added, 'nor is the profile\'s own address');
  ok(!withOffice(kept, { city: 'Ottawa' }).added, 'a duplicate with no address adds nothing');
  const full = { offices: Array.from({ length: MAX_OFFICES }, (_, i) => ({ address: `${i} Main St` })) };
  let status = null; try { withOffice(full, { city: 'Ottawa', address: '9 Other St' }); } catch (e) { status = e.status; }
  ok(status === 409, `a profile that already lists ${MAX_OFFICES} offices stops the merge`);
  const e = fakeEnv({ firms: { dup: { ...firms.dup, handle: 'preszlerinjurylawyers3', data: JSON.stringify({ city: 'Ottawa', address: '116 Lisgar St #300, Ottawa, ON K2P 0C2', phone: '+18887289716' }) }, keep: { ...firms.keep, data: JSON.stringify({ name: 'Preszler Injury Lawyers', address: '1075 W Georgia St', offices: [] }) } } });
  const done2 = await mergeFirms(e, { id: 1 }, 'dup', 'keep', { asOffice: true });
  const upd = e.log.find((x) => /^UPDATE firms SET data/.test(x.sql));
  ok(done2.office && done2.office.name === 'Ottawa' && upd && upd.args[1] === 'keep' && JSON.parse(upd.args[0]).offices[0].phone === '+18887289716', 'merging "as an office" writes the new office into the kept profile in the same batch');
  ok(e.log.some((x) => /INSERT OR REPLACE INTO firm_redirects/.test(x.sql) && x.args[0] === 'preszlerinjurylawyers3' && x.args[1] === 'keep'), 'the duplicate\'s current public address (its handle) redirects to the kept profile too, not only its old slug');
  const plain = fakeEnv({ firms });
  const d3 = await mergeFirms(plain, { id: 1 }, 'dup', 'keep');
  ok(d3.office === null && !plain.log.some((x) => /^UPDATE firms SET data/.test(x.sql)), 'an ordinary merge (no checkbox) does not touch the kept profile\'s offices');
}

// every other listing with the same name, merged in one step
{
  const same = [{ slug: 'cal', city: 'Calgary', province: 'AB', status: 'live' }, { slug: 'hal', city: 'Halifax', province: 'NS', status: 'live' }];
  const mk = () => fakeEnv({ firms: { keep: { slug: 'keep', name: 'Preszler Injury Lawyers', status: 'live', data: JSON.stringify({ address: '1 V St', offices: [] }) }, cal: { slug: 'cal', handle: 'p4', name: 'Preszler Injury Lawyers', data: JSON.stringify({ city: 'Calgary', address: '1122 4 St SW, Calgary, AB' }) }, hal: { slug: 'hal', handle: 'p2', name: 'Preszler Injury Lawyers', data: JSON.stringify({ city: 'Halifax', address: '5670 Spring Garden Rd, Halifax, NS' }) } }, same, owners: ['jeffrey@example.com'] });
  ok((await sameNameListings(mk(), 'keep')).length === 2 && (await sameNameListings(mk(), 'nope')).length === 0, 'the listings with the same name are found, and a missing firm has none');
  const e = mk();
  const r = await mergeSameName(e, { id: 1 }, 'keep');
  ok(r.merged.map((m) => m.city).join() === 'Calgary,Halifax' && r.failed.length === 0 && r.owners.join() === 'jeffrey@example.com', 'all of them are merged, and each owner is told once');
  ok(e.log.filter((x) => /^DELETE FROM firms WHERE slug/.test(x.sql)).map((x) => x.args[0]).join() === 'cal,hal', 'and each is deleted');
  // one that cannot be merged does not stop the others
  const e2 = mk();
  const real = e2.DB.prepare;
  e2.DB.prepare = (sql) => { const q = real(sql); if (/firm_subscriptions/.test(sql)) { const b = q.bind; q.bind = (...a) => { const r2 = b(...a); r2.first = async () => ({ n: a[0] === 'cal' ? 1 : 0 }); return r2; }; } return q; };
  const r2 = await mergeSameName(e2, { id: 1 }, 'keep');
  ok(r2.merged.length === 1 && r2.merged[0].city === 'Halifax' && r2.failed.length === 1 && r2.failed[0].slug === 'cal' && /paid Featured/.test(r2.failed[0].error), 'one with its own paid plan is reported and left, the others are merged');
}

// the wiring
ok(/route\('POST', '\/api\/admin\/firms\/:slug\/merge', admin\.firmMerge\)/.test(read('src/worker.js')) && /export async function firmMerge[\s\S]*?requireAdmin/.test(read('src/routes/admin.js')), 'the route is registered and admin only');
ok(/h\('span', \{ class: 'ed-prefix' \}, 'Username'\), input, look/.test(read('admin/profile-editor.js')) && /keep = r\.slug;/.test(read('admin/profile-editor.js')) && /\(@\$\{l\.handle \|\| l\.slug\}, \$\{l\.status\}\)/.test(read('admin/profile-editor.js')) && /resolveListing\(env, params\.slug\)/.test(read('src/routes/admin.js')), 'the merge control asks for a username, keeps the page id the server answers with, and the same-name list shows usernames, not page ids');
ok(/Merge into another listing/.test(read('admin/profile-editor.js')) && /\/merge`/.test(read('admin/profile-editor.js')) && /asOffice: asOffice\.checked/.test(read('admin/profile-editor.js')), 'the admin Edit Profile page has the control, with the "same firm in another city" box');
ok(/Same firm in other cities/.test(read('admin/profile-editor.js')) && /route\('GET', '\/api\/admin\/firms\/:slug\/same-name', admin\.firmSameName\)/.test(read('src/worker.js')) && /route\('POST', '\/api\/admin\/firms\/:slug\/merge-same-name', admin\.firmMergeSameName\)/.test(read('src/worker.js')) && /export async function firmMergeSameName[\s\S]*?requireAdmin/.test(read('src/routes/admin.js')) && /export async function firmSameName[\s\S]*?requireAdmin/.test(read('src/routes/admin.js')), 'the one-click merge has its panel and its admin-only routes');
ok(/Listed ' \+ \(m\.sameName\.length \+ 1\)/.test(read('admin/admin.js')) && /sameName: others/.test(read('src/routes/admin.js')), 'a request for a firm listed in several cities is flagged in Approvals');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nfirm merge checks passed');
