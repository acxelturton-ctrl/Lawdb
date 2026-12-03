-- LawDB Concierge, layer 1 (src/lib/intake.js): after a person sends an inquiry, an assistant asks a few quick questions (a fixed list per kind of lawyer; the AI only
-- decides which are already answered and writes the lawyer's brief). One row per inquiry. The person opens it with the secret in their link (only its hash is kept).
-- Everything personal in it is cleared when the inquiry is rejected or expires and after the retention period, like the inquiry's own details.
CREATE TABLE marketplace_intake (
  lead_id      INTEGER PRIMARY KEY REFERENCES marketplace_leads (id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,                                 -- sha-256 of the secret in the person's link
  lang         TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fr')),
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  answers      TEXT NOT NULL DEFAULT '[]',                           -- [{ "q": "when", "a": "last March" }] in the order asked ("" = skipped): the person's own words
  facts        TEXT NOT NULL DEFAULT '{}',                           -- what the model read from the words: { read, covered: [question ids], safety, incidentDate, keyDates }
  brief        TEXT,                                                 -- JSON: the one-page brief for the lawyer (written from the answers, never shown to the person)
  safety       TEXT NOT NULL DEFAULT 'none',                         -- none, danger, self_harm, abuse, removal or custody: the admin and the firm see it first
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
