// Merging a duplicate listing into the one to keep. Admin only.
//
// A firm that lists itself while LawDB already has a page for it ends up with two listings. Merging removes the duplicate ("from") and keeps the
// other ("into"): the people who managed the duplicate now manage the kept one, their leads, followers, ratings, blog feed and counters move
// across, the duplicate disappears, and its address becomes a permanent redirect to the kept page (firm_redirects, the same table a page-address
// change uses), so no link or search result breaks.
//
// Everything happens in one batch (all or nothing). What cannot move safely stops the merge before anything is touched:
//  - an active or past-due Featured subscription on the duplicate, or an individual lawyer plan of one of its lawyers (the admin deals with the payment first);
//  - pictures on the duplicate (their files would be left behind in storage; delete them from the editor first).
// What stays with the kept listing and is NOT carried over from the duplicate: its profile text, its plan, its free-month trial and its LawDB
// verification (verifying is a check of the firm's registration, so it is done again for the kept listing if needed).
//
// One company, one profile. A firm with offices in several cities is ONE profile with its other locations listed inside it (the profile's `offices`: name, address,
// phone, website). `asOffice` is how a listing that was made for another city becomes one of those: its address, phone and website are added to the kept profile's
// offices before the listing is removed. Whatever the duplicate has in storage (its pictures) is deleted with it, because the listing is going away.
// Both of the duplicate's public addresses redirect to the kept page: /<slug> (the old address) and /<handle> (the current one).
import { HttpError } from './http.js';
import { audit } from './audit.js';
import { resolveListing } from './firm-slug.js';
import { imageCacheKey } from './images.js';

// Where every table that has a firm_slug column goes in a merge. scripts/test-firm-merge.mjs reads the migrations and fails if a table with such a
// column is in neither list, so a table added later cannot be forgotten.
export const MERGE_MOVED = ['firm_members', 'firm_feeds', 'firm_posts', 'firm_subscriptions', 'follows', 'firm_ratings', 'firm_invites', 'firm_stats_daily', 'leads', 'outreach',
  'marketplace_firms', 'marketplace_leads', 'marketplace_ledger', 'marketplace_reports', 'marketplace_alerts', 'marketplace_consults', 'firm_jobs', 'calls'];
export const MERGE_DROPPED = ['firm_images', 'firm_trials', 'firm_verifications', 'lawyer_photos', 'lawyer_subscriptions', 'lawyer_pay_links', 'marketplace_consult_times', 'job_scans', 'firm_calls']; // (job_scans: when a firm's website was last looked at for jobs; the kept listing keeps its own)

export const MAX_OFFICES = 8; // what a profile can list (FIRM_FIELDS.offices)

