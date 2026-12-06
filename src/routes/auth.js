import { json, readJson, isEmail, NO_STORE, HttpError } from '../lib/http.js';
import { randomToken, sha256Hex } from '../lib/crypto.js';
import { adminEmails, createSession, destroySession, getUser } from '../lib/auth.js';
import { sendLoginEmail, sendConfirmEmail } from '../lib/email.js';
import { hashPassword, verifyPassword, checkPassword, DUMMY_HASH, MAX_PASSWORD } from '../lib/password.js';
import { providersConfigured, startOAuth, finishOAuth, welcomeOnce } from '../lib/oauth.js';
import { audit } from '../lib/audit.js';

const MAX_LINKS_PER_15_MIN = 3;
const MAX_SIGNUPS_PER_IP_HOUR = 6;
const MAX_SIGNUPS_PER_DAY = 150; // Brevo's free plan sends 300 emails a day; keep room for sign-ins and notices
const MAX_CONFIRMATIONS_PER_IP_HOUR = 10; // sign-up and "forgot password" emails one visitor can ask for in an hour
const MAX_WRONG_PASSWORDS_PER_EMAIL = 8; // wrong tries on one address in 15 minutes, then it waits (the emailed link still works)
const MAX_WRONG_PASSWORDS_PER_IP = 30;   // wrong tries from one visitor in 15 minutes, over all addresses

// The limits on emails sent to addresses that may not be ours to write to. Returns true (and leaves a trace in the audit log) when this request must be dropped quietly.
async function limitReached(env, email, known, ipHash, { perIpHour = 0 } = {}) {
  // Firm owners may create an account from the same form (signup: true). Strangers can then
  // trigger emails from our domain, so brand-new addresses are limited per requester and per day.
  if (!known) {
    const [byIp, today] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE signup = 1 AND ip_hash = ? AND created_at > datetime('now','-1 hour')").bind(ipHash).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE signup = 1 AND created_at > datetime('now','-1 day')").first(),
    ]);
    if (byIp.n >= MAX_SIGNUPS_PER_IP_HOUR || today.n >= MAX_SIGNUPS_PER_DAY) {
      await audit(env, null, 'signup.throttled', 'email', email, { fromThisAddressLastHour: byIp.n, allLastDay: today.n });
      return true;
    }
  }
  if (perIpHour) {
    const all = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE ip_hash = ? AND created_at > datetime('now','-1 hour')").bind(ipHash).first();
    if (all.n >= perIpHour) {
      await audit(env, null, 'signup.throttled', 'email', email, { emailsFromThisVisitorLastHour: all.n });
      return true;
    }
  }
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > datetime('now','-15 minutes')").bind(email).first();
  if (recent.n >= MAX_LINKS_PER_15_MIN) {
    // Same response as success (no leak), but leave a trace so a silent limit is never a mystery.
    await audit(env, null, 'login.throttled', 'email', email, { linksInLast15Min: recent.n });
    return true;
  }
  return false;
}

// Saves a one-time link and emails it. `pwHash` and `name` (a sign-up or a password reset) ride with the link and are applied only when it is used.
// Returns the link in local development (DEV_ECHO_LINK), where nothing is emailed.
async function issueLink({ env, url, exec }, { email, signup, ipHash, pwHash = null, name = null, existing = false }) {
  const token = randomToken();
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, signup, ip_hash, pw_hash, name) VALUES (?, ?, datetime('now','+15 minutes'), ?, ?, ?, ?)")
    .bind(await sha256Hex(token), email, signup ? 1 : 0, ipHash, pwHash, name)
    .run();

  // The token rides in the URL fragment: it is never sent to servers, logs or referrers.
  const origin = env.DEV_ECHO_LINK === '1' ? url.origin : env.SITE_ORIGIN || url.origin;
  const link = `${origin}/admin/verify.html#token=${token}`;

  // Local development only: hand the link back instead of emailing it.
  if (env.DEV_ECHO_LINK === '1') return link;

  // Send in the background so response timing does not reveal whether the email exists.
  // A failure is written to the audit log (shown on the Activity tab) so it is never silent.
  exec(
    (pwHash ? sendConfirmEmail(env, email, link, { existing }) : sendLoginEmail(env, email, link)).catch((err) => {
      console.error('login email failed', err);
      return audit(env, null, 'login.email_failed', 'email', email, { error: String(err.message || err).slice(0, 300) });
    })
  );
  return null;
}

