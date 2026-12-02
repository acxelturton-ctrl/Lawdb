// "Pay by card" for the owner's dashboard: Featured and Lead Marketplace credits. Each is a plain GET link (so the existing buttons keep working as ordinary links) that
//   1. checks the signed-in person manages the firm and that what they are buying makes sense for it,
//   2. asks Stripe for a fresh Checkout page (src/lib/stripe-checkout.js),
//   3. sends the browser there (303).
// Nothing is charged by this route: it only makes a payment page. The payment itself is applied by the signed webhook (src/lib/stripe.js).
// A problem never shows a bare error: the owner is sent back to their dashboard with a short code (never free text, so a forged link cannot put words on the page).
import { HttpError, NO_STORE } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { planInfo } from '../lib/stripe.js';
import * as mk from '../lib/marketplace.js';
import { checkoutEnabled, createCheckout, featuredFields, creditsFields, parseDollars } from '../lib/stripe-checkout.js';
import { openPayLink } from '../lib/lawyer-billing.js';

const PER_HOUR = 10; // checkout pages one person can open in an hour (each is a real object at Stripe)
const originOf = (env, url) => env.SITE_ORIGIN || url.origin;

const go = (location) => new Response(null, { status: 303, headers: { location, ...NO_STORE } });

// The short code the dashboard turns into words (account/account.js). `back` is 'edit' (the plan card) or 'market' (credits), where the owner lands again.
const codeOf = (err, back) => (err.status === 429 ? 'busy' : err.status === 503 ? 'unavailable' : err.status === 502 ? 'error' : err.status === 422 ? 'amount' : back === 'market' ? 'market' : 'no');

async function owned(env, request, slug) {
  const user = await requireUser(env, request);
  const m = await env.DB.prepare("SELECT 1 FROM firm_members WHERE user_id = ? AND firm_slug = ? AND status = 'approved'").bind(user.id, slug).first();
  if (!m) throw new HttpError(403, 'You do not manage this firm');
  return user;
}

async function underLimit(env, user) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE actor_user_id = ? AND action = 'stripe.checkout_started' AND at > datetime('now', '-1 hour')").bind(user.id).first();
  if (r.n >= PER_HOUR) throw new HttpError(429, 'Too many payment pages opened this hour.');
}

async function start(env, user, kind, slug, fields, createFn) {
  const s = await createFn(env, fields);
  await audit(env, user, 'stripe.checkout_started', 'firm', slug, { kind, session: s.id });
  return go(s.url);
}

// The same wrapper for both routes: 401 goes to the sign-in page, anything else back to the dashboard with a code.
async function guarded(slug, back, run) {
  try { return await run(); } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) return go('/account/');
    return go(`/account/?pay=${codeOf(err, back)}#${back}/${encodeURIComponent(slug)}`);
  }
}

// GET /api/account/firms/:slug/upgrade  ->  Stripe Checkout for the Featured firm plan
export async function upgrade({ request, env, url, params, createFn = createCheckout }) {
  return guarded(params.slug, 'edit', async () => {
    if (!checkoutEnabled(env)) throw new HttpError(503, 'Online payment is not set up yet.');
    const user = await owned(env, request, params.slug);
    // the same rule as the plan card: Basic, or Featured only because of the free month, a live listing, not an office page (it follows its main listing)
    const plan = await planInfo(env, user, params.slug);
    if (!plan.upgradeUrl) throw new HttpError(409, 'This firm cannot be upgraded here.');
    await underLimit(env, user);
    const firm = await env.DB.prepare('SELECT name FROM firms WHERE slug = ?').bind(params.slug).first();
    return start(env, user, 'featured', params.slug, featuredFields({ origin: originOf(env, url), slug: params.slug, email: user.email.toLowerCase(), firmName: firm?.name || params.slug }), createFn);
  });
}

// GET /api/account/firms/:slug/marketplace/topup?dollars=100  ->  Stripe Checkout for that many Lead Marketplace credits
export async function topUp({ request, env, url, params, createFn = createCheckout }) {
  return guarded(params.slug, 'market', async () => {
    if (!checkoutEnabled(env)) throw new HttpError(503, 'Online payment is not set up yet.');
    const user = await owned(env, request, params.slug);
    const dollars = parseDollars(url.searchParams.get('dollars'));
    if (!(await mk.isOpen(env))) throw new HttpError(404, 'The Lead Marketplace is not open yet.');
    const state = await mk.firmState(env, params.slug);
    const e = mk.eligibility(state);
    if (!e.ok) throw new HttpError(403, e.reason);
    await underLimit(env, user);
    return start(env, user, 'credits', params.slug, creditsFields({ origin: originOf(env, url), slug: params.slug, email: user.email.toLowerCase(), firmName: state.name, dollars }), createFn);
  });
}

// GET /api/pay/lawyer/:token  ->  the payment page for one lawyer's individual plan, from the link the admin made (src/lib/lawyer-billing.js). No sign-in: the long secret in the link is the key.
export async function lawyerPay({ env, url, params, createFn = createCheckout }) {
  return openPayLink(env, params.token, originOf(env, url), createFn);
}
