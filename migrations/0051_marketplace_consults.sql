-- LawDB Concierge, layer 2 (src/lib/consult.js): after a firm unlocks an inquiry, the assistant offers the person real consultation times in the firm's name, books the one they
-- pick, reminds them and nudges them (at most twice). Two tables.
--
-- marketplace_consult_times: when a firm takes consultations (one row per firm; the rules are JSON, checked by cleanTimes in consult.js).
-- marketplace_consults: one row per inquiry (the "thread": offered, then booked, then done). The person opens it with the secret in their link. Unlike the quick questions' secret, this one
-- is kept as it is: the reminders and nudges are sent later by a scheduled job and must carry the same link (it opens only this one booking page: the firm's name, the times, pick, cancel, stop).
-- Nothing personal is kept here: the person's name, email and phone stay in marketplace_leads.details and go when that does (a consult whose person has no details left is closed).
CREATE TABLE marketplace_consult_times (
  firm_slug  TEXT PRIMARY KEY REFERENCES firms (slug) ON DELETE CASCADE,
  settings   TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE marketplace_consults (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id      INTEGER NOT NULL UNIQUE REFERENCES marketplace_leads (id) ON DELETE CASCADE,   -- one thread per inquiry
  firm_slug    TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,                                 -- the secret in the person's link (48 hex characters)
  lang         TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fr')),
  status       TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'booked', 'cancelled', 'completed', 'no_show', 'closed')),
  offered_by   TEXT NOT NULL DEFAULT 'firm' CHECK (offered_by IN ('firm', 'auto')),
  offered_at   TEXT NOT NULL DEFAULT (datetime('now')),              -- when the times were last offered (the nudges count from here)
  slot_start   TEXT,                                                 -- UTC, 'YYYY-MM-DD HH:MM:SS' like every other time here
  slot_end     TEXT,
  tz           TEXT,                                                 -- the firm's time zone when it was booked
  kind         TEXT,                                                 -- phone, video or office, and where, as they were when it was booked
  place        TEXT,
  link         TEXT,
  booked_at    TEXT,
  offers       INTEGER NOT NULL DEFAULT 1,                           -- how many times the FIRM sent the times (3 at most: the person is never mailed more than that on a firm's say)
  changes      INTEGER NOT NULL DEFAULT 0,                           -- how often the person moved a booked time (3 at most)
  missed       INTEGER NOT NULL DEFAULT 0,                           -- no-shows (the person is invited once more after the first)
  nudges       INTEGER NOT NULL DEFAULT 0,                           -- 0, 1 or 2: never more
  last_nudge_at TEXT,
  reminded24   INTEGER NOT NULL DEFAULT 0,
  reminded2    INTEGER NOT NULL DEFAULT 0,
  stopped      INTEGER NOT NULL DEFAULT 0,                           -- the person chose "stop these emails"
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_mpc_firm ON marketplace_consults (firm_slug, status, slot_start);
CREATE INDEX idx_mpc_due ON marketplace_consults (status, offered_at);
-- a firm cannot be booked twice for the same minute, whatever happens at the same moment
CREATE UNIQUE INDEX uq_mpc_slot ON marketplace_consults (firm_slug, slot_start) WHERE status = 'booked';
