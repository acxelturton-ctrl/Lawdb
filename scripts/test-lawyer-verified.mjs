// "Verified by LawDB" on a lawyer, and the gold LawDB badge on the cover of a firm its own people manage.
//   node --no-warnings scripts/test-lawyer-verified.mjs
// Real in-memory SQLite (the same SQL as the Worker's D1), the same harness as test-lawyer-edit.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { getLawyers, saveLawyer, addLawyer, setLawyerVerified } from '../src/lib/lawyer-edit.js';
import { cleanLawyers, cleanVerified, lawyersOf, lawyerHasPage } from '../src/lib/lawyers.js';
import { lawyerDirectory } from '../src/lib/lawyer-address.js';
import { renderFirmPage } from '../src/render/firm-page.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); console.log(`PASS  ${m}`); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); console.log(`PASS  ${m}`); n++; };
const refused = async (fn, status = 422) => { try { await fn(); return false; } catch (e) { return !!e && e.status === status; } };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)');
db.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, handle TEXT, data TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'live', featured INTEGER NOT NULL DEFAULT 0, about TEXT, hours TEXT, updated_at TEXT)");
db.exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY, actor_user_id INTEGER, actor_email TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT)');
db.prepare('INSERT INTO users (id, email) VALUES (1, ?)').run('admin@lawdb.example');
const d1 = { prepare(sql) { const st = db.prepare(sql); let args = []; const o = { bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { st.run(...args); return { meta: {} }; } }; return o; } };
const env = { DB: d1, PUBLIC_CACHE_TTL: '0' };
const admin = { id: 1, email: 'admin@lawdb.example' };
const NOW = new Date('2026-12-10T15:00:00Z');

const stored = [{ name: 'Ann Lee', slug: 'ann-lee', title: 'Partner', callYear: 2005, languages: ['French'], achievements: ['Award A'], phone: '+14165550100', confirmed: true }, { name: 'Bo Chan', slug: 'bo-chan', title: 'Associate' }];
const record = (extra = {}) => ({ slug: 'firm-x', name: 'Firm X', city: 'Toronto', province: 'ON', website: 'https://www.firm.example', featured: false, lawyers: stored, ...extra });
const put = (slug, rec, featured = 0) => db.prepare('INSERT OR REPLACE INTO firms (slug, data, status, featured, about) VALUES (?,?,?,?,?)').run(slug, JSON.stringify(rec), 'live', featured, 'x '.repeat(60));
const rec = (slug) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);
put('firm-x', record());

// ---- what counts as a verification
eq(cleanVerified({ at: '2026-12-10', society: 'ON' }), { at: '2026-12-10', society: 'ON' }, 'a verification is a day and a province\'s law society');
ok(cleanVerified({ at: '2026-13-40', society: 'ON' }) === null && cleanVerified({ at: '2026-12-10', society: 'XX' }) === null && cleanVerified({ at: '2026-12-10', society: '__proto__' }) === null && cleanVerified('yes') === null && cleanVerified(null) === null, 'anything else is dropped: a bad day, an unknown society, a flag');
eq(cleanLawyers([{ name: 'Ann Lee', verified: { at: '2026-12-10', society: 'ON', by: 'me' } }])[0].verified, { at: '2026-12-10', society: 'ON' }, 'a lawyer carries only the day and the society');
ok(!('verified' in cleanLawyers([{ name: 'Ann Lee', verified: true }])[0]), '"verified: true" typed in a record means nothing');

