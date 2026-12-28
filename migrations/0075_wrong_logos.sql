-- Four listings showed a picture as their logo that is not the firm's logo (the owner: "Fix the 6 logos", 28 December 2026):
--  - Ross & McBride LLP: a "Best Law Firms" award badge, picked up from its website by itself when the listing was approved;
--  - PPD Law Office: the logo of the Brandon Chamber of Commerce;
--  - Nyota Avocate: the logo of the company that made its website;
--  - Harris Ramdowar Professional Corporation: a "Nomad Partners" logo left over from its website's template.
-- None of them has a usable logo on its website, so they show their initials until the firm or an admin uploads one. logoChecked keeps the
-- "fill in what is missing" step (src/lib/site-enrich.js) from picking a picture off the same website again.
-- This runs once, and only where the listing still has that same wrong picture.
-- (The other two, Pushor Mitchell LLP and Paré Duquette Avocats, got their real logo in the same file in images/logos.)

DELETE FROM firm_images
WHERE kind = 'logo'
  AND ((firm_slug = 'ross-mcbride-llp' AND id = '669add1fc8caa590d12810a8') OR (firm_slug = 'ppd-law-office-brandon' AND id = 'e2912da30e6c29b6373dd44e'));

UPDATE firms
SET data = json_remove(json_set(data, '$.type', 'mono', '$.initials', CASE slug WHEN 'ppd-law-office-brandon' THEN 'PPD' ELSE json_extract(data, '$.initials') END, '$.logoChecked', json('true')), '$.src', '$.origSrc', '$.logoBg', '$.origLogoBg'),
    updated_at = datetime('now')
WHERE (slug = 'ross-mcbride-llp' AND json_extract(data, '$.src') = 'img/669add1fc8caa590d12810a8')
   OR (slug = 'ppd-law-office-brandon' AND json_extract(data, '$.src') = 'img/e2912da30e6c29b6373dd44e')
   OR (slug = 'nyota-avocate' AND json_extract(data, '$.src') = 'images/logos/nyota-avocate.png')
   OR (slug = 'harris-ramdowar-professional-corporation' AND json_extract(data, '$.src') = 'images/logos/harris-ramdowar-professional-corporation.svg');
