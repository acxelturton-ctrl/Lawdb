-- The free trial of Featured is now 7 days (it was 30): src/lib/plans.js TRIAL_DAYS, decided by the owner on 5 December 2026.
-- The two trials already running were started under the old length; the owner asked for them to follow the new one too.
-- Only a trial that is still running and would end later than 7 days after it started is shortened (a trial the admin lengthened by hand for any other firm is not touched).
UPDATE firm_trials
   SET ends_at = datetime(started_at, '+7 days')
 WHERE status = 'active'
   AND firm_slug IN ('nutakor-law-ottawa', 'goodmanhalioua')
   AND ends_at > datetime(started_at, '+7 days');