// ---- what a visitor gets: a verified lawyer at a Basic firm has a page, with the facts but not the paid extras
const verifiedRec = record({ lawyers: stored.map((l) => (l.slug === 'ann-lee' ? { ...l, verified: { at: '2026-12-10', society: 'ON' } } : l)) });
const lw = lawyersOf(verifiedRec);
const ann = lw.find((l) => l.slug === 'ann-lee'), bo = lw.find((l) => l.slug === 'bo-chan');
ok(ann.verified && ann.callYear === 2005 && ann.languages[0] === 'French' && !ann.achievements && !ann.phone && !ann.featured, 'a verified lawyer shows the facts we hold, but not awards or a direct phone number (those stay a paid plan\'s)');
ok(lawyerHasPage(ann) && !lawyerHasPage(bo), 'the verified lawyer has a page of their own; an unverified Basic lawyer has not');
ok(!lawyerHasPage({ name: 'Cy Dunn', slug: 'cy-dunn', verified: { at: '2026-12-10', society: 'ON' } }) && lawyerHasPage({ name: 'Cy Dunn', slug: 'cy-dunn', callYear: 2019, verified: { at: '2026-12-10', society: 'ON' } }), 'a verified lawyer with nothing at all to put on a page has none yet; a year called is enough');
ok(!lawyersOf(record({ lawyers: [stored[1]] })).length && lawyersOf(record({ lawyersSolo: true, lawyers: [{ ...stored[0], verified: { at: '2026-12-10', society: 'ON' } }] })).length === 1, 'one verified lawyer at a firm makes a Lawyers page when the firm is flagged lawyersSolo');

