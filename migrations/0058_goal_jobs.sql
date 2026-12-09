-- The welcome step "What brings you to LawDB?" gets two answers for the Jobs section: 'jobs' (I am looking for a job in law) and 'hiring' (my firm is hiring).
-- SQLite cannot change a CHECK on an existing column, so the column is moved: copy the answers aside, drop the column, add it back with the longer list, copy them back.
-- Nobody loses an answer (the copy runs before the drop), and the order of the columns in the table does not matter to any query (every one names its columns).
ALTER TABLE users ADD COLUMN goal_old TEXT;
UPDATE users SET goal_old = goal;
ALTER TABLE users DROP COLUMN goal;
ALTER TABLE users ADD COLUMN goal TEXT CHECK (goal IS NULL OR goal IN ('find', 'jobs', 'clients', 'hiring', 'staff', 'follow', 'study', 'other'));
UPDATE users SET goal = goal_old;
ALTER TABLE users DROP COLUMN goal_old;
