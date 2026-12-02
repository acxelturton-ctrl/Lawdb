// The individual Featured lawyer plan (LAWYER_PRICE a month, src/lib/plans.js): a lawyer whose firm is not Featured, or beyond the pages the firm plan includes, pays for a page of their own.
//
// A lawyer has no account on LawDB, so the flow is:
//   1. the lawyer claims their listing (the form on the firm's Lawyers page, which emails the admin);
//   2. the admin checks them against the law society and, in the Lawyers panel, makes them a payment link (createPayLink): one button, a link to copy and send;
//   3. the lawyer opens it (openPayLink): a fresh Stripe Checkout page at LAWYER_PRICE, made by this site, that names the firm and the lawyer;
//   4. Stripe's signed notice arrives (onLawyerCheckout / onLawyerSubscription, called from src/lib/stripe.js): the lawyer's record gets `solo` and `featured`, which gives them a page
//      of their own whatever their firm pays (src/lib/lawyers.js), and the admin is told;
//   5. when the subscription ends (cancelled, or the card keeps failing) the same notice switches the page off again. A card that fails once keeps the page on while Stripe retries.
// The link is a long random secret of which only a hash is stored; it works for LINK_DAYS and can be opened again (a lawyer who closed the tab), but never sells a second plan to a lawyer
// who is already paying. Nothing here can switch a page on except a signed Stripe notice or an admin.
import { HttpError, NO_STORE } from './http.js';
import { audit } from './audit.js';
import { randomToken, sha256Hex } from './crypto.js';
import { createCheckout, lawyerFields, checkoutEnabled } from './stripe-checkout.js';
import { setLawyerPlan } from './lawyer-edit.js';
import { adminEmails } from './auth.js';
import { mailInBackground, lawyerPlanEmail } from './email.js';
import { LAWYER_PRICE } from './plans.js';

export const LINK_DAYS = 14;
const TOKEN = /^[0-9a-f]{48}$/;
const STATUS = { active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'canceled', canceled: 'canceled', incomplete_expired: 'canceled' };
const iso = (sec) => (Number.isFinite(sec) && sec > 0 ? new Date(sec * 1000).toISOString().slice(0, 19).replace('T', ' ') : null);

export const lawyerRef = (firm, lawyer) => `lawyer:${firm}:${lawyer}`;
export function parseLawyerRef(ref) {
  const m = /^lawyer:([a-z0-9-]{1,100}):([a-z0-9-]{1,100})$/.exec(String(ref || ''));
  return m ? { firm: m[1], lawyer: m[2] } : null;
}

async function lawyerOf(env, firmSlug, lawyerSlug) {
  const row = await env.DB.prepare("SELECT name, data FROM firms WHERE slug = ? AND status = 'live'").bind(firmSlug).first();
  if (!row) return null;
  const list = JSON.parse(row.data).lawyers;
  const l = Array.isArray(list) ? list.find((x) => x && x.slug === lawyerSlug) : null;
  return l ? { firmName: row.name, lawyer: l } : null;
}

// ---------------------------------------------------------------- the link the admin sends
export async function createPayLink(env, admin, firmSlug, lawyerSlug, origin) {
  if (!checkoutEnabled(env)) throw new HttpError(503, 'Online payment is not set up yet: the STRIPE_SECRET_KEY secret is missing (docs/STRIPE_SETUP.md, step 3).');
  const found = await lawyerOf(env, firmSlug, lawyerSlug);
  if (!found) throw new HttpError(404, 'Lawyer not found at a live listing.');
  if (found.lawyer.solo) throw new HttpError(409, `${found.lawyer.name} already has an individual plan.`);
  const token = randomToken(24);
  await env.DB.prepare("INSERT INTO lawyer_pay_links (token_hash, firm_slug, lawyer_slug, created_by, expires_at) VALUES (?, ?, ?, ?, datetime('now', ?))")
    .bind(await sha256Hex(token), firmSlug, lawyerSlug, admin?.id ?? null, `+${LINK_DAYS} days`).run();
  await audit(env, admin, 'lawyer.paylink', 'firm', firmSlug, { lawyer: lawyerSlug });
  return { url: `${origin}/api/pay/lawyer/${token}`, days: LINK_DAYS, price: LAWYER_PRICE, lawyer: found.lawyer.name };
}

// What the lawyer sees when they open it: the Stripe page, or a plain sentence saying why not (a link that expired, a lawyer who is already covered).
function page(status, title, body) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | LawDB</title></head>`
    + `<body style="font:16px/1.6 system-ui,sans-serif;max-width:34em;margin:12vh auto;padding:0 20px;color:#2a2a2a"><h1 style="font-size:1.4rem">${esc(title)}</h1><p>${esc(body)}</p><p><a href="/" style="color:#c9a050">Back to LawDB</a></p></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', ...NO_STORE } });
}

