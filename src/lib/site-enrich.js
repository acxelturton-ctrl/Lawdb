// Fill in what a listing is missing, from the firm's OWN website, as soon as an admin approves it: a logo and a cover picture.
//
// Rules (the same ones the one-off scripts that gave the existing firms their pictures follow):
//  - only what is missing is looked for. A logo or cover the firm uploaded, or one LawDB already has, is never replaced;
//  - only the firm's own website is read, only a public https address, with an honest user agent, and a home page its robots.txt
//    disallows for everyone is not read at all;
//  - every picture is checked like any upload (a real JPEG, PNG or WebP of a sensible size), and a cover must also look like a banner
//    photo: wide, big enough, not a logo, icon, badge or social picture (by name), and not tiny or a flat graphic (by size in bytes);
//  - it never throws: approving a listing must not wait for, or fail because of, somebody else's website. Every run is written to the
//    activity log (`site.fill`), and a picture it added is an ordinary one the owner or an admin can replace or remove.

import { getBinary, logoCandidates } from './logo-finder.js';
import { imageInfo, addImage } from './images.js';
import { audit } from './audit.js';

const IMG_ACCEPT = 'image/jpeg,image/png,image/webp,image/*;q=0.8';
const HTML_ACCEPT = 'text/html,application/xhtml+xml';
export const COVER_RULES = { minWidth: 900, minHeight: 380, minRatio: 1.25, maxRatio: 4.2, minBytes: 20 * 1024, maxBytes: 900 * 1024, tries: 6 };
export const LOGO_RULES = { minSide: 64, minLong: 128, maxRatio: 5, maxBytes: 600 * 1024, tries: 4, sources: ['logo on the page', 'site icon'] };

const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");

// ---------------------------------------------------------------- the website's rules
// Does robots.txt (the lines for everyone, or for LawDB) disallow this path? Allow lines are not read: when in doubt, the page is left alone.
export function robotsDisallows(text, path) {
  const rules = [];
  let applies = false, sawAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = raw.replace(/#.*$/, '').trim().match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (k === 'user-agent') {
      if (!sawAgent) applies = false;
      sawAgent = true;
      if (m[2].trim() === '*' || /lawdb/i.test(m[2])) applies = true;
    } else {
      sawAgent = false;
      if (applies && k === 'disallow' && m[2].trim()) rules.push(m[2].trim());
    }
  }
  // A rule is a prefix of the path; "*" stands for anything and a closing "$" for the end. We read the path without its query, so a rule about a query string ("/*?tag=*") never matches.
  // (A rule that starts with "*" used to count as "/", which disallowed every page of any Squarespace site.)
  return rules.some((r) => {
    if (r === '/') return true;
    const end = r.endsWith('$');
    const re = new RegExp('^' + (end ? r.slice(0, -1) : r).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + (end ? '$' : ''));
    return re.test(path);
  });
}

// The address to read: the website on file, https (a plain http address is upgraded), no login in it. Null when it cannot be one.
export function siteUrl(website, { allowLocal = false } = {}) {
  let raw = String(website || '').trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!(allowLocal && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) u.protocol = 'https:';
  if (u.username || u.password) return null;
  u.hash = '';
  return u.toString();
}

// ---------------------------------------------------------------- candidate pictures on the home page
// Names that are never a cover: logos, icons, badges, awards, social and payment pictures, spinners and the like.
const SKIP_NAME = /(logo|icon|favicon|sprite|avatar|badge|award|seal|trust|rating|review|star|social|facebook|linkedin|twitter|instagram|youtube|yelp|google|clio|payment|visa|mastercard|spinner|loading|placeholder|blank|pixel|1x1|transparent|arrow|bullet|button|\bmap\b|qr|signature|thumb-?nail-?small|wp-emoji|gravatar|certificate|\bbbb\b|lexpert|avvo|superlawyers|martindale|best-lawyers)/i;
const SKIP_DIR = /\/(logos?|icons?|badges?|awards?|sprites?|favicons?|social)\//i;
const HERO_CTX = /(hero|banner|slider|slide|masthead|jumbotron|splash|cover|header|featured|intro|top-?section|parallax|backdrop)/i;

