-- Preszler Injury Lawyers' Toronto office (151 Eglinton Ave W) was on the map in OTTAWA (45.4193633, -75.6905281), 350 km from its own address. The Toronto page fits the map to
-- every firm in it, so that one pin stretched the map from Toronto to Ottawa and the page opened zoomed far out, north of the city (the owner, 19 December 2026, with a photo of the
-- screen). The audit of all 1,885 listed firms found this one only: every other firm is within 40 km of the middle of its own city.
-- The right position is the one Google gives for the office (43.7054354, -79.4034839, matched on the address and the phone number). It is set only while the firm still sits at the
-- Ottawa position (latitude above 44.5), so a position the owner or the admin has set by hand is never overwritten, and it does nothing where the firm is not there.
UPDATE firms
SET lat = 43.7054354,
    lng = -79.4034839,
    data = json_remove(json_set(data, '$.lat', 43.7054354, '$.lng', -79.4034839), '$.approxCoords'),
    updated_at = datetime('now')
WHERE slug = 'preszler-injury-lawyers-toronto' AND lat > 44.5;
