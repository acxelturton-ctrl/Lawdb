// One address per page. Old addresses (".html", the old /services/... pages, the old /legal-news pages) are sent to the
// new clean address with a permanent (301) redirect, so search engines move the page and its history over.
const SERVICES = { business: 'business-lawyers', criminal: 'criminal-defence-lawyers', employment: 'employment-lawyers', family: 'family-lawyers', immigration: 'immigration-lawyers', injury: 'personal-injury-lawyers', litigation: 'litigation-lawyers', realestate: 'real-estate-lawyers', traffic: 'traffic-ticket-lawyers', wills: 'wills-estate-lawyers' };
const PROVINCE = { '': 'ontario', 'bc-': 'british-columbia', 'qc-': 'quebec' };

// Returns the clean path for an old path, or null when the path is already right (or is not ours to move).
export function cleanPath(pathname) {
  if (/^\/(api|admin|account|img)\//.test(pathname)) return null;
  let p = pathname;
  if (p.endsWith('.html')) p = p.slice(0, -5);
  if (p.endsWith('/index')) p = p.slice(0, -5) || '/';
  if (p === '/index') p = '/';
  const svc = /^\/services\/(bc-|qc-)?([a-z]+)$/.exec(p);
  if (svc && SERVICES[svc[2]]) p = `/${PROVINCE[svc[1] || '']}/${SERVICES[svc[2]]}`;
  else if (p === '/legal-news') p = '/news';
  else if (/^\/add\/?$/.test(p)) p = '/list-your-firm'; // lawdb.ca/add: the short address to say on the phone or print on a card
  else if (/^\/ontario\/sudbury\/?$/.test(p)) p = '/ontario/greater-sudbury/'; // one page for the city, not two that compete (28 December 2026)
  return p === pathname ? null : p;
}

// Full redirect response for a request URL, or null.
export function legacyRedirect(url) {
  const to = cleanPath(url.pathname);
  return to ? Response.redirect(url.origin + to + url.search, 301) : null;
}

// The live site is https only. A request that arrives over plain http for lawdb.ca (or www.lawdb.ca) is sent to the https address of lawdb.ca in ONE permanent step, so
// there is no http copy of any page for a search engine to find (and no chain: www and http are fixed together). Only for the live site's own host: testing on this
// computer over http is left alone, and so is a request that is not a plain read.
export function httpsRedirect(request, url, env) {
  if (url.protocol !== 'http:' || (request.method !== 'GET' && request.method !== 'HEAD')) return null;
  let site;
  try { site = new URL(env.SITE_ORIGIN).hostname.toLowerCase(); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (!site || (host !== site && host !== `www.${site}`)) return null;
  return new Response(null, { status: 301, headers: { location: `https://${site}${url.pathname}${url.search}`, 'cache-control': 'public, max-age=3600' } });
}

// Tells browsers to use https for lawdb.ca from now on (a year), only on an https answer for the live host. Not for sub-domains, not "preload": nothing here
// that cannot be undone by waiting a year. Returns the response with the header added (answers from the static files cannot be changed, so it is copied).
export function withHsts(response, url, env) {
  if (url.protocol !== 'https:') return response;
  let site;
  try { site = new URL(env.SITE_ORIGIN).hostname.toLowerCase(); } catch { return response; }
  if (url.hostname.toLowerCase() !== site || response.status === 101) return response;
  const out = new Response(response.body, response);
  out.headers.set('strict-transport-security', 'max-age=31536000');
  return out;
}