// Picture addresses on the page that might be its banner, best first.
export function coverCandidates(html, base, { allowLocal = false } = {}) {
  const found = new Map();
  const add = (raw, score, { needExt = true } = {}) => {
    if (!raw) return;
    let u;
    try { u = new URL(decode(raw).trim(), base); } catch { return; }
    if (!(u.protocol === 'https:' || (allowLocal && u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname)))) return;
    if (needExt && !/\.(jpe?g|png|webp)(\?|$)/i.test(u.pathname + u.search)) return;
    let file = '';
    try { file = decodeURIComponent(u.pathname.split('/').pop() || ''); } catch { file = u.pathname.split('/').pop() || ''; }
    if (SKIP_NAME.test(file) || SKIP_DIR.test(u.pathname)) return;
    u.hash = '';
    const key = u.toString();
    if (!found.has(key) || found.get(key) < score) found.set(key, score);
  };
  const best = (srcset) => {
    const parts = String(srcset || '').split(',').map((p) => p.trim().split(/\s+/)).filter((p) => p[0]);
    parts.sort((a, b) => (parseInt(b[1], 10) || 0) - (parseInt(a[1], 10) || 0));
    return parts[0] && parts[0][0];
  };
  const head = html.slice(0, 600_000);
  // the picture the firm chose to be shown when its page is shared
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    const prop = (t.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    const content = (t.match(/\bcontent\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (/^(og:image(:url|:secure_url)?|twitter:image(:src)?)$/i.test(prop)) add(content, 50, { needExt: false });
  }
  let order = 0;
  for (const m of head.matchAll(/<img\b[^>]*>/gi)) {
    const t = m[0];
    order++;
    const get = (a) => (t.match(new RegExp(`\\b${a}\\s*=\\s*"([^"]*)"|\\b${a}\\s*=\\s*'([^']*)'`, 'i')) || []).slice(1).find(Boolean);
    const src = best(get('srcset') || get('data-srcset')) || get('data-src') || get('data-lazy-src') || get('data-original') || get('src');
    const ctx = head.slice(Math.max(0, m.index - 320), m.index);
    const w = parseInt(get('width') || '0', 10), h = parseInt(get('height') || '0', 10);
    if ((w && w < 400) || (h && h < 200)) continue;
    add(src, (HERO_CTX.test(`${ctx} ${get('class') || ''} ${get('id') || ''}`) ? 60 : 20) + (w >= 900 ? 15 : 0) - Math.min(order, 20));
  }
  for (const m of head.matchAll(/url\(\s*["']?([^"')\s]+\.(?:jpe?g|png|webp)[^"')\s]*)["']?\s*\)/gi)) add(m[1], 55 - Math.min(m.index / 4000, 20));
  for (const m of head.matchAll(/\b(?:data-bg|data-background|data-background-image|poster)\s*=\s*"([^"]+\.(?:jpe?g|png|webp)[^"]*)"/gi)) add(m[1], 58);
  for (const m of head.matchAll(/"image"\s*:\s*"([^"]+)"/g)) add(m[1], 30);
  return [...found].sort((a, b) => b[1] - a[1]).map(([url, score]) => ({ url, score }));
}

// ---------------------------------------------------------------- choosing the pictures
// Does this file look like a banner photo for the top of a page? (pure; the numbers are COVER_RULES)
export function coverFits(info, bytes) {
  if (!info || !bytes) return false;
  if (bytes < COVER_RULES.minBytes || bytes > COVER_RULES.maxBytes) return false;
  if (info.width < COVER_RULES.minWidth || info.height < COVER_RULES.minHeight) return false;
  const ratio = info.width / info.height;
  return ratio >= COVER_RULES.minRatio && ratio <= COVER_RULES.maxRatio;
}

// Does this file look like a logo? Big enough to be seen, not a sliver. (pure; the numbers are LOGO_RULES)
export function logoFits(info, bytes) {
  if (!info || !bytes || bytes > LOGO_RULES.maxBytes) return false;
  const short = Math.min(info.width, info.height), long = Math.max(info.width, info.height);
  return short >= LOGO_RULES.minSide && long >= LOGO_RULES.minLong && long / short <= LOGO_RULES.maxRatio;
}

export async function pickCover(env, html, pageUrl, { get = getBinary, allowLocal = false, skip = new Set() } = {}) {
  for (const c of coverCandidates(html, pageUrl, { allowLocal }).filter((x) => !skip.has(x.url)).slice(0, COVER_RULES.tries)) {
    try {
      const { url, bytes, truncated } = await get(env, c.url, { maxBytes: COVER_RULES.maxBytes + 1, accept: IMG_ACCEPT });
      if (truncated) continue;
      const info = imageInfo(bytes);
      if (coverFits(info, bytes.length)) return { url, bytes, info };
    } catch { /* that candidate is not usable; try the next */ }
  }
  return null;
}

export async function pickLogo(env, html, pageUrl, { get = getBinary } = {}) {
  const list = logoCandidates(html, pageUrl).filter((c) => LOGO_RULES.sources.includes(c.source)).slice(0, LOGO_RULES.tries);
  for (const c of list) {
    try {
      const { url, bytes, truncated } = await get(env, c.url, { maxBytes: LOGO_RULES.maxBytes + 1, accept: IMG_ACCEPT });
      if (truncated) continue;
      const info = imageInfo(bytes);
      if (logoFits(info, bytes.length)) return { url, bytes, info, source: c.source };
    } catch { /* that candidate is not usable; try the next */ }
  }
  return null;
}

// ---------------------------------------------------------------- the whole job
const asRequest = (kind, name, bytes) => new Request(`https://lawdb.invalid/?kind=${kind}&alt=${encodeURIComponent(name.slice(0, 120))}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes });
const hasImage = async (env, slug, kind) => !!(await env.DB.prepare('SELECT 1 AS x FROM firm_images WHERE firm_slug = ? AND kind = ?').bind(slug, kind).first());

// Looks at the firm's website and adds the logo and/or cover it is missing. `actor` is the admin who approved it. Returns what happened
// (never throws): { skipped } when there was nothing to do, otherwise { logo, cover, note } where each is the address used, or null.
export async function fillFromSite(env, actor, slug, { get = getBinary, save = addImage } = {}) {
  const result = { logo: null, cover: null };
  try {
    const row = await env.DB.prepare('SELECT status, data FROM firms WHERE slug = ?').bind(slug).first();
    if (!row || row.status !== 'live') return { skipped: 'not a live listing' };
    const firm = JSON.parse(row.data);
    // logoChecked: a person looked and its website has no usable logo (only other people's), so none is picked from there again
    const needLogo = !(firm.src || firm.logoUrl || firm.logoChecked) && !(await hasImage(env, slug, 'logo'));
    const needCover = !firm.heroImage && !(await hasImage(env, slug, 'cover'));
    if (!needLogo && !needCover) return { skipped: 'nothing is missing' };

    const allowLocal = env.DEV_ECHO_LINK === '1';
    const site = siteUrl(firm.website, { allowLocal });
    if (!site) return { skipped: 'no website on file' };

    // the website's own rule: a home page robots.txt disallows for everyone is not read
    try {
      const origin = new URL(site).origin;
      const robots = await get(env, `${origin}/robots.txt`, { maxBytes: 100_000, accept: 'text/plain' });
      if (robotsDisallows(new TextDecoder().decode(robots.bytes), new URL(site).pathname || '/')) {
        result.note = 'the website asks not to be read';
        await audit(env, actor, 'site.fill', 'firm', slug, { ...result, site: site.slice(0, 200) });
        return result;
      }
    } catch { /* no robots.txt, or the site did not answer it: carry on */ }

    let page;
    try { page = await get(env, site, { maxBytes: 600_000, accept: HTML_ACCEPT }); }
    catch (err) {
      result.note = `the website could not be read (${String(err.message || err).slice(0, 80)})`;
      await audit(env, actor, 'site.fill', 'firm', slug, { ...result, site: site.slice(0, 200) });
      return result;
    }
    const html = new TextDecoder('utf-8').decode(page.bytes);
    const name = String(firm.name || slug);

    let logo = null;
    if (needLogo) {
      logo = await pickLogo(env, html, page.url, { get });
      if (logo && !(await hasImage(env, slug, 'logo'))) {
        await save(env, actor, slug, asRequest('logo', `${name} logo`, logo.bytes), { admin: true });
        result.logo = logo.url;
      }
    }
    if (needCover) {
      // the picture just taken as the logo is not also the cover
      const cover = await pickCover(env, html, page.url, { get, allowLocal, skip: new Set(logo ? [logo.url] : []) });
      if (cover && !(await hasImage(env, slug, 'cover'))) {
        await save(env, actor, slug, asRequest('cover', name, cover.bytes), { admin: true });
        result.cover = cover.url;
      }
    }
    const missed = [needLogo && !result.logo && 'logo', needCover && !result.cover && 'cover'].filter(Boolean);
    if (missed.length) result.note = `no suitable ${missed.join(' or ')} found on the website`;
    await audit(env, actor, 'site.fill', 'firm', slug, { logo: result.logo, cover: result.cover, note: result.note || null, site: site.slice(0, 200) });
    return result;
  } catch (err) {
    console.error('fill from site failed', slug, err);
    return { ...result, note: 'something went wrong while reading the website' };
  }
}
