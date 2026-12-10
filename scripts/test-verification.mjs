// Verified by LawDB: the law society list, what a firm may send, what the public sees (and never sees), and the page.
//   node scripts/test-verification.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { LAW_SOCIETIES, VERIFICATION_REQUIRES_FEATURED, cleanRequest, cleanProfileUrl, searchLink, publicView, fullView, getVerification, requestVerification, markVerified } from '../src/lib/verification.js';
import { renderFirmPage, PROVINCES } from '../src/render/firm-page.js';

let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) bad++; };
const refused = (fn) => { try { fn(); return false; } catch (e) { return e && e.status === 422; } };

// the law societies
ok(Object.keys(PROVINCES).every((p) => Object.hasOwn(LAW_SOCIETIES, p)) && Object.keys(LAW_SOCIETIES).every((p) => Object.hasOwn(PROVINCES, p)), 'there is a law society for every province the directory covers, and no other');
const HOST = { ON: 'lso.ca', QC: 'barreau.qc.ca', BC: 'lawsociety.bc.ca', AB: 'lawsociety.ab.ca', MB: 'lawsociety.mb.ca' , SK: 'lawsociety.sk.ca', NS: 'nsbs.org', NB: 'lawsociety-barreau.nb.ca', NL: 'lsnl.ca', PE: 'lawsocietypei.ca' };
ok(Object.entries(LAW_SOCIETIES).every(([code, s]) => { const u = new URL(s.directory); return u.protocol === 'https:' && (u.hostname === HOST[code] || u.hostname.endsWith('.' + HOST[code])) && s.name.length > 5; }), "each directory link is https and on the law society's own website");
ok(VERIFICATION_REQUIRES_FEATURED === false, 'verification is free for every firm');

// what a firm sends
const good = cleanRequest({ registrant: '  Marie   Achkar ', registrationRef: ' P12345 ' }, 'on');
ok(good.lawSociety === 'ON' && good.registrant === 'Marie Achkar' && good.registrationRef === 'P12345', 'the law society defaults to the firm\'s province, spaces are tidied');
ok(cleanRequest({ registrant: 'Élodie Côté-Tremblay' }, 'QC').registrant === 'Élodie Côté-Tremblay' && cleanRequest({ registrant: "Pat O'Neil Jr." }, 'BC').registrationRef === null, 'accents, hyphens and apostrophes are fine; the number is optional');
ok(refused(() => cleanRequest({ registrant: 'Pat Smith', lawSociety: 'XX' }, 'ON')) && refused(() => cleanRequest({ registrant: 'Pat Smith', lawSociety: 'constructor' }, 'ON')) && refused(() => cleanRequest({ registrant: 'Pat Smith' }, 'YT')), 'an unknown law society is refused');
ok(refused(() => cleanRequest({ registrant: '' }, 'ON')) && refused(() => cleanRequest({ registrant: '<b>Pat</b>' }, 'ON')) && refused(() => cleanRequest({ registrant: 'A' }, 'ON')) && refused(() => cleanRequest({ registrant: 'x'.repeat(81) }, 'ON')) && refused(() => cleanRequest({}, 'ON')), 'a missing, too short, too long or marked-up name is refused');
ok(refused(() => cleanRequest({ registrant: 'Pat Smith', registrationRef: 'a;b' }, 'ON')) && refused(() => cleanRequest({ registrant: 'Pat Smith', registrationRef: '1'.repeat(31) }, 'ON')), 'a number with odd characters or too long is refused');

