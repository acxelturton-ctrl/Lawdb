// GET /api/admin/home: the first screen of the admin. What needs doing today (each with a few names, so it reads as a list of people and not of numbers), and today's numbers.
import { json, NO_STORE } from '../lib/http.js';
import { requireAdmin } from '../lib/auth.js';
import { passOnRule, toCallRule } from '../lib/admin-todo.js';
import { torontoDay, dayAgo } from '../lib/stats.js';

// `of` is how many different firms the count is about (two messages can be for one firm)
const list = (r) => ({ n: r.results[0]?.total || 0, of: r.results[0]?.firms ?? r.results[0]?.total ?? 0, names: r.results.map((x) => x.name) });

export async function home({ request, env }) {
  await requireAdmin(env, request);
  const db = env.DB, pass = passOnRule(env), call = toCallRule(env), today = torontoDay(), yesterday = dayAgo(1);
  const [waiting, passOn, toCall, calls, weeks, visits, people, held] = await db.batch([
    db.prepare("SELECT f.name, COUNT(*) OVER () AS total FROM firm_members m JOIN firms f ON f.slug = m.firm_slug WHERE m.status = 'pending' ORDER BY m.id LIMIT 3"),
    db.prepare(`SELECT f.name, SUM(COUNT(*)) OVER () AS total, COUNT(*) OVER () AS firms FROM leads l JOIN firms f ON f.slug = l.firm_slug WHERE l.status = 'new' AND ${pass.sql} GROUP BY f.slug ORDER BY MAX(l.id) DESC LIMIT 3`).bind(...pass.admins),
    db.prepare(`SELECT name, COUNT(*) OVER () AS total FROM (SELECT MIN(f.name) AS name, MAX(m.decided_at) AS at FROM firm_members m JOIN users u ON u.id = m.user_id JOIN firms f ON f.slug = m.firm_slug WHERE ${call.sql} GROUP BY m.user_id) ORDER BY at DESC LIMIT 3`).bind(...call.admins),
    db.prepare("SELECT u.call_at AS at, COALESCE(NULLIF(u.name, ''), MIN(m.contact_name)) AS person, MIN(f.name) AS firm, MIN(f.slug) AS slug FROM users u JOIN firm_members m ON m.user_id = u.id AND m.status != 'rejected' JOIN firms f ON f.slug = m.firm_slug WHERE julianday(u.call_at) > julianday('now', '-30 minutes') GROUP BY u.id ORDER BY u.call_at LIMIT 5"),
    db.prepare("SELECT f.slug, f.name, t.ends_at AS at FROM firm_trials t JOIN firms f ON f.slug = t.firm_slug WHERE t.status = 'active' AND t.ends_at <= datetime('now', '+3 days') ORDER BY t.ends_at LIMIT 5"),
    db.prepare("SELECT day, COALESCE(SUM(CASE WHEN kind = 'visit' THEN n END), 0) AS visits, COALESCE(SUM(CASE WHEN kind = 'ev' THEN n END), 0) AS clicks FROM stats_daily WHERE day IN (?, ?) AND kind IN ('visit', 'ev') GROUP BY day").bind(today, yesterday),
    db.prepare("SELECT (SELECT COUNT(*) FROM users WHERE created_at > datetime('now', '-7 days')) AS accounts, (SELECT COUNT(*) FROM leads WHERE created_at > datetime('now', '-7 days') AND status != 'spam') AS leads"),
    // booking switched itself off after two missed calls: only the admin turns it back on, after talking to them
    db.prepare("SELECT f.slug, f.name FROM firm_calls c JOIN firms f ON f.slug = c.firm_slug WHERE c.state = 'held' AND f.status = 'live' ORDER BY c.updated_at DESC LIMIT 5"),
  ]);
  const day = (d) => { const x = visits.results.find((r) => r.day === d); return { visits: x?.visits || 0, clicks: x?.clicks || 0 }; };
  return json({ waiting: list(waiting), passOn: list(passOn), toCall: list(toCall), calls: calls.results, weeks: weeks.results, held: held.results, today: day(today), yesterday: day(yesterday), week: people.results[0] }, 200, NO_STORE);
}
