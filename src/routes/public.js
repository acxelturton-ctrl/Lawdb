import { json, cached, clampInt, HttpError, isEmail } from '../lib/http.js';
import { mailInBackground, leadEmail, leadTeaserEmail, passOnEmail, reportEmail, lawyerClaimEmail } from '../lib/email.js';
import { BASIC_GETS_ENQUIRY_EMAILS, TRIAL_DAYS } from '../lib/plans.js';
import { sha256Hex } from '../lib/crypto.js';
import { adminEmails } from '../lib/auth.js';
import { PRACTICE } from '../lib/practice.js';
import { isOpen, createInquiry, guessArea, contactMarketFields, inquiryLimits } from '../lib/marketplace.js';
import { announce } from './marketplace.js';

export async function listFirms({ url, env }) {
  const p = url.searchParams;
  const where = ["status = 'live'"];
  const args = [];
  if (p.get('province')) { where.push('province = ?'); args.push(p.get('province').toUpperCase()); }
  if (p.get('city')) { where.push('city = ? COLLATE NOCASE'); args.push(p.get('city')); }
  if (p.get('region')) { where.push('region = ?'); args.push(p.get('region')); }
  if (p.get('featured') === '1') where.push('featured = 1');
  if (p.get('q')) {
    where.push("(name LIKE ? ESCAPE '\\' OR city LIKE ? ESCAPE '\\')");
    const like = `%${p.get('q').replace(/[\\%_]/g, '\\$&')}%`;
    args.push(like, like);
  }
  const limit = clampInt(p.get('limit'), 500, 1, 500);
  const offset = clampInt(p.get('offset'), 0, 0, 100000);
  const sql =
    `SELECT data FROM firms ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ` +
    `ORDER BY featured DESC, rating DESC, review_count DESC, name LIMIT ? OFFSET ?`;
  const { results } = await env.DB.prepare(sql).bind(...args, limit, offset).all();
  return cached(results.map((r) => JSON.parse(r.data)));
}

// The live numbers for the sign-in page: how many firms, cities and provinces are listed, and how many practice areas the site covers.
export async function totals({ env }) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS firms, COUNT(DISTINCT province || '|' || city) AS cities, COUNT(DISTINCT province) AS provinces FROM firms WHERE status = 'live'").first();
  return cached({ firms: row.firms, cities: row.cities, provinces: row.provinces, practiceAreas: Object.keys(PRACTICE).length }, 300);
}

export async function getFirm({ params, env }) {
  const row = await env.DB.prepare("SELECT data, hours, about FROM firms WHERE slug = ? AND status = 'live'").bind(params.slug).first();
  if (!row) throw new HttpError(404, 'Firm not found');
  // the lawyers are kept out: the stored list holds what the firm has not confirmed yet (unconfirmed pictures, hidden lawyers) and the admin's picture decisions; the pages show the cleaned list
  const { lawyers, lawyersOff, lawyersLocked, lawyersSolo, lawyerPhotos, ...firm } = JSON.parse(row.data);
  return cached({ ...firm, about: row.about || '', hours: row.hours ? JSON.parse(row.hours) : null });
}

export async function listBlog({ url, env }) {
  const province = url.searchParams.get('province');
  const stmt = province
    ? env.DB.prepare('SELECT data FROM blog_posts WHERE province = ? ORDER BY sort_order').bind(province.toUpperCase())
    : env.DB.prepare('SELECT data FROM blog_posts ORDER BY sort_order');
  const { results } = await stmt.all();
  return cached(results.map((r) => JSON.parse(r.data)));
}

const LIMITS = { name: 200, phone: 50, message: 5000, page: 300, field: 2000, fields: 40 };
const MAX_LEAD_EMAILS_PER_FIRM_HOUR = 20;
const MAX_LEADS_PER_IP_HOUR = 15;
const RESERVED = new Set(['access_key', 'botcheck', 'name', 'email', 'phone', 'message', 'form', 'page']);

