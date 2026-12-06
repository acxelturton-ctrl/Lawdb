// Signing up and signing in with an email address and a password (src/lib/password.js, register and login in src/routes/auth.js, the confirmation email, migration 0055).
//   node --no-warnings scripts/test-password-auth.mjs
// Runs the real routes on a real in-memory database built from the migrations (scripts/lib/intake-harness.mjs).
import { readFileSync } from 'node:fs';
import * as auth from '../src/routes/auth.js';
import { hashPassword, verifyPassword, checkPassword, DUMMY_HASH } from '../src/lib/password.js';
import { confirmEmail } from '../src/lib/email.js';
import { sha256Hex } from '../src/lib/crypto.js';
import { makeDb } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};

// ---- the password itself
const h1 = await hashPassword('correct horse battery'), h2 = await hashPassword('correct horse battery');
ok(/^pbkdf2-sha256:100000:[0-9a-f]{32}:[0-9a-f]{64}$/.test(h1) && h1 !== h2 && !h1.includes('correct'), 'a password is kept as a salted PBKDF2 hash: two hashes of the same password differ, and the password is not in it');
ok(await verifyPassword('correct horse battery', h1) && !(await verifyPassword('correct horse batterz', h1)) && !(await verifyPassword('', h1)) && !(await verifyPassword('x'.repeat(500), h1)), 'the right password matches; a wrong, empty or oversize one does not');
ok(!(await verifyPassword('anything', null)) && !(await verifyPassword('anything', 'plaintext')) && !(await verifyPassword('anything', DUMMY_HASH)), 'nothing matches a missing, malformed or dummy hash');
ok(await verifyPassword('Café au lait 2026', await hashPassword('Café au lait 2026')), 'the same word typed with a combined or a separate accent is the same password');
ok(checkPassword('short') && checkPassword('password123') && checkPassword('aaaaaaaaaaaa') && checkPassword('x'.repeat(200)) && checkPassword(undefined) && checkPassword('pat.lee@example.com', 'pat.lee@example.com') && checkPassword('patlee-2026!', 'patlee@example.com'), 'too short, too common, one repeated character, too long, missing, or built from the email address: all refused with a sentence');
ok(checkPassword('correct horse battery', 'pat@example.com') === '' && checkPassword('johnsmith2026!') === '', 'a long plain phrase is accepted (no rule about symbols or capital letters)');

