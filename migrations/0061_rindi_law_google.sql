-- Rindi Law Professional Corporation (the owner, 14 December 2026): it was approved that morning, so its profile and the map showed "0.0 (0)" and no reviews. Google shows 5.0 from 21
-- reviews for the firm (read from its Google listing and matched on the firm's phone number, 905-917-0887). Only the rating, the number of reviews and the link to the Google listing are
-- saved, never the text of any review. The weekly Google refresh keeps the numbers current from here. It does nothing where the firm is not there, is not live, or already has a rating,
-- so it is safe to run again.
UPDATE firms
SET rating = 5,
    review_count = 21,
    data = json_set(data, '$.rating', 5, '$.count', 21, '$.mapsUrl', 'https://www.google.com/maps/search/?api=1&query=Rindi+Law&query_place_id=ChIJdWuqa38vK4gR6m5sBjo34g0'),
    updated_at = datetime('now')
WHERE slug = 'rindi-law-professional-corporation-vaughan' AND status = 'live' AND review_count = 0;
