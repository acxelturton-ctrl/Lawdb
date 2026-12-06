// Passwords for members who sign up or sign in with an email address (src/routes/auth.js). What is kept is never the password: it is a PBKDF2-SHA256 hash with a random salt.
// Cloudflare Workers allow at most 100,000 PBKDF2 iterations, so that is what is used; the iteration count is part of what is stored, so a stronger setting can be added later and old
// passwords are still checked with the setting they were made with.
export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 128;
const ITERATIONS = 100_000;

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

// "pbkdf2-sha256:100000:<salt hex>:<hash hex>"
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256:${ITERATIONS}:${hex(salt)}:${hex(await derive(password, salt, ITERATIONS))}`;
}

// Compares every byte even when the first one differs, so the time taken does not tell how much of a guess was right.
export async function verifyPassword(password, stored) {
  const m = /^pbkdf2-sha256:(\d{4,7}):([0-9a-f]{32}):([0-9a-f]{64})$/.exec(String(stored || ''));
  if (!m || typeof password !== 'string' || password.length > MAX_PASSWORD) return false;
  const want = unhex(m[3]);
  const got = await derive(password, unhex(m[2]), Math.min(Number(m[1]), ITERATIONS));
  let diff = want.length ^ got.length;
  for (let i = 0; i < want.length; i++) diff |= want[i] ^ (got[i] ?? 0);
  return diff === 0;
}

// A hash of a password nobody has, to check against when the address is unknown: a wrong address takes as long to answer as a wrong password.
export const DUMMY_HASH = 'pbkdf2-sha256:100000:00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000';

// The passwords people choose most. Every one is at least ten characters, because shorter ones are refused anyway.
const COMMON = new Set(['password123', 'password1234', 'password12345', '1234567890', '12345678910', '123456789012', '0123456789', '9876543210', '1111111111', '0000000000', 'qwertyuiop', 'qwerty12345', 'qwerty123456',
  'asdfghjkl1', '1q2w3e4r5t', '1qaz2wsx3e', 'iloveyou123', 'iloveyou12', 'letmein1234', 'letmein12345', 'welcome123', 'welcome1234', 'welcome12345', 'admin12345', 'administrator', 'abc1234567', 'abcdefghij',
  'passw0rd123', 'p@ssw0rd123', 'changeme123', 'trustno1234', 'baseball123', 'football123', 'monkey12345', 'dragon12345', 'sunshine123', 'princess123', 'superman123', 'lawdb12345', 'lawdbpassword',
  'lawyer12345', 'lawfirm1234', 'password!23', 'password@123', 'password#123']);

// '' when the password is acceptable, otherwise a sentence that tells the person what to change.
export function checkPassword(password, email = '') {
  if (typeof password !== 'string') return 'Choose a password.';
  const p = password.normalize('NFKC');
  if (p.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (p.length > MAX_PASSWORD) return `Use at most ${MAX_PASSWORD} characters.`;
  const lower = p.toLowerCase();
  const local = String(email).toLowerCase().split('@')[0];
  if (COMMON.has(lower) || /^(.)\1+$/.test(lower) || /^(?:0123456789|1234567890|abcdefghij)/.test(lower) && new Set(lower).size <= 10 && lower.length <= 12) return 'That password is too easy to guess. Choose something longer or less common.';
  if (lower === String(email).toLowerCase() || (local.length >= 4 && lower.includes(local))) return 'Do not use your email address in your password.';
  if (new Set(lower).size < 4) return 'That password is too easy to guess. Choose something longer or less common.';
  return '';
}