export async function createLead({ request, env, url, exec }) {
  let input;
  try {
    const type = request.headers.get('content-type') || '';
    input = type.includes('application/json') ? await request.json() : Object.fromEntries((await request.formData()).entries());
  } catch {
    throw new HttpError(400, 'Invalid request body');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Invalid request body');

  // Honeypot: real people never fill the hidden "botcheck" field. Pretend success to bots.
  if (input.botcheck) return json({ ok: true });

  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const name = str(input.name, LIMITS.name);
  const email = str(input.email, 254);
  const phone = str(input.phone, LIMITS.phone);
  const message = str(input.message, LIMITS.message);
  const asked = str(input.form, 50) || 'contact', form = asked === 'call' ? 'contact' : asked; // 'call' is kept for calls booked on a firm's page (src/lib/calls.js)
  const page = str(input.page, LIMITS.page) || request.headers.get('referer') || '';

  if (!name) throw new HttpError(422, 'Name is required');
  if (!isEmail(email)) throw new HttpError(422, 'A valid email is required');

  // Everything else submitted is kept (capped) so no form field is ever lost.
  const extra = {};
  for (const [k, v] of Object.entries(input).slice(0, LIMITS.fields)) {
    if (RESERVED.has(k)) continue;
    if (typeof v === 'string') extra[k.slice(0, 60)] = v.slice(0, LIMITS.field);
  }

  // Throttles: 5 submissions per email per 10 minutes, and 15 per requester address per hour
  // (a stored one-way hash, wiped after 7 days). A bot cycling fake emails still hits the second limit.
  const ipHash = await sha256Hex('ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
  const fromIp = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE ip_hash = ? AND created_at > datetime('now','-1 hour')").bind(ipHash).first();
  if (fromIp && fromIp.n >= MAX_LEADS_PER_IP_HOUR) throw new HttpError(429, 'Too many submissions, please try again later');
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE email = ? AND created_at > datetime('now','-10 minutes')")
    .bind(email)
    .first();
  if (recent && recent.n >= 5) throw new HttpError(429, 'Too many submissions, please try again later');

  // A form on a firm's own profile page names that firm: route the enquiry to it.
  const firmSlug = str(input.firm, 100);
  const firm = firmSlug ? await env.DB.prepare("SELECT slug, name, featured, enquiry_email, city, province, data FROM firms WHERE slug = ? AND status = 'live'").bind(firmSlug).first() : null;

  // The optional box on the Contact page (shown only while the Lead Marketplace is open): the message below goes to LawDB as it always did, and, only because the person ticked the
  // box, it also becomes an inquiry one firm can unlock. The box needs the kind of lawyer and the province, so those are checked HERE, before anything is saved, and the person is told
  // what to fix. A message sent without the box (or while the marketplace is closed) is exactly what it was before: LawDB reads it and shares nothing.
  const market = !firm && form === 'contact' && input.shareWider === 'yes' && (await isOpen(env)) ? contactMarketFields({ ...input, phone }, message) : null;

  const saved = await env.DB.prepare('INSERT INTO leads (form,name,email,phone,message,payload,page,firm_slug,ip_hash) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(form, name, email, phone || null, message || null, JSON.stringify(extra), page || null, firm ? firm.slug : null, ipHash)
    .run();

  // The optional box on a firm's form ("also share my inquiry with one law firm that pays to receive it"), shown only while the Lead Marketplace is open. The enquiry
  // above goes to the firm either way; this adds the inquiry to the marketplace for ONE other firm, never the one it was sent to. It can never block the enquiry itself.
  if (firm && input.shareWider === 'yes') {
    try {
      if (await isOpen(env)) {
        const lead = await createInquiry(env, { name, email, phone, description: message, practiceArea: guessArea(message, JSON.parse(firm.data).caseTypes || []), province: firm.province, city: firm.city, urgency: 'unspecified' },
          { source: 'firm-page', sourceLeadId: saved.meta.last_row_id, sourceFirm: firm.slug, userAgent: request.headers.get('user-agent') || '', ipHash });
        announce(env, exec, env.SITE_ORIGIN || url.origin, lead, { name, email, practiceArea: guessArea(message, JSON.parse(firm.data).caseTypes || []), province: firm.province });
      }
    } catch (err) { console.error('marketplace inquiry from a firm form failed', err); }
  }

  // The Contact page's box: one inquiry, linked to the saved message (so the same message can never be listed twice). It can never block the message itself, and the quiet limits
  // (five an hour from one connection; the same person asking for the same kind of lawyer twice in a day) simply skip the listing.
  if (market) {
    try {
      if (!(await inquiryLimits(env, { email, practiceArea: market.practiceArea, ipHash }))) {
        const lead = await createInquiry(env, { name, email, phone, description: message, ...market },
          { source: 'contact-page', sourceLeadId: saved.meta.last_row_id, page, userAgent: request.headers.get('user-agent') || '', ipHash });
        announce(env, exec, env.SITE_ORIGIN || url.origin, lead, { name, email, practiceArea: market.practiceArea, province: market.province });
      }
    } catch (err) { console.error('marketplace inquiry from the contact page failed', err); }
  }

  // A report about a listing goes to the admin, never to the firm it is about.
  if (form === 'report-listing') {
    const to = [...adminEmails(env)];
    if (to.length) mailInBackground(env, exec, { to, ...reportEmail(env.SITE_ORIGIN || url.origin, { slug: extra.reportedFirm, reason: extra.reason, name, email, message }) });
    return json({ ok: true }, 201);
  }

  // A lawyer claiming their profile goes to the admin only (to be checked against the law society), never to the firm. The firm and lawyer they name are plain text in the request.
  if (form === 'lawyer-claim') {
    const named = extra.claimFirm ? await env.DB.prepare("SELECT slug, name, featured FROM firms WHERE slug = ? AND status = 'live'").bind(extra.claimFirm).first() : null;
    const to = [...adminEmails(env)];
    if (to.length) mailInBackground(env, exec, { to, ...lawyerClaimEmail(env.SITE_ORIGIN || url.origin, { firm: named ? named.slug : '', firmName: named ? named.name : extra.claimFirmName || '', firmFeatured: !!(named && named.featured), lawyer: extra.claimLawyer, name, email, phone, message }) });
    return json({ ok: true }, 201);
  }

  // Tell the firm's approved owners right away. Capped per firm per hour so a flood of fake
  // enquiries cannot turn into a flood of email (every enquiry is still saved and shown in the dashboard).
  // `notified` is what the page tells the person who wrote: true only when somebody at the firm is emailed. When nobody can be (no approved owner other than the admin, and no
  // enquiry address), the admin is emailed the whole message to pass on, and the page says so.
  let notified;
  if (firm) {
    const [owners, sent] = await Promise.all([
      env.DB.prepare("SELECT u.email FROM firm_members m JOIN users u ON u.id = m.user_id WHERE m.firm_slug = ? AND m.status = 'approved' AND u.disabled = 0").bind(firm.slug).all(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE firm_slug = ? AND created_at > datetime('now','-1 hour')").bind(firm.slug).first(),
    ]);
    // The people who manage the listing, plus (a Featured benefit) the one address the firm chose for its enquiries, each only once.
    const to = [...new Set([...owners.results.map((o) => o.email), ...(firm.featured && firm.enquiry_email ? [firm.enquiry_email] : [])].map((e) => e.toLowerCase()))];
    const admins = adminEmails(env);
    notified = to.some((e) => !admins.has(e));
    if (!notified) {
      if (admins.size && sent.n <= MAX_LEAD_EMAILS_PER_FIRM_HOUR) mailInBackground(env, exec, { to: [...admins], ...passOnEmail(env.SITE_ORIGIN || url.origin, firm.name, JSON.parse(firm.data).phone || '', { name, email, phone, message }) });
    } else if (sent.n <= MAX_LEAD_EMAILS_PER_FIRM_HOUR) {
      // A Featured firm (paid, or in its free week) gets the person's words. A Basic firm is only told that one arrived: the enquiry is saved and waits in its dashboard (plans.js, BASIC_GETS_ENQUIRY_EMAILS).
      const origin = env.SITE_ORIGIN || url.origin;
      mailInBackground(env, exec, { to, ...(firm.featured || BASIC_GETS_ENQUIRY_EMAILS ? leadEmail(origin, firm.name, { name, email, phone, message }) : leadTeaserEmail(origin, firm.name, { days: TRIAL_DAYS })) });
    }
  }

  return json(firm ? { ok: true, notified } : { ok: true }, 201);
}
