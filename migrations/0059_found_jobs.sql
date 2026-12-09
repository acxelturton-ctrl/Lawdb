-- Jobs found on law firms' own websites (src/lib/jobs-found.js, src/lib/jobs-finder.js), so the Jobs board is not empty while firms learn they can post their own.
--   firm_jobs.source   'firm' (the firm posted it from its dashboard, the limits of src/lib/plans.js apply) or 'found' (the finder read it on the firm's own site: it does not count toward the
--                      firm's limits, its apply link is the firm's own posting, and it fades out by itself when the firm's site stops showing it)
--   job_scans          when each firm's website was last looked at and what was there, so the finder takes the firms in turn, a few every five minutes, and looks again after a week
--                      (status: ok = a careers page was read, none = no careers page, blocked = robots.txt said no, error = the site did not answer)
ALTER TABLE firm_jobs ADD COLUMN source TEXT NOT NULL DEFAULT 'firm' CHECK (source IN ('firm', 'found'));
CREATE INDEX idx_jobs_apply ON firm_jobs (apply_url);
CREATE TABLE job_scans (
  firm_slug   TEXT PRIMARY KEY REFERENCES firms (slug) ON DELETE CASCADE,
  checked_at  TEXT NOT NULL,
  status      TEXT NOT NULL,
  careers_url TEXT,
  found       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_job_scans_due ON job_scans (checked_at);
