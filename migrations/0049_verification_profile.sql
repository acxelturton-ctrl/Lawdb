-- Verified by LawDB: a link to the lawyer's own page in the law society's directory, and whether the firm agreed to have its law society number and that link shown
-- in the Verified box (src/lib/verification.js). Rows made before this have public_details = 0, so the number a firm gave under the old promise ("never shown on your page")
-- stays private.
ALTER TABLE firm_verifications ADD COLUMN profile_url TEXT;                                -- the lawyer's page on the law society's own website, pasted by the firm or the admin; shown only when public_details = 1
ALTER TABLE firm_verifications ADD COLUMN public_details INTEGER NOT NULL DEFAULT 0;       -- 1: the Verified box shows the law society number and links to the lawyer's page (or searches the directory for them)
