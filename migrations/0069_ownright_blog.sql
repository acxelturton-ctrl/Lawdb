-- Ownright's blog (the owner, 17 December 2026: "pull blogs for Ownright"). LawDB reads a firm's blog from an RSS or Atom feed or a WordPress post list. Ownright's site (a Next.js site with its articles in
-- Contentful) publishes none, so the nightly reader finds "no blog" and nothing would ever show. This puts its six newest articles (to 16 December 2026) where the reader would have put them: the headline, the date,
-- the firm's own one-line summary of each article, a link to the article on ownright.com and the article's own picture (an address only, loaded from the firm's image host). Full articles are never stored.
-- It gives the firm its Articles tab and its place on LawDB News like any other Featured firm. It does not keep itself up to date: the day Ownright publishes a feed (for example /blog/rss.xml) the nightly
-- reader finds it, replaces these with the feed's posts and keeps them fresh. Until then, run this again with newer posts. It does nothing where the firm is not there or is not live, never adds an article
-- twice, and leaves a feed an admin has switched off (or set up by hand) as it is.
INSERT OR IGNORE INTO firm_feeds (firm_slug) SELECT slug FROM firms WHERE slug = 'ownright-toronto' AND status = 'live';

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:can-you-be-on-title-but-not-on-the-mortgage-in-ontario', 'Can you be on title but not on the mortgage in Ontario?', 'https://ownright.com/blog/real-estate-law/can-you-be-on-title-but-not-on-the-mortgage-in-ontario', '2026-12-16 00:00:00', 'Yes. In Ontario, title and the mortgage are separate, so you can own a home without being a borrower. Here is how lenders, spouses and co-owners are affected.', 'https://images.ctfassets.net/06k2x5bbfyvg/67O5ijvbYL5Xi1TUKR0qbe/bd54d43328b84fafc7ff1b99ead24a00/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:what-is-an-encumbrance-in-ontario', 'Encumbrances in Ontario: what they are and how they clear', 'https://ownright.com/blog/real-estate-law/what-is-an-encumbrance-in-ontario', '2026-12-14 00:00:00', 'An encumbrance is a registered claim that limits how an owner can use or sell a property — the five types that come up in Ontario, how they show on title, and how each one is cleared on closing.', 'https://images.ctfassets.net/06k2x5bbfyvg/4e4ocRR54v48YQoJzi4Juo/ed8d2fea6da58964b21511a59397eaad/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:what-happens-when-you-pay-off-your-mortgage-in-ontario', 'What happens when you pay off your mortgage in Ontario', 'https://ownright.com/blog/home-finance/what-happens-when-you-pay-off-your-mortgage-in-ontario', '2026-12-11 00:00:00', 'A paid-off mortgage still leaves the lender''s charge on your title until a discharge is registered. Here is what to do after your last payment, who handles the discharge, and how to check your title.', 'https://images.ctfassets.net/06k2x5bbfyvg/4bykmXWOGhV7ZlHZqVtbOy/71acecdbcd988661089594655e1589f9/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:trust-ledger-statement-ontario-example', 'Trust ledger statement: a line-by-line Ontario example', 'https://ownright.com/blog/real-estate-law/trust-ledger-statement-ontario-example', '2026-12-09 00:00:00', 'A line-by-line Ontario example of a statement of adjustments and a trust ledger statement, with each line explained and what to check before closing day.', 'https://images.ctfassets.net/06k2x5bbfyvg/6uAMhpQM1WdVYhqZDhx7KU/cf75e0d1ea8f0708be4266f0e73d5882/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:moving-expenses-tax-deduction-canada', 'Moving expenses tax deduction in Canada: what you can claim', 'https://ownright.com/blog/moving-advice/moving-expenses-tax-deduction-canada', '2026-12-07 00:00:00', 'The moving expenses tax deduction in Canada lets you deduct eligible costs of a work or study move that puts you 40 km closer. See what qualifies, including home sale costs and land transfer tax, and how to claim it.', 'https://images.ctfassets.net/06k2x5bbfyvg/5A4wE6UG0bqUqqvTGz3dX3/f1a373f08b044f9c327372fb0334949c/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;

INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url)
SELECT 'ownright-toronto', 'ownright:who-pays-land-transfer-tax-in-ontario', 'Land transfer tax in Ontario: who pays, when and how much', 'https://ownright.com/blog/buying-real-estate/who-pays-land-transfer-tax-in-ontario', '2026-12-04 00:00:00', 'What Ontario land transfer tax is, who pays it, when it''s due, how the brackets work, the first-time buyer refunds and Toronto''s second municipal tax.', 'https://images.ctfassets.net/06k2x5bbfyvg/1R4gpNH7mKzyYdZI1RkrRE/6d3dcfeb457af06523dbd91d5d642eb0/cover.png?w=1216&h=880'
FROM firms WHERE slug = 'ownright-toronto' AND status = 'live'
ON CONFLICT (firm_slug, guid) DO NOTHING;
