-- Moustarah & Company (Edmonton) asked on 29 December 2026 for its personal injury overview as a further-reading link under its first answer. The page is on the firm's own website.
-- Runs once, and only while that first answer is still the one the request was about.
UPDATE firms SET data = json_set(data, '$.faqs[0].more', json('{"url":"https://www.moustarah.com/personal-injury-law/","label":"Personal injury law at Moustarah & Company"}')), updated_at = datetime('now')
WHERE slug = 'moustarah-and-company-edmonton' AND json_extract(data, '$.faqs[0].q') = 'What is Personal Injury in Canada?' AND json_extract(data, '$.faqs[0].more') IS NULL;
