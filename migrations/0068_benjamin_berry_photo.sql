-- Benjamin Berry at Ownright (the owner, 17 December 2026: his picture and LinkedIn page, "4k that image of him"): by the time migration 0067 ran, the firm had already listed him itself (with his year
-- called and his own description), so 0067 correctly added nothing. This adds only what the owner sent, to that existing record and nothing else: his picture (images/lawyers/benjamin-berry.jpg, the
-- owner's photo of him enlarged and cropped to a square) and his LinkedIn page. The firm's own text, year called and the other lawyers are not touched. Each is added only where he has none yet, so a
-- picture or LinkedIn page he added himself is never replaced, and it is safe to run again. The record is found by his name.
UPDATE firms
SET data = json_set(data,
      '$.lawyers[' || (SELECT j.key FROM json_each(firms.data, '$.lawyers') j WHERE json_extract(j.value, '$.name') = 'Benjamin Berry' LIMIT 1) || '].photo', '/images/lawyers/benjamin-berry.jpg',
      '$.lawyers[' || (SELECT j.key FROM json_each(firms.data, '$.lawyers') j WHERE json_extract(j.value, '$.name') = 'Benjamin Berry' LIMIT 1) || '].photoConfirmed', json('true')),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND json_type(data, '$.lawyers') = 'array'
  AND EXISTS (SELECT 1 FROM json_each(firms.data, '$.lawyers') j WHERE json_extract(j.value, '$.name') = 'Benjamin Berry' AND json_extract(j.value, '$.photo') IS NULL);

UPDATE firms
SET data = json_set(data,
      '$.lawyers[' || (SELECT j.key FROM json_each(firms.data, '$.lawyers') j WHERE json_extract(j.value, '$.name') = 'Benjamin Berry' LIMIT 1) || '].linkedin', 'https://www.linkedin.com/in/benjamin-berry-b2b49280'),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND json_type(data, '$.lawyers') = 'array'
  AND EXISTS (SELECT 1 FROM json_each(firms.data, '$.lawyers') j WHERE json_extract(j.value, '$.name') = 'Benjamin Berry' AND json_extract(j.value, '$.linkedin') IS NULL);
