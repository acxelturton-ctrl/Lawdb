-- Amer Ali Law (the owner's request, 7 December 2026): the page address loses "-ottawa" (amer-ali-law-ottawa -> amer-ali-law; the public handle, lawdb.ca/ameralilaw, stays the same),
-- the website is https://ameralilaw.com (the site now answers on the address without "www"), and the Google rating is what Google shows: 5.0 from 413 reviews (it was 5.0 from 388).
-- It does what PUT /api/admin/firms/:slug/slug does (src/lib/firm-slug.js): every table that keeps the firm's slug moves, the old address becomes a permanent redirect (firm_redirects, so the
-- deploy never adds the old slug again and old links keep working). It never depends on the migration running as one transaction: the firm is first copied under the new address (a marker in its
-- data says where it came from), so every foreign key is satisfied after every statement; a half-run can be run again; and where the firm is not there (a fresh database) or another firm already
-- has the new address, no statement does anything.
INSERT INTO firms (slug, name, city, province, region, featured, rating, review_count, lat, lng, data, hours, updated_at, page_mode, about, status, created_by, enquiry_email, handle)
SELECT 'amer-ali-law', name, city, province, region, featured, 5, 413, lat, lng, json_set(data, '$.slug', 'amer-ali-law', '$.website', 'https://ameralilaw.com', '$.rating', 5, '$.count', 413, '$._renamedFrom', 'amer-ali-law-ottawa'), hours, datetime('now'), page_mode, about, status, created_by, enquiry_email, NULL
FROM firms WHERE slug = 'amer-ali-law-ottawa' AND NOT EXISTS (SELECT 1 FROM firms WHERE slug = 'amer-ali-law');
UPDATE firm_members SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_images SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_feeds SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_posts SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_subscriptions SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE follows SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_ratings SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_invites SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_stats_daily SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_trials SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_verifications SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE leads SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE outreach SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE lawyer_photos SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_firms SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_leads SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_ledger SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_reports SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_alerts SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_consult_times SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_consults SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE lawyer_subscriptions SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE lawyer_pay_links SET firm_slug = 'amer-ali-law' WHERE firm_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_locations SET location_slug = 'amer-ali-law' WHERE location_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_locations SET main_slug = 'amer-ali-law' WHERE main_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE marketplace_leads SET source_firm = 'amer-ali-law' WHERE source_firm = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firm_redirects SET new_slug = 'amer-ali-law' WHERE new_slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
INSERT OR IGNORE INTO firm_redirects (old_slug, new_slug) SELECT 'amer-ali-law-ottawa', 'amer-ali-law' WHERE json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firms SET handle = NULL WHERE slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firms SET handle = 'ameralilaw' WHERE slug = 'amer-ali-law' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
DELETE FROM firms WHERE slug = 'amer-ali-law-ottawa' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
UPDATE firms SET data = json_remove(data, '$._renamedFrom') WHERE slug = 'amer-ali-law' AND json_extract((SELECT data FROM firms WHERE slug = 'amer-ali-law'), '$._renamedFrom') = 'amer-ali-law-ottawa';
