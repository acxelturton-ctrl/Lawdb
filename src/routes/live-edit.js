// The "live editor" page: the firm's real profile page, drawn exactly as visitors see it (same renderer, same styles), for the signed-in owner to edit in place.
// GET /api/account/firms/:slug/live-preview  (an approved owner of that firm only; it works for a firm that is not live yet, which the public page does not)
// The page is shown in a frame inside the dashboard (account/live-editor.js). Two things are added to it: a small stylesheet and the editing script
// (account/live-frame.js). Nothing here is cached and nothing here is indexed. Nothing is saved by this route; saving goes through PATCH /api/account/firms/:slug.
import { json, NO_STORE, HttpError } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { renderFirmPage } from '../render/firm-page.js';
import { getVerification, publicView } from '../lib/verification.js';
import { siblingsOf } from '../lib/locations.js';
import { firmStats } from '../lib/firm-stats.js';
import { listArticles } from '../lib/articles.js';
import { liveJobsOfFirm } from '../lib/jobs.js';

// JSON that is safe inside a <script> element
const forScript = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// Nothing done on such a copy is counted as a visit (the page's own counter sends with sendBeacon), and no advertising loads. The saved page parts use addresses like ../site.css,
// written for a page one level down from the site's root; this page is deeper, so they become absolute.
const still = (html) => html
  .replace(/<script async src="https:\/\/pagead2\.googlesyndication\.com[^>]*><\/script>/, '')
  .replace(/(href|src)="\.\.\//g, '$1="/')
  .replace('</head>', '<meta name="robots" content="noindex,nofollow">\n<script>navigator.sendBeacon=function(){return true};</script>\n</head>')
  .replace(/<link rel="canonical"[^>]*>/, '');

const shown = (html) => new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'x-robots-tag': 'noindex, nofollow',
      'referrer-policy': 'same-origin',
    },
  });

// The profile as visitors see it (or will see it, for a listing that is not live yet).
async function draw(env, url, slug) {
  const row = await env.DB.prepare('SELECT slug, handle, data, hours, about, status, featured FROM firms WHERE slug = ?').bind(slug).first();
  if (!row) throw new HttpError(404, 'Firm not found');

  const firm = { ...JSON.parse(row.data), about: row.about || '', ...(row.handle ? { handle: row.handle } : {}) };
  const hours = row.hours ? JSON.parse(row.hours) : null;
  const photos = (await env.DB.prepare("SELECT id, alt FROM firm_images WHERE firm_slug = ? AND kind = 'photo' ORDER BY created_at, id").bind(slug).all()).results;
  const verified = publicView(await getVerification(env, slug));
  const articles = await listArticles(env, slug).catch(() => []);
  const jobs = await liveJobsOfFirm(env, slug).catch(() => []);
  const origin = env.SITE_ORIGIN || url.origin;
  const html = renderFirmPage({
    firm, hours, images: photos, articles, jobs,
    nearby: [], // other firms' suggestions are not part of this firm's own page, so none are shown while editing
    locations: await siblingsOf(env, slug).catch(() => []),
    stats: await firmStats(env, firm).catch(() => null),
    verified, view: null, managed: true, origin,
  });
  if (html === null) throw new HttpError(404, 'Nothing to show');
  return { html: still(html), firm, row };
}

export async function livePreview({ request, env, params, url }) {
  const user = await requireUser(env, request);
  const slug = params.slug;
  const member = await env.DB.prepare("SELECT 1 FROM firm_members WHERE user_id = ? AND firm_slug = ? AND status = 'approved'").bind(user.id, slug).first();
  if (!member) throw new HttpError(403, 'You do not manage this firm');
  let { html, firm, row } = await draw(env, url, slug);

  // What the editing script needs to know: the values as saved now, and whether the firm has the Featured pictures. (Only this owner sees it.)
  const boot = {
    slug, featured: !!row.featured, status: row.status, hasBooking: !!firm.bookingUrl,
    firm: { name: firm.name || '', about: firm.about || '', phone: firm.phone || '', website: firm.website || '', address: firm.address || '', tags: Array.isArray(firm.tags) ? firm.tags : [] },
  };
  // the editing script and styles; the page keeps every other script it has, but nothing in it can navigate or send anything while it is being edited (the script sees to that)
  html = html
    .replace('</head>', '<link rel="stylesheet" href="/account/live-frame.css">\n</head>')
    .replace('</body>', `<script>window.LW_EDIT=${forScript(boot)};</script>\n<script src="/account/live-frame.js"></script>\n</body>`);

  return shown(html);
}

// GET /api/admin/firms/:slug/preview: the same page for the admin, to look at a listing before approving it. Nothing can be edited on it.
export async function adminPreview({ request, env, params, url }) {
  await requireAdmin(env, request);
  return shown((await draw(env, url, params.slug)).html);
}