// the address of the lawyer's own page on the society's website
ok(Object.values(LAW_SOCIETIES).every((s) => Array.isArray(s.hosts) && s.hosts.length && s.hosts.every((d) => /^[a-z0-9.-]+\.[a-z]+$/.test(d))), 'every law society lists the websites a pasted page address may be on');
const BC_PAGE = 'https://www.lawsociety.bc.ca/lsbc/apps/lkup/directory/mbr-details.cfm?encrypted=%2C%27%2A%3BY%22%20I%29%24%5C%3D%3EG%3F%5D%5D%0A#_toph1';
ok(cleanProfileUrl('BC', BC_PAGE) === BC_PAGE.replace('#_toph1', '') && cleanProfileUrl('QC', ' https://www.barreau.qc.ca/en/find-a-lawyer/member/?id=065d1a3350fb5507fb62ad4015cfb0107d186d1aa3ae04dbf9080a005bda48a2 ').startsWith('https://www.barreau.qc.ca/'), "a page on the society's own website is kept as it was copied (the hidden code in it untouched), minus the # part, with spaces trimmed");
ok(cleanProfileUrl('ON', 'https://lsodirectory.lso.ca/en-US/lawyer?id=1') && cleanProfileUrl('MB', 'https://portal.lawsociety.mb.ca/lookup/?id=1') && cleanProfileUrl('AB', 'https://lsa.memberpro.net/main/body.cfm?menu=directory'), "a subdomain of the society's website, or its directory host, is fine");
ok(cleanProfileUrl('ON', '') === null && cleanProfileUrl('ON', undefined) === null && cleanProfileUrl('ON', '   ') === null && cleanRequest({ registrant: 'Pat Smith' }, 'ON').profileUrl === null, 'the page address is optional');
ok(['http://lso.ca/x', 'https://evil.com/lso.ca', 'https://lso.ca.evil.com/x', 'https://evillso.ca/x', 'https://lso.ca@evil.com/x', 'https://user:pw@lso.ca/x', 'https://lso.ca:8443/x', 'javascript:alert(1)', 'data:text/html,hi', '//lso.ca/x', 'lso.ca/x', 'https://www.barreau.qc.ca/x', 'https://lso.ca/' + 'a'.repeat(800)].every((u) => refused(() => cleanProfileUrl('ON', u))), "an address that is not https on that society's own website is refused (other sites, look-alikes, logins, ports, scripts, too long)");
ok(cleanRequest({ registrant: 'Pat Smith', profileUrl: 'https://lso.ca/p/1' }, 'ON').profileUrl === 'https://lso.ca/p/1' && refused(() => cleanRequest({ registrant: 'Pat Smith', profileUrl: 'https://lawsociety.bc.ca/x' }, 'ON')), 'a request carries the page address, and it must belong to the society chosen');
ok(cleanRequest({ registrant: 'Pat Smith' }, 'ON').publicDetails === false && cleanRequest({ registrant: 'Pat Smith', publicDetails: 'yes' }, 'ON').publicDetails === false && cleanRequest({ registrant: 'Pat Smith', publicDetails: true }, 'ON').publicDetails === true, 'the number and link are shown only when the firm said so with a real true');
ok(searchLink('BC', "Pat O'Neil Jr.") === "https://www.lawsociety.bc.ca/lsbc/apps/lkup/directory/mbr-search.cfm?txt_search_type=2&txt_last_nm=O%27Neil&txt_given_nm=Pat&is_submitted=1&results_no=10&member_search=Search", "British Columbia: a directory search by the lawyer's last and first name (Jr. dropped, the apostrophe encoded)");
ok(searchLink('QC', 'Élodie Côté-Tremblay K.C.') === 'https://www.barreau.qc.ca/en/find-a-lawyer/results/?term=C%C3%B4t%C3%A9-Tremblay%20%C3%89lodie', 'Québec: the directory search takes last name then first name (K.C. dropped, accents encoded)');
ok(searchLink('ON', 'Pat Smith') === null && searchLink('AB', 'Pat Smith') === null && searchLink('BC', 'Madonna') === null && searchLink('BC', '') === null, 'where a directory has no address for a search, or there is only one word, there is no search link');

// what the public sees
const row = { firm_slug: 'x', status: 'verified', law_society: 'ON', registrant_name: 'Marie Achkar', registration_ref: 'P12345', checked_identity: 1, checked_registration: 1, checked_office: 0, verified_at: '2026-11-05 14:00:00', note: 'phoned the office' };
const pub = publicView(row);
ok(pub && pub.at === '2026-11-05' && pub.society.code === 'ON' && pub.checked.registration === true && pub.checked.office === false, 'the public view has the date, the law society and what was checked');
ok(!JSON.stringify(pub).includes('Achkar') && !JSON.stringify(pub).includes('P12345') && !JSON.stringify(pub).includes('phoned'), "the public view never has the name, the number or the admin's note");
ok(pub.number === undefined && pub.profileUrl === undefined && pub.searchUrl === undefined, 'a firm that did not agree (rows made before the box existed) has no number and no link of its own in the view');
const agreed = { ...row, public_details: 1, profile_url: 'https://lsodirectory.lso.ca/en-US/lawyer?id=abc' };
const pubA = publicView(agreed);
ok(pubA.number === 'P12345' && pubA.profileUrl === agreed.profile_url && pubA.searchUrl === undefined && !JSON.stringify(pubA).includes('Achkar') && !JSON.stringify(pubA).includes('phoned'), "a firm that agreed shows its number and its lawyer's page; never the name or the admin's note");
const pubB = publicView({ ...row, law_society: 'BC', public_details: 1, registration_ref: null });
ok(pubB.number === undefined && pubB.profileUrl === undefined && pubB.searchUrl.includes('mbr-search.cfm') && pubB.searchUrl.includes('Achkar'), 'with no page address, British Columbia and Québec get a name search (the name is in that address, never printed on the page)');
ok(publicView({ ...row, public_details: 1, registration_ref: null }).searchUrl === undefined, 'Ontario has no search address, so with nothing pasted there is only the directory');
ok(publicView(null) === null && publicView({ ...row, status: 'requested' }) === null, 'a firm that only asked shows nothing');
const full = fullView(row, 'ON');
ok(full.registrant === 'Marie Achkar' && full.registrationRef === 'P12345' && full.note === 'phoned the office' && full.societies.length === 10, 'the owner and the admin see everything, with the list of law societies');
ok(full.profileUrl === '' && full.publicDetails === false && fullView(agreed, 'ON').profileUrl === agreed.profile_url && fullView(agreed, 'ON').publicDetails === true && fullView(null, 'ON').publicDetails === true && !JSON.stringify(full).includes('"hosts"'), 'the owner and the admin see the page address and the box; a new request starts with the box ticked; the list of allowed websites stays on the server');
ok(fullView(null, 'BC').status === 'none' && fullView(null, 'BC').lawSociety.code === 'BC' && fullView(null, 'ZZ').lawSociety.code === 'ON', 'no record means status none, with the firm\'s province as the default society');

