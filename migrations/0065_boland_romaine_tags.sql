-- Boland Romaine LLP (the owner, 14 December 2026: "add their tags to the firm description"): the firm's own description names "Tim Boland, Darcy Romaine and Michael Connolly". Tim and Darcy now
-- have pages of their own (migration 0063), so their names become @tim-boland and @darcy-romaine, which the site shows as links to their pages (src/lib/lawyer-tags.js; the stored text keeps the
-- tags). Michael Connolly has no page, so his name stays as the firm wrote it. If the description no longer has that phrase (the firm edited it), one plain line is added at the end instead, so the tags
-- are never missing. It does nothing where the firm is not there, is not live, or already has the tags, so it is safe to run again.
UPDATE firms
SET about = replace(about, 'Tim Boland, Darcy Romaine', '@tim-boland, @darcy-romaine'),
    updated_at = datetime('now')
WHERE slug = 'boland-romaine-llp-toronto' AND status = 'live'
  AND about LIKE '%Tim Boland, Darcy Romaine%' AND about NOT LIKE '%@tim-boland%';

UPDATE firms
SET about = about || char(10) || char(10) || 'Meet the firm''s partners: @tim-boland and @darcy-romaine.',
    updated_at = datetime('now')
WHERE slug = 'boland-romaine-llp-toronto' AND status = 'live'
  AND about IS NOT NULL AND about != '' AND length(about) < 1900 AND about NOT LIKE '%@tim-boland%';
