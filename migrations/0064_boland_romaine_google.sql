-- Boland Romaine LLP (the owner, 14 December 2026, with a screenshot of the firm's Google listing): the profile showed "No reviews yet". The owner chose the Aurora listing's numbers,
-- 4.9 from 40 reviews ("Boland Romaine Personal Injury Lawyers", 20 Wellington St E, Aurora), while the profile keeps its Toronto address and phone. The firm also has a Toronto listing
-- (2300 Yonge St, 416-549-1404, the phone LawDB lists) that Google shows as 4.9 from 15. Only the rating, the number of reviews and the link to the Google listing are saved, never the text
-- of any review. It does nothing where the firm is not there, is not live, or already has a rating, so it is safe to run again and a later refresh is never overwritten.
UPDATE firms
SET rating = 4.9,
    review_count = 40,
    data = json_set(data, '$.rating', 4.9, '$.count', 40, '$.mapsUrl', 'https://www.google.com/maps/search/?api=1&query=Boland+Romaine+Personal+Injury+Lawyers&query_place_id=ChIJqbu31_7TKogRQjKZ4IK4hZA'),
    updated_at = datetime('now')
WHERE slug = 'boland-romaine-llp-toronto' AND status = 'live' AND review_count = 0;