// the page
const firm = { name: 'Achkar Law', slug: 'achkar-law', city: 'Ottawa', province: 'ON', address: '1 Main St, Ottawa, ON', phone: '+16135550100', tags: ['Family Law'], caseTypes: ['family'], about: 'We act for families in Ottawa.' };
const html = renderFirmPage({ firm, verified: pub });
ok(/<details class="li-badge">[^]*?<a href="#verified"[^>]*>Verified by LawDB<\/a>/.test(html) && html.includes('A lawyer of the firm was checked against the law society') && !html.includes('pf-chip') && html.includes('id="verified"'), 'a verified page has the gold LawDB badge (linking to the box) and the box, and no chip');
ok(html.includes('Checked in November 2026') && html.includes('The person who manages this profile is who they say they are') && html.includes('public directory') && !html.includes('The office address and phone number match'), 'the box says when and lists only what was checked');
ok(html.includes(LAW_SOCIETIES.ON.directory) && html.includes('rel="noopener nofollow"') && html.includes('It is not an endorsement'), 'the box links to the law society\'s directory and says it is not an endorsement');
ok(!html.includes('Marie Achkar') && !html.includes('P12345'), 'the page never has the name or number the firm gave');
ok(html.includes(`href="${LAW_SOCIETIES.ON.directory}"`) && !html.includes('vf-num') && !html.includes('the lawyer\u2019s page on the'), 'without the box ticked the page links to the directory and prints no number');
const htmlA = renderFirmPage({ firm, verified: pubA });
ok(htmlA.includes('href="https://lsodirectory.lso.ca/en-US/lawyer?id=abc"') && htmlA.includes('the lawyer\u2019s page on the Law Society of Ontario\u2019s website') && htmlA.includes('<p class="vf-num">Law Society of Ontario number: <b>P12345</b></p>') && htmlA.includes('rel="noopener nofollow"') && !htmlA.includes('Marie Achkar'), "with a pasted page: the link goes to the lawyer's page, the number is printed, the name is not");
const htmlB = renderFirmPage({ firm: { ...firm, province: 'BC' }, verified: pubB });
ok(htmlB.includes('search for the lawyer in the Law Society of British Columbia directory') && htmlB.includes('txt_last_nm=Achkar') && !htmlB.includes('>Marie Achkar<') && !htmlB.includes('vf-num'), 'with no page, a BC firm gets the name search, and no number line when none was given');
const htmlX = renderFirmPage({ firm, verified: publicView({ ...agreed, registration_ref: '<script>x</script>', profile_url: 'https://lso.ca/p?a=1&b="2"' }) });
ok(!htmlX.includes('<script>x</script>') && htmlX.includes('&lt;script&gt;x&lt;/script&gt;') && htmlX.includes('href="https://lso.ca/p?a=1&amp;b=&quot;2&quot;"'), 'the number and the address are escaped on the page');
const plain = renderFirmPage({ firm });
ok(!plain.includes('is-verified') && !plain.includes('id="verified"') && !plain.includes('Verified by LawDB') && !plain.includes('.verified{'), 'a firm that is not verified has none of it on its page (no markup, no styles)');

