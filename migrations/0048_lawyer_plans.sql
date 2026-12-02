-- The individual Featured lawyer plan (src/lib/plans.js LAWYER_PRICE, src/lib/lawyer-billing.js): a lawyer whose firm is not Featured, or beyond the pages the firm plan includes,
-- pays for a page of their own. Two small tables.
--
-- lawyer_subscriptions: one row per Stripe subscription, kept in step by the signed webhook, naming the lawyer it is for. The lawyer's own record (firms.data, lawyers[].solo and
-- .featured) is what the pages read; this table is the billing history behind it. A lawyer has no account of their own, so the subscription is matched to them by the firm and
-- lawyer address carried in the checkout (client_reference_id "lawyer:<firm>:<lawyer>"), which only this site can create.
CREATE TABLE lawyer_subscriptions (
  subscription_id      TEXT PRIMARY KEY,
  customer_id          TEXT,
  firm_slug            TEXT NOT NULL,
  lawyer_slug          TEXT NOT NULL,
  payer_email          TEXT,
  status               TEXT NOT NULL CHECK (status IN ('active', 'past_due', 'canceled')),
  amount_cents         INTEGER,
  currency             TEXT,
  period_end           TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_lsub_lawyer ON lawyer_subscriptions (firm_slug, lawyer_slug, status);

-- lawyer_pay_links: the admin checks a lawyer against the law society, then makes them a link that opens their payment page. Only a hash of the link's secret is kept; the link
-- works for 14 days and opens a fresh Stripe page each time (a lawyer who is already paying is not sold a second plan).
CREATE TABLE lawyer_pay_links (
  token_hash  TEXT PRIMARY KEY,
  firm_slug   TEXT NOT NULL,
  lawyer_slug TEXT NOT NULL,
  created_by  INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  opened_at   TEXT
);
CREATE INDEX idx_lpl_lawyer ON lawyer_pay_links (firm_slug, lawyer_slug);
