-- The experience a job asks for, read from its text when the job is saved ("3–6 years", "8+ years", "Entry level"; NULL when the posting does not say). A list of jobs shows it as a chip
-- without loading every job's whole text (found jobs now keep the whole posting: src/lib/jobs-found.js).
ALTER TABLE firm_jobs ADD COLUMN experience TEXT;