// the real save-and-show steps, on a database built from the migrations (the same SQL as the Worker's D1)
const db = new DatabaseSync(':memory:');
for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
const d1 = { prepare(sql) { const st = db.prepare(sql); let args = []; const o = { bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { st.run(...args); return { success: true }; } }; return o; } };
const env = { DB: d1 };
db.prepare("INSERT INTO users (id, email, role) VALUES (1, 'owner@example.com', 'member'), (2, 'admin@example.com', 'admin')").run();
for (const [slug, prov] of [['on-firm', 'ON'], ['bc-firm', 'BC']]) db.prepare("INSERT INTO firms (slug, name, city, province, region, data, status) VALUES (?, ?, 'X', ?, 'x', '{}', 'live')").run(slug, slug, prov);
const owner = { id: 1, email: 'owner@example.com' }, admin = { id: 2, email: 'admin@example.com' };
const quiet = console.error; console.error = () => {};
await requestVerification(env, owner, 'on-firm', { registrant: 'Marie Achkar', registrationRef: 'P12345', profileUrl: 'https://lsodirectory.lso.ca/en-US/lawyer?id=abc', publicDetails: true }, { province: 'ON', featured: false });
let r = await getVerification(env, 'on-firm');
ok(r.status === 'requested' && r.profile_url === 'https://lsodirectory.lso.ca/en-US/lawyer?id=abc' && r.public_details === 1 && publicView(r) === null, 'a request saves the page address and the box, and shows nothing until it is verified');
let bad422 = null; try { await requestVerification(env, owner, 'on-firm', { registrant: 'Marie Achkar', profileUrl: 'https://evil.com/x' }, { province: 'ON', featured: false }); } catch (e) { bad422 = e.status; }
r = await getVerification(env, 'on-firm');
ok(bad422 === 422 && r.profile_url === 'https://lsodirectory.lso.ca/en-US/lawyer?id=abc', 'a page address on another website is refused and the saved one stays');
await markVerified(env, admin, 'on-firm', { checks: { registration: true, identity: true } });
r = await getVerification(env, 'on-firm');
const live = publicView(r);
ok(r.status === 'verified' && live.number === 'P12345' && live.profileUrl === 'https://lsodirectory.lso.ca/en-US/lawyer?id=abc', 'verifying keeps what the firm gave (the admin sent nothing new), so the page shows the number and the lawyer\'s page');
await markVerified(env, admin, 'on-firm', { checks: { registration: true }, profileUrl: '', publicDetails: false });
r = await getVerification(env, 'on-firm');
ok(r.profile_url === null && r.public_details === 0 && publicView(r).number === undefined && publicView(r).profileUrl === undefined, 'the admin can clear the address and untick the box: the page then shows neither');
await markVerified(env, admin, 'bc-firm', { lawSociety: 'BC', registrant: 'Pat Smith', checks: { registration: true } });
r = await getVerification(env, 'bc-firm');
ok(r.public_details === 0 && publicView(r).searchUrl === undefined, 'a firm the admin verified with no request is private until the box is ticked');
await markVerified(env, admin, 'bc-firm', { checks: { registration: true }, publicDetails: true });
ok(publicView(await getVerification(env, 'bc-firm')).searchUrl.includes('txt_last_nm=Smith'), 'ticked: a BC firm with no page address gets the directory search');
console.error = quiet;

// the wiring
const worker = readFileSync('src/worker.js', 'utf8');
ok(['GET', 'PUT', 'DELETE'].every((m) => worker.includes(`route('${m}', '/api/admin/firms/:slug/verification'`)) && ['GET', 'POST'].every((m) => worker.includes(`route('${m}', '/api/account/firms/:slug/verification'`)), 'the owner and admin routes are registered');
const policy = readFileSync('privacy-policy.html', 'utf8');
ok(/Verification \(law firms only\)/.test(policy) && /the page shows the law society number and links to that page/.test(policy) && /never prints the lawyer's name/.test(policy), 'the privacy policy says what we keep when a firm asks to be verified, and that the number and link are shown only if the firm agrees');
const mig = readFileSync('migrations/0049_verification_profile.sql', 'utf8');
ok(/ADD COLUMN profile_url TEXT/.test(mig) && /ADD COLUMN public_details INTEGER NOT NULL DEFAULT 0/.test(mig), 'the migration adds the page address and the box, which is off for every row made before it');
const panel = readFileSync('admin/verification-panel.js', 'utf8');
ok(/profileUrl: link\.value, publicDetails: show\.checked/.test(panel) && (panel.match(/publicDetails: show\.checked/g) || []).length === 2 && !/\.innerHTML\s*=|insertAdjacentHTML/.test(panel), 'the owner and the admin can paste the page address and tick or untick the box (nothing is put in as HTML)');
ok(/verificationPanel/.test(readFileSync('admin/profile-editor.js', 'utf8')) && /api\('PUT', url/.test(readFileSync('admin/verification-panel.js', 'utf8')), 'the editor has the verification panel');
ok(/firm_verifications: 'SELECT \* FROM firm_verifications/.test(readFileSync('src/lib/backup.js', 'utf8')), 'verifications are part of the nightly backup (losing them would remove every badge)');
ok(/Get verified by LawDB/.test(readFileSync('for-firms.html', 'utf8')) && /Get verified by LawDB/.test(readFileSync('list-your-firm.html', 'utf8')), 'the Free or Featured table lists verification as free');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nverification checks passed');