// ---- a pretend Worker
const { raw: sql, d1 } = makeDb();
const env = { DB: d1, ADMIN_EMAILS: 'boss@lawdb.test', DEV_ECHO_LINK: '1', SITE_ORIGIN: 'https://lawdb.test' };
const sent = [];
const exec = (p) => sent.push(p);
const call = async (fn, body, { ip = '203.0.113.9', cookie = '' } = {}) => {
  const request = new Request('https://lawdb.test/api/auth/x', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  try {
    const res = await fn({ request, env, url: new URL(request.url), exec });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') || '' };
  } catch (err) { return { status: err.status || 500, data: { error: err.message }, cookie: '' }; }
};
const tokenOf = (r) => (r.data.dev_link || '').split('#token=')[1];
const audits = (action) => sql.prepare('SELECT * FROM audit_log WHERE action = ?').all(action);
const user = (email) => sql.prepare('SELECT * FROM users WHERE email = ?').get(email);
const PW = 'correct horse battery';

// ---- creating an account
let r = await call(auth.register, { email: 'pat@example.com', password: 'short' });
ok(r.status === 422 && /at least 10/.test(r.data.error) && sql.prepare('SELECT COUNT(*) AS n FROM login_tokens').get().n === 0, 'a weak password is refused with a reason, and nothing is sent');
r = await call(auth.register, { email: 'not-an-email', password: PW });
ok(r.status === 422, 'an address that is not an email is refused');
r = await call(auth.register, { email: 'Pat@Example.com ', password: PW, name: '  Pat   <b>Lee</b> ' });
const link = tokenOf(r);
ok(r.status === 200 && /^[0-9a-f]{64}$/.test(link) && !user('pat@example.com'), 'a sign-up sends a link, and there is no account until the link is used');
const stored = sql.prepare('SELECT * FROM login_tokens').get();
ok(stored.email === 'pat@example.com' && stored.signup === 1 && /^pbkdf2-sha256:/.test(stored.pw_hash) && !JSON.stringify(stored).includes(PW) && stored.name === 'Pat b Lee /b', 'the waiting link holds the hash (never the password), the lower-cased address and a cleaned name');
r = await call(auth.login, { email: 'pat@example.com', password: PW });
ok(r.status === 401 && !r.cookie, 'before the address is confirmed, the password does not sign in');

const v = await call(auth.verify, { token: link });
ok(v.status === 200 && v.data.user.role === 'member' && /HttpOnly/i.test(v.cookie) && /SameSite=Lax/i.test(v.cookie), 'using the link creates the account, a plain member, and signs it in');
const u = user('pat@example.com');
ok(/^pbkdf2-sha256:/.test(u.password_hash) && u.password_set_at && u.name === 'Pat b Lee /b' && u.provider === 'email' && u.welcomed_at, 'the account holds the password hash, when it was set, the name and how it was made, and the welcome email went out');
ok((await call(auth.verify, { token: link })).status === 400, 'the link works once');

// ---- signing in
r = await call(auth.login, { email: 'pat@example.com', password: PW });
ok(r.status === 200 && r.data.user.email === 'pat@example.com' && /HttpOnly/i.test(r.cookie) && /lawdb_session=[0-9a-f]{64}/.test(r.cookie), 'the right email and password sign in');
r = await call(auth.login, { email: ' PAT@example.com', password: PW });
ok(r.status === 200, 'the address is not case sensitive');
const wrong = await call(auth.login, { email: 'pat@example.com', password: 'not the password' });
const unknown = await call(auth.login, { email: 'nobody@example.com', password: PW });
ok(wrong.status === 401 && unknown.status === 401 && wrong.data.error === unknown.data.error && !wrong.cookie && !unknown.cookie, 'a wrong password and an unknown address get the same answer');
sql.prepare("INSERT INTO users (email, provider) VALUES ('gina@example.com', 'google')").run();
const googleOnly = await call(auth.login, { email: 'gina@example.com', password: PW });
ok(googleOnly.status === 401 && googleOnly.data.error === wrong.data.error, 'an address that only uses Google gets the same answer too, and it points to Google');
ok(/Google or LinkedIn/.test(wrong.data.error) && !/exist|registered|no account/i.test(wrong.data.error), 'and the answer says nothing about whether the address has an account');
ok((await call(auth.login, { email: 'pat@example.com', password: '' })).status === 401 && (await call(auth.login, { email: 'pat@example.com' })).status === 401 && (await call(auth.login, { email: 5, password: 5 })).status === 401, 'an empty or missing password is the same refusal');
sql.prepare("UPDATE users SET disabled = 1 WHERE email = 'pat@example.com'").run();
ok((await call(auth.login, { email: 'pat@example.com', password: PW })).status === 401, 'a disabled account cannot sign in');
sql.prepare("UPDATE users SET disabled = 0 WHERE email = 'pat@example.com'").run();

// ---- guessing
for (let i = 0; i < 5; i++) await call(auth.login, { email: 'target@example.com', password: `wrong guess ${i}` }, { ip: '198.51.100.1' });
r = await call(auth.login, { email: 'target@example.com', password: 'wrong guess 9' }, { ip: '198.51.100.2' });
ok(r.status === 401, 'a few wrong tries are just refused');
await call(auth.register, { email: 'target@example.com', password: PW }, { ip: '198.51.100.3' });
const t = await call(auth.verify, { token: tokenOf(await call(auth.register, { email: 'target@example.com', password: PW }, { ip: '198.51.100.4' })) });
ok(t.status === 200, 'a second account for the test');
sql.prepare("DELETE FROM login_attempts").run();
for (let i = 0; i < 8; i++) await call(auth.login, { email: 'target@example.com', password: `wrong guess ${i}` }, { ip: `198.51.100.${10 + i}` });
r = await call(auth.login, { email: 'target@example.com', password: PW }, { ip: '198.51.100.99' });
ok(r.status === 429 && /15 minutes/.test(r.data.error) && !r.cookie, 'after 8 wrong tries on one address in 15 minutes, even the right password waits (from any visitor)');
ok(audits('login.throttled').length >= 1, 'and that is written to the activity log');
r = await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '198.51.100.98' });
ok(r.status === 200, 'another address is not affected');
sql.prepare("UPDATE login_attempts SET created_at = datetime('now', '-16 minutes')").run();
ok((await call(auth.login, { email: 'target@example.com', password: PW }, { ip: '198.51.100.97' })).status === 200, 'after 15 minutes the address works again');
sql.prepare("DELETE FROM login_attempts").run();
for (let i = 0; i < 30; i++) await call(auth.login, { email: `guess${i}@example.com`, password: 'wrong guess' }, { ip: '192.0.2.50' });
ok((await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.50' })).status === 429 && (await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.51' })).status === 200, 'one visitor trying 30 wrong passwords over many addresses is stopped, and only that visitor');
const tries = sql.prepare('SELECT key_hash FROM login_attempts').all();
ok(tries.length >= 30 && tries.every((x) => /^[0-9a-f]{64}$/.test(x.key_hash)), 'the tries are kept only as hashes, never as an address');
sql.prepare('DELETE FROM login_attempts').run();
const patKey = await sha256Hex('em:pat@example.com');
await call(auth.login, { email: 'pat@example.com', password: 'wrong' }, { ip: '192.0.2.60' });
const before = sql.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE kind = 'email' AND key_hash = ?").get(patKey).n;
await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.60' });
ok(before === 1 && sql.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE kind = 'email' AND key_hash = ?").get(patKey).n === 0, 'a good sign-in clears the wrong tries for that address');

// ---- forgot the password: the same steps as signing up
sql.prepare("DELETE FROM login_tokens").run();
await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.70' });   // two other devices are signed in
await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.70' });
const sessionsBefore = sql.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(user('pat@example.com').id).n;
const NEW = 'a brand new passphrase';
r = await call(auth.register, { email: 'pat@example.com', password: NEW }, { ip: '192.0.2.71' });
ok(r.status === 200 && tokenOf(r) && sql.prepare('SELECT signup FROM login_tokens').get().signup === 0, 'asking for a new password for an address that has an account sends a link, and the answer is the same as for a new address');
ok((await call(auth.login, { email: 'pat@example.com', password: NEW }, { ip: '192.0.2.72' })).status === 401 && (await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.72' })).status === 200, 'until the link is used the old password still works and the new one does not');
const reset = await call(auth.verify, { token: tokenOf(r) });
ok(reset.status === 200 && (await call(auth.login, { email: 'pat@example.com', password: NEW }, { ip: '192.0.2.73' })).status === 200 && (await call(auth.login, { email: 'pat@example.com', password: PW }, { ip: '192.0.2.73' })).status === 401, 'using the link sets the new password, and the old one stops working');
ok(sessionsBefore >= 2 && sql.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(user('pat@example.com').id).n === 2, 'every other device is signed out when the password changes (the two earlier sessions are gone; the one from the link and the one from the sign-in just above remain)');
const name1 = user('pat@example.com').name;
r = await call(auth.register, { email: 'pat@example.com', password: NEW + ' again', name: 'Someone Else' }, { ip: '192.0.2.74' });
await call(auth.verify, { token: tokenOf(r) });
ok(user('pat@example.com').name === name1, 'a reset does not rename the person');

// ---- Google, LinkedIn, the emailed link and the admins keep working
r = await call(auth.register, { email: 'gina@example.com', password: PW }, { ip: '192.0.2.80' });
await call(auth.verify, { token: tokenOf(r) });
ok((await call(auth.login, { email: 'gina@example.com', password: PW }, { ip: '192.0.2.81' })).status === 200 && user('gina@example.com').provider === 'google', 'a person who first came through Google can add a password: same account, still marked as made with Google');
r = await call(auth.requestLink, { email: 'pat@example.com' }, { ip: '192.0.2.90' });
ok(r.status === 200 && tokenOf(r) && (await call(auth.verify, { token: tokenOf(r) })).status === 200 && /^pbkdf2-sha256:/.test(user('pat@example.com').password_hash), 'the emailed sign-in link still works for a person with a password, and leaves the password as it is');
r = await call(auth.requestLink, { email: 'stranger@example.com' }, { ip: '192.0.2.91' });
ok(r.status === 200 && !tokenOf(r), 'asking for a sign-in link with an address that has no account still sends nothing');
r = await call(auth.requestLink, { email: 'stranger@example.com', signup: true }, { ip: '192.0.2.92' });
const linkOnly = await call(auth.verify, { token: tokenOf(r) });
ok(linkOnly.status === 200 && user('stranger@example.com') && user('stranger@example.com').password_hash === null, 'the old one-form sign-up by emailed link is unchanged: an account with no password');
r = await call(auth.register, { email: 'boss@lawdb.test', password: PW }, { ip: '192.0.2.95' });
ok(r.status === 200 && tokenOf(r) && sql.prepare("SELECT pw_hash FROM login_tokens WHERE email = 'boss@lawdb.test'").get().pw_hash === null, 'an admin address asking for a password is sent an ordinary sign-in link with no password in it');
const bossVerify = await call(auth.verify, { token: tokenOf(r) });
ok(bossVerify.status === 200 && bossVerify.data.user.role === 'admin' && user('boss@lawdb.test').password_hash === null, 'and the admin still has no password');
ok((await call(auth.login, { email: 'boss@lawdb.test', password: PW }, { ip: '192.0.2.96' })).status === 401, 'an admin cannot sign in with a password, even by planting one in the database');
sql.prepare("UPDATE users SET password_hash = ? WHERE email = 'boss@lawdb.test'").run(await hashPassword(PW));
ok((await call(auth.login, { email: 'boss@lawdb.test', password: PW }, { ip: '192.0.2.96' })).status === 401, 'not even with a hash in the database: the admins use the emailed link, Google or LinkedIn');
sql.prepare("UPDATE users SET disabled = 1 WHERE email = 'stranger@example.com'").run();
r = await call(auth.register, { email: 'stranger@example.com', password: PW }, { ip: '192.0.2.97' });
ok(r.status === 200 && !tokenOf(r), 'a disabled account gets no email, and the same answer');

// ---- limits on emails
sql.prepare('DELETE FROM login_tokens').run();
let sentCount = 0;
for (let i = 0; i < 14; i++) if (tokenOf(await call(auth.register, { email: `flood${i}@example.com`, password: PW }, { ip: '192.0.2.200' }))) sentCount++;
ok(sentCount === 6, `one visitor can start 6 new accounts an hour (started ${sentCount})`);
let again = 0;
for (let i = 0; i < 5; i++) if (tokenOf(await call(auth.register, { email: 'pat@example.com', password: `${NEW} ${i}` }, { ip: '192.0.2.201' }))) again++;
ok(again === 3, `and 3 emails to one address in 15 minutes, so a stranger cannot fill someone's inbox (sent ${again})`);
sql.prepare('DELETE FROM login_tokens').run();
let known = 0;
for (let i = 0; i < 14; i++) { sql.prepare('INSERT OR IGNORE INTO users (email) VALUES (?)').run(`known${i}@example.com`); if (tokenOf(await call(auth.register, { email: `known${i}@example.com`, password: PW }, { ip: '192.0.2.202' }))) known++; }
ok(known === 10, `one visitor can ask for at most 10 sign-up or reset emails an hour, whoever the addresses are (asked 14, sent ${known})`);
ok(audits('signup.throttled').length >= 2, 'a limit that was hit leaves a trace in the activity log');
sql.prepare('DELETE FROM login_tokens').run();
const bigDay = sql.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, signup, ip_hash) VALUES (?, 'a@b.co', datetime('now','+15 minutes'), 1, 'x')");
for (let i = 0; i < 150; i++) bigDay.run(`t${i}`);
ok(!tokenOf(await call(auth.register, { email: 'late@example.com', password: PW }, { ip: '192.0.2.210' })), 'after 150 new sign-ups in a day no more are started (Brevo sends 300 emails a day)');

// ---- the email, the pages and the words
const mail = confirmEmail('https://lawdb.ca/admin/verify.html#token=abc');
const mail2 = confirmEmail('https://lawdb.ca/admin/verify.html#token=abc', { existing: true });
ok(/confirm/i.test(mail.subject) && mail.text.includes('#token=abc') && mail.html.includes('href="https://lawdb.ca/admin/verify.html#token=abc"') && /do not open/i.test(mail.text) && /15 minutes/.test(mail.text), 'the confirmation email has the link, says it lasts 15 minutes and tells someone who did not ask not to open it');
ok(/new password/i.test(mail2.subject) && /new password/.test(mail2.text) && mail2.subject !== mail.subject, 'and it says "new password" when the address already has an account');
const route = read('src/worker.js');
ok(/route\('POST', '\/api\/auth\/register', auth\.register\)/.test(route) && /route\('POST', '\/api\/auth\/login', auth\.login\)/.test(route), 'the two routes are in the Worker');
const sqlText = read('migrations/0055_password_sign_in.sql');
ok(/password_hash/.test(sqlText) && !/DEFAULT\s+'[^']{4,}'/.test(sqlText.replace(/datetime\('now'\)/g, '')) && /login_attempts/.test(sqlText), 'the migration adds the password hash and the table of wrong tries, and no password');
const accountJs = read('account/account.js');
ok(/\/api\/auth\/register/.test(accountJs) && /\/api\/auth\/login/.test(accountJs) && /type: 'password'/.test(accountJs) && /pwBox\('password', 'new-password'/.test(accountJs) && /pwBox\('password', 'current-password'/.test(accountJs) && /autocomplete: auto/.test(accountJs), 'the sign-in screen has the password boxes, marked so a browser or a password manager offers to fill and save them');
ok(/const post = async \(path, body\)/.test(accountJs) && /await post\('\/api\/auth\/register'/.test(accountJs) && /await post\('\/api\/auth\/login'/.test(accountJs) && /We could not reach LawDB/.test(accountJs) && !/await api\('POST', '\/api\/auth\/(register|login|request-link)'/.test(accountJs), 'a dropped connection on the sign-in card is tried once more, then explained in plain words (not "Load failed"); an answer from the server is never retried');
ok(!/No password to remember or lose/.test(accountJs + read('account/index.html') + read('account/welcome.html')), 'no page still says there is no password');
const policy = read('privacy-policy.html');
ok(/password/i.test(policy) && /hash/i.test(policy), 'the privacy policy says a password is kept only as a hash');
ok(/test-password-auth\.mjs/.test(read('package.json')), 'this test is part of npm run check');
ok(/0055/.test(read('docs/ARCHITECTURE.md')) && /password/i.test(read('docs/ARCHITECTURE.md')), 'the docs say how passwords work');

console.error = quiet;
console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
