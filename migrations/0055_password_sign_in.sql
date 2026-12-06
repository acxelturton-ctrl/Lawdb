-- Sign-up and sign-in with an email address and a password (src/lib/password.js, register and login in src/routes/auth.js).
-- users.password_hash: PBKDF2-SHA256 with a random salt, stored as "pbkdf2-sha256:<iterations>:<salt hex>:<hash hex>"; never the password. NULL for a person who signs in only with Google, LinkedIn or the emailed link.
-- login_tokens.pw_hash / name: a person who signs up (or asks to reset a password) sends the new password's hash and their name with the request; they are saved on the account only when the
-- emailed confirmation link is used, so nobody can put a password on an address they cannot read, and the account only exists once the address is confirmed.
-- login_attempts: wrong-password tries, counted per address and per visitor (both hashed), so a password cannot be guessed by trying again and again.
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN password_set_at TEXT;
ALTER TABLE login_tokens ADD COLUMN pw_hash TEXT;
ALTER TABLE login_tokens ADD COLUMN name TEXT;

CREATE TABLE login_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('email', 'ip')),
  key_hash   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_login_attempts ON login_attempts (kind, key_hash, created_at);
