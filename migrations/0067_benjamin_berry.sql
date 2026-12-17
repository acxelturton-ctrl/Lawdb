-- Benjamin Berry, co-founder and principal lawyer at Ownright (the owner, 17 December 2026: "make a page for Benjamin Berry and look him up"; he had just asked for approval to manage the firm).
-- The details come from the firm's own website (its About page, its blog and its team list) and from press coverage of the firm: his role, that he has closed thousands of Ontario real estate transactions,
-- and how the business started. The owner then sent his picture and his LinkedIn page (images/lawyers/benjamin-berry.jpg: the owner's own photo of him, enlarged and cropped to a square). The firm is
-- Featured, so his page is included (featured: true). No year called, school or language was found, so none is listed. Nothing here says he has been checked on the Law Society's directory: that is the admin's "Mark verified" step, which
-- is what puts "Verified by LawDB" on a lawyer's page. His licence number is not stored. With no lawyers listed the firm is marked as having just the one (lawyersSolo) so its Lawyers page exists;
-- where lawyers are already listed he is added after them. Safe to run again: it never adds him twice.
UPDATE firms
SET data = json_set(data, '$.lawyers', json('[]')),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND COALESCE(json_array_length(data, '$.lawyers'), 0) = 0;

UPDATE firms
SET data = json_insert(data, '$.lawyers[#]', json('{"name":"Benjamin Berry","slug":"benjamin-berry","title":"Co-founder & Principal Lawyer","achievements":["Co-founded Ownright in 2022 with Robert Saunders and Joel Fox","Launched in 2023 as Doormat and renamed Ownright in 2025"],"bio":"Benjamin Berry is the co-founder and principal lawyer at Ownright, a Toronto real estate law firm. He acts for people buying, selling and refinancing homes in Ontario, and he has closed thousands of real estate transactions.\n\nBen started the business in 2022 with Robert Saunders and Joel Fox, to make a closing simpler and easier to follow for the people going through it. Clients share their information online, and the fees are set out from the first day.","linkedin":"https://www.linkedin.com/in/benjamin-berry-b2b49280","photo":"/images/lawyers/benjamin-berry.jpg","photoConfirmed":true,"featured":true,"confirmed":true}')),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND json_type(data, '$.lawyers') = 'array'
  AND NOT EXISTS (SELECT 1 FROM json_each(firms.data, '$.lawyers') WHERE json_extract(value, '$.slug') = 'benjamin-berry');

UPDATE firms
SET data = json_set(data, '$.lawyersSolo', json('true')),
    updated_at = datetime('now')
WHERE slug = 'ownright-toronto' AND status = 'live' AND json_array_length(data, '$.lawyers') = 1
  AND json_extract(data, '$.lawyers[0].slug') = 'benjamin-berry' AND json_extract(data, '$.lawyersSolo') IS NOT 1;
