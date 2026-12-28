-- When the admin (or somebody for LawDB) phoned a firm that signed up without booking a setup call, so it leaves the "Firms to call" list. Set for every request of that person.
ALTER TABLE firm_members ADD COLUMN called_at TEXT;
