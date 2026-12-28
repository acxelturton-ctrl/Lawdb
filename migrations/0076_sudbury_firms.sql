-- Sudbury, checked against the firms' own websites on 28 December 2026.
-- 1. Sudbury had two city pages that competed with each other: Greater Sudbury (9 firms) and Sudbury (Weaver Simmons LLP alone). Weaver Simmons LLP is now listed under
--    Greater Sudbury like the other nine, and /ontario/sudbury/ is forwarded there (src/lib/redirects.js). Its street address stays as the firm writes it.
-- 2. Seven of the ten firms were listed under too few areas of law, or none (Weaver Simmons LLP, with more than 30 lawyers, only under immigration), so a search for a family or
--    criminal lawyer in Sudbury found nobody. The areas below are the ones each firm names on its own website (the page is beside each line).
-- Runs once. A listing whose areas were changed since, or that somebody from the firm manages, is left alone.

UPDATE firms SET city = 'Greater Sudbury', data = json_set(data, '$.city', 'Greater Sudbury'), updated_at = datetime('now') WHERE slug = 'weaver-simmons-llp' AND city = 'Sudbury';

-- https://weaversimmons.com/our-expertise/
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["litigation","employment","business","injury","criminal","family","wills","realestate","immigration"]'), '$.blurb', 'Full-service law firm in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'weaver-simmons-llp' AND json_extract(data, '$.caseTypes') = '["immigration"]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- https://northernlaw.ca/practice-areas/
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["litigation","criminal","employment","family","immigration","injury","wills"]'), '$.blurb', 'Litigation, criminal, family and employment law in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'northern-law-llp' AND json_extract(data, '$.caseTypes') = '["realestate","wills"]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- https://www.fortierlaw.com/services
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["realestate","family","business","wills"]'), '$.blurb', 'Real estate, family, business and estates law in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'fortier-law-firm' AND json_extract(data, '$.caseTypes') = '["realestate","wills"]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- https://berlonilaw.ca/
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["realestate","business","wills"]'), '$.blurb', 'Real estate and business law in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'amanda-berloni-professional-corporation' AND json_extract(data, '$.caseTypes') = '["realestate","wills"]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- https://www.bandb-law.com/practice-areas
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["business","wills","realestate","litigation"]'), '$.tags', json('["Business Law","Wills & Estates","Real Estate","Civil Litigation"]'), '$.blurb', 'Business Law / Wills & Estates in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'b-and-b-law-greater-sudbury' AND json_extract(data, '$.caseTypes') = '[]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- https://gauthierlaw.org/
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["realestate","criminal"]'), '$.tags', json('["Real Estate","Criminal Defence"]'), '$.blurb', 'Real Estate / Criminal Defence in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'jacob-gauthier-professional-corporation-greater-sudbury' AND json_extract(data, '$.caseTypes') = '[]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
-- http://mlalaw.ca/expertise/
UPDATE firms SET data = json_set(data, '$.caseTypes', json('["business","wills","realestate"]'), '$.tags', json('["Business Law","Wills & Estates","Real Estate"]'), '$.blurb', 'Business Law / Wills & Estates in Greater Sudbury. Rated ' || printf('%.1f', rating) || ' from ' || review_count || ' Google reviews.'), updated_at = datetime('now')
WHERE slug = 'mla-law-greater-sudbury' AND json_extract(data, '$.caseTypes') = '[]' AND NOT EXISTS (SELECT 1 FROM firm_members m WHERE m.firm_slug = firms.slug);