// the same street address written two ways ("116 Lisgar St #300, Ottawa, ON K2P 0C2" and "116 Lisgar Street, Suite 300, Ottawa, Canada") is not recognised, but
// a repeat with different punctuation, case or a trailing "Canada" is
const addressKey = (a) => String(a || '').toLowerCase().replace(/,?\s*canada\s*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();

// The office the duplicate becomes inside the kept profile: its city as the name, its address, and its own phone and website. null when it has no address.
export function officeFrom(f) {
  const address = String(f?.address || '').trim().slice(0, 300);
  if (!address) return null;
  const name = String(f.city || '').trim().slice(0, 80);
  const phone = /^\+?[0-9 ()\-.]{7,30}$/.test(String(f.phone || '').trim()) ? String(f.phone).trim() : '';
  const website = /^https?:\/\/[^\s]+$/i.test(String(f.website || '').trim()) && String(f.website).trim().length <= 300 ? String(f.website).trim() : '';
  const spot = Number(f.lat) && Number(f.lng) ? { lat: Number(f.lat), lng: Number(f.lng), ...(f.approxCoords ? { approx: true } : {}) } : {}; // its pin, for the map of offices
  return { ...(name ? { name } : {}), address, ...(phone ? { phone } : {}), ...(website ? { website } : {}), ...spot };
}

// The kept profile's offices with the duplicate's added. Returns { offices, added } (added is false when the address is already listed, or the duplicate has none).
export function withOffice(kept, dup) {
  const offices = Array.isArray(kept.offices) ? kept.offices.filter((o) => o && typeof o.address === 'string') : [];
  const entry = officeFrom(dup);
  if (!entry) return { offices, added: false };
  const key = addressKey(entry.address);
  if (key === addressKey(kept.address) || offices.some((o) => addressKey(o.address) === key)) return { offices, added: false };
  if (offices.length >= MAX_OFFICES) throw new HttpError(409, `This profile already lists ${MAX_OFFICES} offices, the most a profile can. Remove one first.`);
  return { offices: [...offices, entry], added: true, entry };
}

export async function mergeFirms(env, admin, fromSlug, rawInto, { asOffice = false } = {}) {
  // the listing to keep may be typed as its username (@forumlawllp, the address people see) or as its page id (the old internal address)
  const ref = await resolveListing(env, rawInto);
  if (!ref) throw new HttpError(404, `There is no listing with the username or page id "${String(rawInto ?? '').trim().slice(0, 80)}". Enter the username (for example @forumlawllp) of the listing to keep.`);
  const into = ref.slug;
  if (into === fromSlug) throw new HttpError(422, 'A listing cannot be merged into itself. Enter the username of the listing to keep.');
  const [from, keep] = await Promise.all([
    env.DB.prepare('SELECT slug, handle, name, data FROM firms WHERE slug = ?').bind(fromSlug).first(),
    env.DB.prepare('SELECT slug, name, status, data FROM firms WHERE slug = ?').bind(into).first(),
  ]);
  if (!from) throw new HttpError(404, 'Firm not found');
  if (!keep) throw new HttpError(404, `There is no listing with the username or page id "${into}". Enter the username of the listing to keep.`);

  if (await env.DB.prepare('SELECT 1 FROM firm_locations WHERE main_slug = ?').bind(fromSlug).first()) throw new HttpError(409, 'This listing has office pages of its own. Unlink them first, then merge.');
  const subs = await env.DB.prepare("SELECT COUNT(*) AS n FROM firm_subscriptions WHERE firm_slug = ? AND status IN ('active', 'past_due')").bind(fromSlug).first();
  if (subs.n) throw new HttpError(409, 'This listing has a paid Featured subscription. Move or cancel the payment first, then merge.');
  const lawyerSubs = await env.DB.prepare("SELECT COUNT(*) AS n FROM lawyer_subscriptions WHERE firm_slug = ? AND status IN ('active', 'past_due')").bind(fromSlug).first();
  if (lawyerSubs.n) throw new HttpError(409, 'A lawyer at this listing pays for an individual plan. Cancel their plan first, then merge.');

  // The duplicate's pictures: their files are deleted from storage after the merge (the rows go with the listing), so no file is left behind.
  const pictureIds = [
    ...(await env.DB.prepare('SELECT id FROM firm_images WHERE firm_slug = ?').bind(fromSlug).all()).results,
    ...(await env.DB.prepare('SELECT id FROM lawyer_photos WHERE firm_slug = ?').bind(fromSlug).all()).results,
  ].map((r) => r.id).filter(Boolean);

  // The duplicate's address, phone and website become an office of the kept profile (worked out before anything is touched, so a full profile stops the merge early).
  const dupData = JSON.parse(from.data || '{}');
  const keptData = JSON.parse(keep.data || '{}');
  const added = asOffice ? withOffice(keptData, dupData) : { offices: null, added: false };

  // People who will manage the kept listing afterwards and do not already (for the email), read before anything moves.
  const owners = (await env.DB.prepare(
    `SELECT u.email FROM firm_members m JOIN users u ON u.id = m.user_id
     WHERE m.firm_slug = ? AND m.status = 'approved' AND u.disabled = 0
       AND m.user_id NOT IN (SELECT user_id FROM firm_members WHERE firm_slug = ? AND status = 'approved')`
  ).bind(fromSlug, into).all()).results.map((r) => r.email);

  const db = env.DB;
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = on'),
    // People: someone who already has a request on the kept listing gets it approved; everyone else's approved or pending request moves over.
    db.prepare(`UPDATE firm_members SET status = 'approved', decided_at = datetime('now'), decided_by = ?
                WHERE firm_slug = ? AND status != 'approved' AND user_id IN (SELECT user_id FROM firm_members WHERE firm_slug = ? AND status = 'approved')`).bind(admin?.id ?? null, into, fromSlug),
    db.prepare("UPDATE OR IGNORE firm_members SET firm_slug = ? WHERE firm_slug = ? AND status IN ('approved', 'pending')").bind(into, fromSlug),
    // Their work: leads, outreach notes, invitations, who follows the firm, ratings.
    db.prepare('UPDATE leads SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE outreach SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE firm_invites SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE firm_jobs SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug), // the firm's job postings
    db.prepare('UPDATE OR IGNORE follows SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE OR IGNORE firm_ratings SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    // The blog feed and its posts come along only if the kept listing has no feed of its own (one feed per firm).
    db.prepare('UPDATE OR IGNORE firm_posts SET firm_slug = ? WHERE firm_slug = ? AND NOT EXISTS (SELECT 1 FROM firm_feeds WHERE firm_slug = ?)').bind(into, fromSlug, into),
    db.prepare('UPDATE OR IGNORE firm_feeds SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    // Counters add up day by day. Past payments keep their history on the kept listing.
    db.prepare('INSERT INTO firm_stats_daily (firm_slug, day, metric, k, n) SELECT ?, day, metric, k, n FROM firm_stats_daily WHERE firm_slug = ? ON CONFLICT (firm_slug, day, metric, k) DO UPDATE SET n = n + excluded.n').bind(into, fromSlug),
    db.prepare('UPDATE firm_subscriptions SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    // Lead Marketplace: the balance adds to the kept listing's, and the ledger, inquiries, reports and alerts move with it, so the balance is still the sum of the ledger.
    db.prepare('INSERT INTO marketplace_firms (firm_slug, balance) SELECT ?, balance FROM marketplace_firms WHERE firm_slug = ? ON CONFLICT (firm_slug) DO UPDATE SET balance = balance + excluded.balance').bind(into, fromSlug),
    db.prepare('DELETE FROM marketplace_firms WHERE firm_slug = ?').bind(fromSlug),
    db.prepare('UPDATE marketplace_ledger SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE marketplace_leads SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE marketplace_leads SET source_firm = ? WHERE source_firm = ?').bind(into, fromSlug),
    db.prepare('UPDATE marketplace_reports SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE OR IGNORE marketplace_alerts SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    // the Concierge's consultations follow their inquiries (the kept listing keeps its own consultation hours; a booked time that is the very same minute as one the kept listing has is left behind)
    db.prepare('UPDATE OR IGNORE marketplace_consults SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug),
    db.prepare('UPDATE OR IGNORE calls SET firm_slug = ? WHERE firm_slug = ?').bind(into, fromSlug), // calls booked on its page (the kept listing keeps its own hours and switch)
    // The duplicate goes (its leftover rows go with it), and its address, and any older address that pointed at it, now lead to the kept listing.
    ...(added.added ? [db.prepare("UPDATE firms SET data = ?, updated_at = datetime('now') WHERE slug = ?").bind(JSON.stringify({ ...keptData, offices: added.offices }), into)] : []),
    db.prepare('DELETE FROM firms WHERE slug = ?').bind(fromSlug),
    db.prepare('DELETE FROM firm_redirects WHERE old_slug = ?').bind(into),
    db.prepare('UPDATE firm_redirects SET new_slug = ? WHERE new_slug = ?').bind(into, fromSlug),
    db.prepare('INSERT OR REPLACE INTO firm_redirects (old_slug, new_slug, created_by) VALUES (?, ?, ?)').bind(fromSlug, into, admin?.id ?? null),
    // the duplicate's current public address, /<handle> (since the addresses lost their /firms/ and their city), leads to the kept page as well
    ...(from.handle && from.handle !== fromSlug && from.handle !== into
      ? [db.prepare('INSERT OR REPLACE INTO firm_redirects (old_slug, new_slug, created_by) VALUES (?, ?, ?)').bind(from.handle, into, admin?.id ?? null)] : []),
  ]);
  // the files of its pictures, now that nothing refers to them (a failure here leaves unused files, never a broken page)
  if (pictureIds.length && env.IMAGES) {
    await env.IMAGES.delete(pictureIds.map((id) => `img/${id}`)).catch((err) => console.error('merge: picture files not deleted', fromSlug, err));
    if (typeof caches !== 'undefined') for (const id of pictureIds) await caches.default.delete(imageCacheKey(id)).catch(() => {});
  }
  await audit(env, admin, 'firm.merge', 'firm', into, { from: fromSlug, fromName: from.name, into, intoName: keep.name, owners, ...(asOffice ? { office: added.added ? added.entry : null } : {}), ...(pictureIds.length ? { picturesDeleted: pictureIds.length } : {}) });
  return { slug: into, name: keep.name, from: fromSlug, owners, office: added.added ? added.entry : null, pictures: pictureIds.length };
}

// ---------------------------------------------------------------- the same firm, listed once per city
// Other listings with exactly this one's name (ignoring case and spacing): a firm that has made a listing for each city. Pending ones count too.
export async function sameNameListings(env, slug) {
  const me = await env.DB.prepare('SELECT name FROM firms WHERE slug = ?').bind(slug).first();
  if (!me || !String(me.name || '').trim()) return [];
  return (await env.DB.prepare(
    `SELECT slug, handle, city, province, status, featured FROM firms
     WHERE slug != ?1 AND status IN ('live', 'pending') AND LOWER(TRIM(name)) = LOWER(TRIM(?2)) ORDER BY province, city`
  ).bind(slug, me.name).all()).results;
}

// Folds every listing with the same name into this profile, each one's address, phone and website becoming an office of it. One at a time, so one that cannot be merged
// (it has its own paid plan or office pages) is reported and the rest still go through. Returns { merged: [{ slug, city, province, office, owners, pictures }], failed: [{ slug, error }], owners }.
export async function mergeSameName(env, admin, slug) {
  const merged = [], failed = [], owners = new Set();
  for (const l of await sameNameListings(env, slug)) {
    try {
      const r = await mergeFirms(env, admin, l.slug, slug, { asOffice: true });
      merged.push({ slug: l.slug, city: l.city, province: l.province, office: r.office, pictures: r.pictures });
      for (const e of r.owners) owners.add(e);
    } catch (err) {
      failed.push({ slug: l.slug, city: l.city, error: err instanceof HttpError ? err.message : 'Something went wrong' });
      if (!(err instanceof HttpError)) console.error('merge same name failed', l.slug, err);
    }
  }
  return { merged, failed, owners: [...owners] };
}