// ---- the admin records it
const view0 = await getLawyers(env, 'firm-x');
ok(view0.society.name === 'Law Society of Ontario' && view0.lawyers[0].lookup.startsWith('https://lsodirectory.lso.ca/') && !view0.lawyers[0].verified, 'the editor offers the lookup on the province\'s law society directory');
const v1 = await setLawyerVerified(env, admin, 'firm-x', 'ann-lee', true, NOW);
eq(v1.lawyers.find((l) => l.slug === 'ann-lee').verified, { at: '2026-12-10', society: 'ON' }, 'marking a lawyer verified records the day and the province\'s society');
ok(rec('firm-x').lawyersSolo === true && rec('firm-x').lawyersLocked === true && v1.lawyers.find((l) => l.slug === 'ann-lee').hasPage, 'it makes the Lawyers page exist with one lawyer, keeps the bulk update away from the list, and the lawyer has a page');
ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'firm.lawyer.verify' AND entity_id = 'firm-x'").get().n === 1, 'it is written to the audit log');
const again = await setLawyerVerified(env, admin, 'firm-x', 'ann-lee', true, new Date('2027-01-05T00:00:00Z'));
eq(again.lawyers.find((l) => l.slug === 'ann-lee').verified.at, '2026-12-10', 'verifying again keeps the first day');
ok(await refused(() => setLawyerVerified(env, admin, 'firm-x', 'nobody', true), 404), 'an unknown lawyer is refused');
put('firm-nu', record({ province: 'NU' }));
ok(await refused(() => setLawyerVerified(env, admin, 'firm-nu', 'ann-lee', true)), 'a province with no law society on our list cannot be verified yet');
// the firm cannot do it, or undo it
const owner = { id: 2, email: 'owner@firm.example' };
ok(await refused(() => saveLawyer(env, owner, 'firm-x', 'ann-lee', { verified: { at: '2026-01-01', society: 'ON' } }, { admin: false })) && await refused(() => saveLawyer(env, owner, 'firm-x', 'bo-chan', { verified: true }, { admin: false })), 'a firm cannot set "verified" on its lawyers');
await saveLawyer(env, owner, 'firm-x', 'ann-lee', { title: 'Senior Partner' }, { admin: false });
eq(rec('firm-x').lawyers.find((l) => l.slug === 'ann-lee').verified, { at: '2026-12-10', society: 'ON' }, 'a firm editing a verified lawyer does not lose the verification');
ok(!rec('firm-x').lawyers.find((l) => l.slug === 'bo-chan').verified, 'only the lawyer the admin checked is verified');
// a lawyer added after the fact can be verified too
await addLawyer(env, admin, 'firm-x', { name: 'Dee Park', title: 'Associate', callYear: 2018 }, { admin: true });
const v2 = await setLawyerVerified(env, admin, 'firm-x', 'dee-park', true, NOW);
ok(v2.lawyers.find((l) => l.slug === 'dee-park').hasPage, 'a lawyer the admin added can be verified and gets a page');
const off = await setLawyerVerified(env, admin, 'firm-x', 'dee-park', false);
ok(!off.lawyers.find((l) => l.slug === 'dee-park').verified && !off.lawyers.find((l) => l.slug === 'dee-park').hasPage && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'firm.lawyer.unverify'").get().n === 1, 'taking the verification back takes the page back, and is logged');
await setLawyerVerified(env, admin, 'firm-x', 'dee-park', true, NOW);

// ---- the pages
const firm = () => ({ ...rec('firm-x'), about: 'x '.repeat(60) });
const tab = renderFirmPage({ firm: firm(), view: { tab: 'lawyers' } });
ok((tab.match(/class="lw-ver"/g) || []).length === 2 && tab.includes('Verified by LawDB') && /2 lawyers here are verified by LawDB: we checked each of them in the law society\u2019s public directory/.test(tab), 'the Lawyers page marks each verified lawyer, and its note says what was checked');
const page = renderFirmPage({ firm: firm(), view: { tab: 'lawyer', lawyer: 'ann-lee' } });
ok(page !== null && page.includes('This lawyer is verified by LawDB') && page.includes('Law Society of Ontario') && page.includes('December 10, 2026') && page.includes('https://lsodirectory.lso.ca/') && /It is not an endorsement/.test(page), 'the lawyer\'s own page says "This lawyer is verified by LawDB", which society, the day, links to the directory, and says what the check is not');
ok(page.includes('rel="noopener nofollow"') && !page.includes('Award A') && !page.includes('+14165550100'), 'the link leaves the site safely, and awards and the direct phone number stay a paid plan\'s');
const bc = { ...rec('firm-x'), province: 'BC', about: 'x '.repeat(60), lawyers: [{ name: 'Ann Lee', slug: 'ann-lee', title: 'Partner', verified: { at: '2026-12-10', society: 'BC' } }], lawyersSolo: true };
const bcPage = renderFirmPage({ firm: bc, view: { tab: 'lawyer', lawyer: 'ann-lee' } });
ok(bcPage.includes('mbr-search.cfm') && bcPage.includes('txt_last_nm=Lee') && bcPage.includes('Law Society of British Columbia'), 'for British Columbia the link searches the directory for the lawyer\'s name');

// ---- the page address and the sitemap find a verified lawyer at a Basic firm
let sqlSeen = '';
const fake = { DB: { prepare: (sql) => { if (/WHERE status = 'live'/.test(sql)) sqlSeen = sql; return { all: async () => ({ results: [{ slug: 'firm-x', handle: null, data: JSON.stringify(firm()), featured: 0 }] }), bind: () => ({ all: async () => ({ results: [] }) }) }; } } };
const dir = await lawyerDirectory(fake);
ok(/verified/.test(sqlSeen) && dir.byFirm.get('firm-x') && dir.byFirm.get('firm-x')['ann-lee'] === 'annlee' && !dir.byFirm.get('firm-x')['bo-chan'], 'a verified lawyer at a Basic firm gets a page address; the unverified lawyer does not');

// ---- the gold badge on the cover
const cover = (managed, verified = null) => renderFirmPage({ firm: { ...record(), about: 'x '.repeat(60), heroImage: 'images/hero/x.webp' }, managed, verified });
const withBadge = cover(true), without = cover(false);
ok(/<div class="li-cover">[^]*?<details class="li-badge"><summary title="Managed by the firm"[^]*?logo-badge\.svg[^]*?<p class="bp-line" title="This profile is run by the firm itself[^>]*>Managed by the firm<\/p>/.test(withBadge), 'a firm managed by its own people has the LawDB mark in the cover\'s corner, and tapping it says Managed by the firm');
ok(!without.includes('li-badge"'), 'a firm nobody manages has no badge');
const vf = { at: '2026-12-01', society: { code: 'ON', name: 'Law Society of Ontario', directory: 'https://lsodirectory.lso.ca/en-US/' }, checked: { identity: true, registration: true, office: true } };
const both = cover(true, vf);
ok(/<summary title="Verified by LawDB"/.test(both) && /<a href="#verified"[^>]*>Verified by LawDB<\/a>/.test(both) && /Managed by the firm<\/p>/.test(both), 'a managed firm that also has the law society check says both when the badge is tapped, and Verified by LawDB leads to the box');
// a Featured firm: the badge says Featured on LawDB when tapped, and the old text tag is gone
const featuredCover = (managed = false, verified = null) => renderFirmPage({ firm: { ...record(), featured: true, about: 'x '.repeat(60), heroImage: 'images/hero/x.webp' }, managed, verified });
const feat = featuredCover(), featAll = featuredCover(true, vf);
ok(/<summary title="Featured on LawDB" aria-label="Featured on LawDB: tap for details"/.test(feat) && /<div class="li-badge-pop" role="status"><p class="bp-line">Featured on LawDB<\/p><\/div>/.test(feat), 'a Featured firm has the LawDB logo in the cover\'s corner, and tapping it says Featured on LawDB');
ok(!feat.includes('pf-feat') && !/<span[^>]*>Featured on LawDB<\/span>/.test(feat) && !featAll.includes('pf-feat'), 'a Featured firm no longer has the "Featured on LawDB" text tag on its profile');
ok(/Featured on LawDB<\/p><p class="bp-line"><a href="#verified"[^>]*>Verified by LawDB<\/a><\/p><p class="bp-line"[^>]*>Managed by the firm<\/p>/.test(featAll), 'a Featured, verified, managed firm lists all three in the box, Featured first');
ok(/<script>\(function\(\)\{var d=document\.querySelector\('details\.li-badge'\)/.test(feat) && !/details\.li-badge/.test(without), 'the script that closes the box on an outside tap is only on a page that has the badge');
const css = readFileSync(new URL('../site.css', import.meta.url), 'utf8');
ok(/\.li-badge\{[^}]*position:\s*absolute[^}]*top:12px[^}]*right:12px/.test(css) && !/\.li-badge\{[^}]*(border|background|border-radius)/.test(css), 'the badge sits at the top right of the cover as the bare logo, with no circle around it');

// The mark's drawings: Safari draws a <mask> inside an <img> at low quality (the blurry badge on iPhones), so none of these files (the last three are the badges firms put on their own websites) may have one, and the leaf and bands are painted white, not cut out.
for (const f of ['logo-icon.svg', 'logo-badge.svg', 'badges/lawdb-badge-light.svg', 'badges/lawdb-badge-dark.svg', 'badges/lawdb-badge-seal.svg']) {
  const svg = readFileSync(new URL('../images/' + f, import.meta.url), 'utf8');
  ok(!/<(mask|clipPath|filter|image)\b/.test(svg) && /<polygon fill="#fff"/.test(svg) && /viewBox="/.test(svg), f + ' is solid shapes with a white leaf, so it stays sharp at any size');
}

// ---- the route and the admin screen
const worker = readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8'), adminRoutes = readFileSync(new URL('../src/routes/admin.js', import.meta.url), 'utf8');
ok(/route\('POST', '\/api\/admin\/firms\/:slug\/lawyers\/:lawyer\/verify', admin\.lawyerVerify\)/.test(worker) && /export async function lawyerVerify[^]*?requireAdmin/.test(adminRoutes), 'the verify route is an admin route');
const panel = readFileSync(new URL('../admin/lawyers-panel.js', import.meta.url), 'utf8');
ok(/Look up on \$\{state\.society\.name\}/.test(panel) && /Mark verified/.test(panel) && /Remove verification/.test(panel) && /Needs a picture/.test(panel), 'the admin panel has the lookup link, Mark verified, Remove verification, and says which verified lawyers still need a picture');
const routeSrc = readFileSync(new URL('../src/routes/firm-page.js', import.meta.url), 'utf8');
ok(/const managed = await managedBy\(env, slug\)/.test(routeSrc) && /verified, view, managed,/.test(routeSrc), 'the firm page route tells the page whether the firm is managed');

console.log(`\n${n} checks passed`);
