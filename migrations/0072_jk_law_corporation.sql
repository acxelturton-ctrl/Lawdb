-- JK Law Corporation, Surrey (26 December 2026): the firm wrote in that it practises family law and immigration and refugee law, not real estate, and gave its current postal code and
-- hours. Checked against its own website the same day (https://jklawcorp.ca/services/ and https://jklawcorp.ca/contact/). Its new description comes with db/about-updates.sql.
-- Runs only while the listing still has the old category, so a later change by the firm or the admin is kept.
UPDATE firms SET
  data = json_set(data,
    '$.tags', json('["Family Law","Immigration"]'),
    '$.caseTypes', json('["family","immigration"]'),
    '$.address', '9686 137 St Unit 809, Surrey, BC V3T 0X6',
    '$.dirUrl', 'https://www.google.com/maps/dir/?api=1&destination=9686+137+St+Unit+809%2C+Surrey%2C+BC+V3T+0X6',
    '$.blurb', replace(json_extract(data, '$.blurb'), 'Real Estate in Surrey', 'Family Law / Immigration in Surrey')),
  hours = COALESCE(hours, '{"1":[["09:00","17:00"]],"2":[["09:00","17:00"]],"3":[["09:00","17:00"]],"4":[["09:00","17:00"]],"5":[["09:00","17:00"]]}'),
  updated_at = datetime('now')
WHERE slug = 'jk-law-corporation-surrey' AND json_extract(data, '$.caseTypes') = '["realestate"]';
