-- Ownright (the owner, 17 December 2026: "add Google review for Ownright"): the Featured Toronto firm showed "No reviews yet". Google shows 4.9 from 1,798 reviews for the firm (read from its
-- Google listing and matched on the firm's phone number, 647-492-9515, and its address, 545 King St W). Only the rating, the number of reviews and the link to the Google listing are saved, never
-- the text of any review. The weekly Google refresh keeps the numbers current from here. It does nothing where the firm is not there, is not live, or already has a rating, so it is safe to run
-- again and a later refresh is never overwritten.
UPDATE firms
SET rating = 4.9,
    review_count = 1798,
    data = json_set(data, '$.rating', 4.9, '$.count', 1798, '$.mapsUrl', 'https://www.google.com/maps/search/?api=1&query=Ownright&query_place_id=ChIJP8Sn_GDEva4Rqx4cJlPjNl8'),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND review_count = 0;
