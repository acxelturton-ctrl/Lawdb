// What is waiting for the admin: shared by the admin home (src/routes/admin-home.js), the Leads page and Approvals, so a number on one is always the length of the list on the other.
import { adminEmails } from './auth.js';

// A message to a firm nobody can be told about (the same rule as createLead): no approved owner other than the admin, and no enquiry address on a Featured page.
// Uses the table alias `f` for the firm, and one placeholder for each admin address.
export function passOnRule(env) {
  const admins = [...adminEmails(env)];
  return { admins, sql: `(f.slug IS NOT NULL AND NOT (f.featured = 1 AND COALESCE(f.enquiry_email, '') != '') AND NOT EXISTS (SELECT 1 FROM firm_members m JOIN users u ON u.id = m.user_id
     WHERE m.firm_slug = f.slug AND m.status = 'approved' AND u.disabled = 0 AND lower(u.email) NOT IN (${admins.map(() => '?').join(',')})))` };
}

// Firms to call: approved since the setup call came in, none booked, and nobody has phoned them yet. A firm stays until it is ticked as called: a list that drops people by itself
// after some days loses the ones nobody got to. Uses `m` (firm_members), `u` (users) and `f` (firms).
export const CALL_SINCE = '2026-12-14';
export function toCallRule(env) {
  const admins = [...adminEmails(env)];
  return { admins, sql: `(m.status = 'approved' AND m.called_at IS NULL AND u.call_at IS NULL AND u.disabled = 0 AND f.status = 'live' AND m.decided_at >= '${CALL_SINCE}'
     AND lower(u.email) NOT IN (${admins.map(() => '?').join(',')}))` };
}