const ipHashOf = (request) => sha256Hex('ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '');

// Always answers { ok: true } so the response never reveals which emails are registered.
export async function requestLink(ctx) {
  const { request, env } = ctx;
  const body = await readJson(request, 2000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) throw new HttpError(422, 'A valid email is required');

  // Known users (and configured admins) get a link.
  const known = adminEmails(env).has(email) || (await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND disabled = 0').bind(email).first());
  const signup = body.signup === true;
  if (!known && !signup) return json({ ok: true }, 200, NO_STORE);
  const ipHash = await ipHashOf(request);
  if (await limitReached(env, email, !!known, ipHash)) return json({ ok: true }, 200, NO_STORE);
  const dev = await issueLink(ctx, { email, signup, ipHash });
  return json(dev ? { ok: true, dev_link: dev } : { ok: true }, 200, NO_STORE);
}

// Creating an account with an email address and a password, or choosing a new one after forgetting it. The password is checked and hashed now but only saved on the account when the
// emailed link is used: nobody can put a password on an address they cannot read, and an account only exists for an address that was confirmed. Answers { ok: true } whatever the
// address is, so it never tells whether someone already has an account.
export async function register(ctx) {
  const { request, env } = ctx;
  const body = await readJson(request, 2000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) throw new HttpError(422, 'Enter a valid email address.');
  const bad = checkPassword(body.password, email);
  if (bad) throw new HttpError(422, bad);

  const admin = adminEmails(env).has(email);
  const user = await env.DB.prepare('SELECT id, disabled FROM users WHERE email = ?').bind(email).first();
  if (user?.disabled) return json({ ok: true }, 200, NO_STORE);
  const ipHash = await ipHashOf(request);
  if (await limitReached(env, email, !!user || admin, ipHash, { perIpHour: MAX_CONFIRMATIONS_PER_IP_HOUR })) return json({ ok: true }, 200, NO_STORE);
  // The people who run the site keep signing in with the emailed link (and Google or LinkedIn): a password is one more way to lose the keys.
  const dev = await issueLink(ctx, { email, signup: !user, ipHash, pwHash: admin ? null : await hashPassword(body.password), name: cleanName(body.name) || null, existing: !!user });
  return json(dev ? { ok: true, dev_link: dev } : { ok: true }, 200, NO_STORE);
}

// Signing in with an email address and a password. One answer for a wrong password, an unknown address, an address that only uses Google, and an admin: nothing here says which it was.
export async function login({ request, env }) {
  const body = await readJson(request, 2000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const wrong = () => new HttpError(401, 'That email and password do not match. If you signed up with Google or LinkedIn, use that button, or ask for an emailed sign-in link.');
  if (!isEmail(email) || !password || password.length > MAX_PASSWORD) throw wrong();

  const [emailKey, ipKey] = await Promise.all([sha256Hex('em:' + email), ipHashOf(request)]);
  const tries = async (kind, key) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE kind = ? AND key_hash = ? AND created_at > datetime('now','-15 minutes')").bind(kind, key).first()).n;
  const [byEmail, byIp] = await Promise.all([tries('email', emailKey), tries('ip', ipKey)]);
  if (byEmail >= MAX_WRONG_PASSWORDS_PER_EMAIL || byIp >= MAX_WRONG_PASSWORDS_PER_IP) throw new HttpError(429, 'Too many tries. Wait 15 minutes, or use the emailed sign-in link.');

  const user = await env.DB.prepare('SELECT id, email, role, disabled, password_hash FROM users WHERE email = ?').bind(email).first();
  // Always do the same work, so a wrong address takes as long to answer as a wrong password.
  const matches = await verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.password_hash || user.disabled || adminEmails(env).has(email) || !matches) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM login_attempts WHERE created_at < datetime('now','-1 day')"),
      env.DB.prepare("INSERT INTO login_attempts (kind, key_hash) VALUES ('email', ?)").bind(emailKey),
      env.DB.prepare("INSERT INTO login_attempts (kind, key_hash) VALUES ('ip', ?)").bind(ipKey),
    ]);
    if (byEmail + 1 === MAX_WRONG_PASSWORDS_PER_EMAIL) await audit(env, null, 'login.throttled', 'email', email, { wrongPasswordsInLast15Min: byEmail + 1 });
    throw wrong();
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE kind = 'email' AND key_hash = ?").bind(emailKey),
    env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id),
  ]);
  const cookie = await createSession(env, request, user.id);
  await audit(env, user, 'login', 'user', user.id, { method: 'password' });
  return json({ ok: true, user: { email: user.email, role: user.role } }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// Called by the verify page after the visitor clicks the link (POST, so mail scanners that
// pre-fetch links cannot burn the one-time token).
export async function verify({ request, env, url, exec }) {
  const body = await readJson(request, 2000);
  const token = typeof body.token === 'string' ? body.token : '';
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(400, 'This sign-in link is invalid or has expired.');

  // Atomic single use: only one request can flip used_at from NULL.
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now') RETURNING email, signup, pw_hash, name"
  )
    .bind(await sha256Hex(token))
    .first();
  if (!row) throw new HttpError(400, 'This sign-in link is invalid or has expired.');

  const email = row.email.toLowerCase();
  const isAdmin = adminEmails(env).has(email);
  let user = await env.DB.prepare('SELECT id, email, role, disabled FROM users WHERE email = ?').bind(email).first();
  if (!user && !isAdmin && !row.signup) throw new HttpError(400, 'This sign-in link is invalid or has expired.');
  if (user?.disabled) throw new HttpError(403, 'This account is disabled.');

  if (!user) {
    user = await env.DB.prepare("INSERT INTO users (email, role, provider) VALUES (?, ?, 'email') RETURNING id, email, role").bind(email, isAdmin ? 'admin' : 'member').first();
  } else if (isAdmin && user.role !== 'admin') {
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(user.id).run();
    user.role = 'admin';
  } else if (!isAdmin && user.role === 'admin') {
    await env.DB.prepare("UPDATE users SET role = 'member' WHERE id = ?").bind(user.id).run(); // taken off ADMIN_EMAILS
    user.role = 'member';
  }
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
  // A sign-up or a password reset: the address is now confirmed, so the password chosen with the request is saved, and every other device is signed out
  // (a password chosen after a scare must not leave an old session open).
  const setPassword = !!row.pw_hash && !isAdmin;
  if (setPassword) {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash = ?, password_set_at = datetime('now'), name = COALESCE(NULLIF(name, ''), ?) WHERE id = ?").bind(row.pw_hash, row.name || null, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare("DELETE FROM login_attempts WHERE kind = 'email' AND key_hash = ?").bind(await sha256Hex('em:' + email)),
    ]);
  }
  await welcomeOnce(env, exec, env.DEV_ECHO_LINK === '1' ? url.origin : env.SITE_ORIGIN || url.origin, user, row.name || '');

  const cookie = await createSession(env, request, user.id);
  await audit(env, user, 'login', 'user', user.id, setPassword ? { method: 'email link', passwordSet: true } : undefined);
  return json({ ok: true, user: { email: user.email, role: user.role } }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

export const providers = ({ env }) => json(providersConfigured(env), 200, NO_STORE);
export const oauthStart = (key) => ({ request, env, url }) => startOAuth(env, request, url, key);
export const oauthCallback = (key) => ({ request, env, url, exec }) => finishOAuth(env, request, url, exec, key);

export async function logout({ request, env }) {
  const user = await getUser(env, request);
  const cookie = await destroySession(env, request);
  if (user) await audit(env, user, 'logout', 'user', user.id);
  return json({ ok: true }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// "Sign out everywhere": ends every session this person has, on every device.
export async function logoutAll({ request, env }) {
  const user = await getUser(env, request);
  if (user) {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    await audit(env, user, 'logout.all', 'user', user.id);
  }
  return json({ ok: true }, 200, { ...NO_STORE, 'set-cookie': await destroySession(env, request) });
}

export async function me({ request, env }) {
  const user = await getUser(env, request);
  return json({ user: user ? { email: user.email, role: user.role } : null }, 200, NO_STORE);
}