export async function openPayLink(env, token, origin, createFn = createCheckout) {
  const gone = () => page(410, 'This link is no longer valid', 'It may have expired. Please write to info@lawdb.ca and we will send you a new one.');
  if (!TOKEN.test(String(token || ''))) return gone();
  const link = await env.DB.prepare("SELECT firm_slug, lawyer_slug FROM lawyer_pay_links WHERE token_hash = ? AND expires_at > datetime('now')").bind(await sha256Hex(token)).first();
  if (!link) return gone();
  const found = await lawyerOf(env, link.firm_slug, link.lawyer_slug);
  if (!found) return gone();
  if (found.lawyer.solo) return page(200, 'You already have your own page', `${found.lawyer.name}, your Featured lawyer plan is already active, so there is nothing to pay. Thank you.`);
  if (!checkoutEnabled(env)) return page(503, 'Paying online is not available right now', 'Please write to info@lawdb.ca and we will sort it out with you.');
  try {
    const s = await createFn(env, lawyerFields({ origin, firmSlug: link.firm_slug, lawyerSlug: link.lawyer_slug, lawyerName: found.lawyer.name, firmName: found.firmName }));
    await env.DB.prepare("UPDATE lawyer_pay_links SET opened_at = COALESCE(opened_at, datetime('now')) WHERE token_hash = ?").bind(await sha256Hex(token)).run();
    return new Response(null, { status: 303, headers: { location: s.url, ...NO_STORE } });
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    return page(502, 'We could not open the payment page', 'Please try this link again in a minute, or write to info@lawdb.ca.');
  }
}

// ---------------------------------------------------------------- Stripe's signed notices
async function upsert(env, row) {
  await env.DB.prepare(
    `INSERT INTO lawyer_subscriptions (subscription_id, customer_id, firm_slug, lawyer_slug, payer_email, status, amount_cents, currency, period_end, cancel_at_period_end)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT (subscription_id) DO UPDATE SET customer_id = COALESCE(excluded.customer_id, lawyer_subscriptions.customer_id), payer_email = COALESCE(excluded.payer_email, lawyer_subscriptions.payer_email),
       status = CASE WHEN lawyer_subscriptions.status = 'canceled' THEN 'canceled' ELSE excluded.status END,
       amount_cents = COALESCE(excluded.amount_cents, lawyer_subscriptions.amount_cents), currency = COALESCE(excluded.currency, lawyer_subscriptions.currency),
       period_end = COALESCE(excluded.period_end, lawyer_subscriptions.period_end), cancel_at_period_end = excluded.cancel_at_period_end, updated_at = datetime('now')`
  ).bind(row.id, row.customer || null, row.firm, row.lawyer, row.email || null, row.status, row.amount ?? null, row.currency || null, row.periodEnd || null, row.cancelAtEnd ? 1 : 0).run();
}

// The lawyer's page follows their subscriptions: on while any is active or past due, off when none is. Tells the admin when it changes.
async function sync(env, firm, lawyer, why, exec, origin) {
  const live = await env.DB.prepare("SELECT 1 FROM lawyer_subscriptions WHERE firm_slug = ? AND lawyer_slug = ? AND status IN ('active', 'past_due')").bind(firm, lawyer).first();
  const result = await setLawyerPlan(env, null, firm, lawyer, !!live, why);
  if (result === 'same') return result;
  const to = [...adminEmails(env)];
  const found = await lawyerOf(env, firm, lawyer);
  if (to.length) mailInBackground(env, exec, { to, ...lawyerPlanEmail(origin, { result, lawyerName: found?.lawyer.name || lawyer, firmName: found?.firmName || firm, firm }) });
  return result;
}

export async function onLawyerCheckout(env, session, exec, origin) {
  const ref = parseLawyerRef(session.client_reference_id);
  if (!ref || session.mode !== 'subscription' || typeof session.subscription !== 'string') return audit(env, null, 'stripe.ignored', 'event', session.id, { reason: 'lawyer checkout without a subscription' });
  if (!['paid', 'no_payment_required'].includes(session.payment_status)) return audit(env, null, 'stripe.ignored', 'event', session.id, { reason: 'lawyer plan not paid yet' });
  await upsert(env, { id: session.subscription, customer: session.customer, firm: ref.firm, lawyer: ref.lawyer, email: String(session.customer_details?.email || '').toLowerCase(), status: 'active', amount: session.amount_total, currency: session.currency });
  await audit(env, null, 'stripe.lawyer_checkout', 'firm', ref.firm, { lawyer: ref.lawyer, subscription: session.subscription });
  await sync(env, ref.firm, ref.lawyer, 'subscription paid', exec, origin);
}

// customer.subscription.created / updated / deleted for a subscription this plan made (its metadata says kind "lawyer"): the status, the renewal date, a cancellation at the end of the period.
export async function onLawyerSubscription(env, sub, exec, origin) {
  const m = sub.metadata || {};
  const ref = typeof m.firm === 'string' && typeof m.lawyer === 'string' ? parseLawyerRef(`lawyer:${m.firm}:${m.lawyer}`) : null;
  if (!ref) return audit(env, null, 'stripe.ignored', 'event', sub.id, { reason: 'lawyer subscription without a firm and lawyer' });
  const mapped = STATUS[sub.status];
  if (!sub.id || !mapped) return; // 'incomplete' and the like: wait for the real thing
  const item = sub.items?.data?.[0];
  await upsert(env, {
    id: sub.id, customer: sub.customer, firm: ref.firm, lawyer: ref.lawyer, status: mapped, currency: sub.currency,
    amount: Number.isFinite(item?.price?.unit_amount) ? item.price.unit_amount * (item.quantity || 1) : null,
    periodEnd: iso(sub.current_period_end ?? item?.current_period_end), cancelAtEnd: !!(sub.cancel_at_period_end || sub.cancel_at),
  });
  await audit(env, null, 'stripe.lawyer_subscription', 'firm', ref.firm, { lawyer: ref.lawyer, subscription: sub.id, status: mapped });
  await sync(env, ref.firm, ref.lawyer, `subscription ${mapped}`, exec, origin);
}
