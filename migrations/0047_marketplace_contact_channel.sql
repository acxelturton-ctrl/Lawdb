-- Lead Marketplace: a third door. An inquiry can now come from the Contact page ('contact-page') as well as from the "tell us what you need" request ('general') and from the
-- optional box on a firm's own form ('firm-page'). Everything after the door (screening, the preview, the board, alerts, unlocking, refunds) is the same for all three, so a
-- fourth door later is one more value here and one more caller of createInquiry, nothing else.
--
-- SQLite cannot change a CHECK, so the table is rebuilt: same columns, same rows (ids kept), the wider check. Nothing else refers to this table by a foreign key (the ledger,
-- reports and alerts hold the inquiry's number as a plain integer), so dropping the old copy is safe. The same migration adds the index the board reads on every page view:
-- only inquiries that are approved and not yet taken (a small slice of a table that grows for ever), ordered the way the board shows them.
CREATE TABLE marketplace_leads_new (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  source         TEXT NOT NULL CHECK (source IN ('general', 'firm-page', 'contact-page')),
  source_lead_id INTEGER,
  source_firm    TEXT,
  practice_area  TEXT NOT NULL,
  province       TEXT NOT NULL,
  city           TEXT NOT NULL DEFAULT '',
  urgency        TEXT NOT NULL DEFAULT 'unspecified',
  summary_public TEXT NOT NULL,
  details        TEXT,
  consent        TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('held', 'approved', 'unlocked', 'expired', 'rejected')),
  hold_reason    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  approved_at    TEXT,
  expires_at     TEXT,
  firm_slug      TEXT REFERENCES firms (slug) ON DELETE SET NULL,
  unlocked_at    TEXT,
  price_paid     INTEGER,
  charge_pending INTEGER NOT NULL DEFAULT 0,
  alert_wave     INTEGER NOT NULL DEFAULT 0,
  alert_next_at  TEXT,
  ip_hash        TEXT
);
INSERT INTO marketplace_leads_new (id, source, source_lead_id, source_firm, practice_area, province, city, urgency, summary_public, details, consent, status, hold_reason, created_at,
                                   approved_at, expires_at, firm_slug, unlocked_at, price_paid, charge_pending, alert_wave, alert_next_at, ip_hash)
  SELECT id, source, source_lead_id, source_firm, practice_area, province, city, urgency, summary_public, details, consent, status, hold_reason, created_at,
         approved_at, expires_at, firm_slug, unlocked_at, price_paid, charge_pending, alert_wave, alert_next_at, ip_hash
  FROM marketplace_leads;
DROP TABLE marketplace_leads;
ALTER TABLE marketplace_leads_new RENAME TO marketplace_leads;

CREATE INDEX idx_mpl_board ON marketplace_leads (status, province, practice_area, approved_at);
CREATE INDEX idx_mpl_buyer ON marketplace_leads (firm_slug, unlocked_at);
CREATE INDEX idx_mpl_alerts ON marketplace_leads (status, alert_next_at);
CREATE UNIQUE INDEX uq_mpl_source ON marketplace_leads (source_lead_id) WHERE source_lead_id IS NOT NULL;
CREATE INDEX idx_mpl_open ON marketplace_leads (province, practice_area, approved_at DESC) WHERE status = 'approved' AND firm_slug IS NULL;
-- per-door reporting in the admin (how many came in, how many sold)
CREATE INDEX idx_mpl_source ON marketplace_leads (source, status);
