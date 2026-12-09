-- Jobs: a firm's open positions (lawyers, articling students, paralegals, clerks, assistants, other staff), shown on the public Jobs board (/jobs), on each job's own page
-- (/jobs/<title>-<id>, with schema.org JobPosting markup so Google for Jobs can show it) and on a Jobs tab on the firm's own page (/<handle>/jobs, only while it has a live job).
--
--   status       live (shown while expires_at is in the future) | closed (the firm took it down, or it filled) | hidden (an admin took it down; the firm cannot bring it back)
--   expires_at   a posting closes by itself: 30 days for a Basic firm, 60 for a Featured one (src/lib/plans.js); the firm can renew it
--   apply_url / apply_email   how to apply: at least one is given, and the firm's own website or inbox is where applications go (LawDB never collects them)
--   role         lawyer | articling | student | paralegal | clerk | assistant | other
--   employment   full_time | part_time | contract | internship
--   workplace    onsite | hybrid | remote
--   practice     one of the case types the site already uses (traffic, criminal, family ...), optional
--   salary_*     whole dollars, optional; salary_unit is year or hour (Google shows pay when it is given)
-- The city and province are the firm's own (read from the firm when the page is drawn), so a job moves with the firm.
CREATE TABLE firm_jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug   TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  role        TEXT NOT NULL,
  employment  TEXT NOT NULL DEFAULT 'full_time',
  workplace   TEXT NOT NULL DEFAULT 'onsite',
  practice    TEXT,
  description TEXT NOT NULL,
  salary_min  INTEGER,
  salary_max  INTEGER,
  salary_unit TEXT,
  apply_url   TEXT,
  apply_email TEXT,
  status      TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'closed', 'hidden')),
  created_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
  posted_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  closed_at   TEXT
);
CREATE INDEX idx_jobs_firm ON firm_jobs (firm_slug, status);
CREATE INDEX idx_jobs_live ON firm_jobs (status, expires_at);
