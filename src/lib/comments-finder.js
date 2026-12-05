// Testimonials for a firm that has just been approved: look on the firm's OWN website for comments it publishes itself, and show them under "What clients say".
// This is the same reading that scripts/find-firm-comments.py did for the first 1,193 firms, run by the Worker for one firm at a time, as soon as an admin approves a listing
// (src/routes/admin.js, next to the logo and cover finder in src/lib/site-enrich.js) and by the admin's "Look now" button.
//
// Rules (the same ones as the script and as the pictures):
//  - only the firm's own website is read, a public https address, with an honest user agent; robots.txt is honoured (a page it disallows for everyone is not read);
//    at most 4 requests (robots.txt, the home page, and up to two pages that look like a testimonials or reviews page);
//  - only what a firm publishes in a machine-readable way, or in an obvious testimonial block, is taken ("easily found"): schema.org Review markup (JSON-LD), microdata
//    (itemprop="reviewBody"), and testimonial / review blocks and block quotes in the page. Review widgets that draw their comments with JavaScript cannot be read and are
//    left alone. Google, Yelp, Avvo and Facebook are never read;
//  - a comment must read like a client's own words (first person, something positive), not a heading, an award, a case study or a line of boilerplate;
//  - every candidate then goes through cleanComments (src/lib/comments.js): the site's own text rules (nothing law societies' rules restrict, no links, phone numbers, or
//    sensitive stories), a source on the firm's own website, at most three, a reviewer shown by first name and last initial. A firm that already has comments, or whose
//    record says commentsOff, is never touched;
//  - it never throws: approving a listing must not wait for, or fail because of, somebody else's website. Every run is written to the activity log (`site.comments`).
import { getBinary } from './logo-finder.js';
import { robotsDisallows, siteUrl } from './site-enrich.js';
import { cleanComments } from './comments.js';
import { audit } from './audit.js';

const HTML_ACCEPT = 'text/html,application/xhtml+xml';
const MAX_PAGES = 3;          // the home page and two more
const MAX_CANDIDATES = 6;     // what is handed to cleanComments

const PAGE_HINT = /t[ée]moignage|avis[-_ ]?(client|des[-_ ]clients)?|commentaires?[-_ ]?(client|des)|ce que (disent )?(nos )?clients|nos[-_ ]clients|testimonial|review|client[-_ ]?(feedback|stories|says|comments|voices)|what[-_ ]?(our[-_ ]?)?clients|success[-_ ]?stor|kind[-_ ]?words|praise|reputation|feedback/i;
const PAGE_SKIP = /blog|news|article|\/20\d\d\/|tag\/|category|privacy|terms|login|career|\.pdf|wp-content|sitemap|cart|shop/i;
const BLOCK_CLASS = /t[ée]moignage|avis|testimonial|review|feedback|client[-_]?(say|quote|story|comment)|quote|praise/i;
const BLOCK_CLASS_SKIP = /review[-_]?(title|heading|header|link|button|btn|form|count|summary|cta|badge|logo|rating-summary|stars?)$|reviews?[-_]?(section|wrapper|container|list|grid|slider|carousel)$|reviewer|write[-_]?a[-_]?review/i;
const PRESS = /meilleur(s|es)? (cabinet|avocat)|palmar[eè]s|prix |laur[ée]at|best (law )?firms?|best lawyers|lexpert|chambers|globe and mail|canadian lawyer|legal 500|ranked|top[- ]\d+|award|winner|recogni[sz]ed|listed (in|as)|member of|accredited|certified specialist|rated (by|in)/i;
const BOILERPLATE = /[ée]crire un avis|laisser un avis|tous les avis|lire plus|cliquez ici|tous droits r[ée]serv[ée]s|politique de confidentialit[ée]|write a review|leave (us )?a review|read more reviews|see all reviews|view all reviews|click here|cookie|privacy policy|©|all rights reserved|schedule a (free )?consultation|call us|contact us|results may vary|past results|do not constitute|attorney advertising|lorem ipsum|add your review|submit your review|reviews? from|powered by|average rating/i;
const UI_TEXT = /^(don'?t just take our word|what (our )?clients|hear from|learn more|read (all|more)|client experience|public review|★|posted on|testimonials?\b|reviews?\b|see what|our clients (say|consistently)|clients? (say|love)|ce que (disent )?(nos )?clients|t[ée]moignages?\b|lire (tous|plus))|trustindex verifies|public review theme|\bread (all|more) testimonials/i;
const FIRST_PERSON = /\b(I|I'm|I've|I'd|I’m|I’ve|I’d|my|me|we|we're|we've|our|us|myself|je|j'|j’|mon|ma|mes|nous|notre|nos|moi)\b/i;
const POSITIVE = /recommend|excellent|professional|helpful|great|amazing|thank|grateful|outstanding|knowledgeable|responsive|friendly|caring|best|happy|impress|patient|compassion|honest|trust|fantastic|wonderful|supportive|exceptional|appreciate|satisfied|pleasure|efficient|reliable|thorough|perfect|incredible|brilliant|stress|relief|worth|confident|comfortable|clear|recommande|merci|professionnel|comp[ée]tent|rapide|efficace|[ée]coute|satisf|disponible|rigoureu|humain|bienveillan|remercie|rassur|exceptionnel|formidable|g[ée]nial/i;

// Stricter than the offline script, because nobody looks at these before they go live: the words must be a client's (I, my, me; or we, our, us together with something the firm
// DID for them), and a line that reads like the firm describing itself is out. A class name must say testimonial or review (not just "quote": a "get a free quote" box).
const SINGULAR = /\b(I|I'm|I've|I'd|I\u2019m|I\u2019ve|I\u2019d|my|me|myself|je|j'|j\u2019|mon|ma|mes|moi)\b/i;
const PLURAL = /\b(we|we're|we've|our|us|nous|notre|nos)\b/i;
const EXPERIENCE = /\b(was|were|had|helped|handled|explained|answered|worked|made|took|guided|walked|kept|got|recommend\w*|thank\w*|remerci\w*|recommande|merci)\b/i;
const BLURB = /\b(we|our (firm|team|lawyers?|attorneys?|services?|practice|office))\s+(offer|provide|specializ\w*|represent|handle|focus|help (clients|individuals|families|businesses)|are (a|an|committed|dedicated|here|proud))|\b(free consultation|contact (us|our)|learn more|get in touch|years of experience|areas? of (law|practice)|practice areas?|our lawyers?|our attorneys?|lawyers? (in|for|who))\b/i;
const TESTIMONIAL_CLASS = /testimonial|t[ée]moignage|review|feedback|client[-_]?(say|quote|story|comment)/i;

const words = (s) => (String(s).match(/[\p{L}\p{N}'’-]+/gu) || []).length;
export const squash = (s) => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', icirc: 'î', ocirc: 'ô', ucirc: 'û', laquo: '«', raquo: '»' };
// The page's bytes as text: the character set the page itself names (a few law firm sites are still windows-1252), else UTF-8. A comment with a broken character is dropped.
export function decodeHtml(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const cs = (head.match(/<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i) || head.match(/content-type[^>]+charset\s*=\s*([\w-]+)/i) || [])[1];
  try { return new TextDecoder(cs || 'utf-8').decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
}
export const decode = (s) => String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

// ---------------------------------------------------------------- reading a page
// 'Great lawyer, very kind. - Maria G.' -> ['Great lawyer, very kind.', 'Maria G.']
export function splitAuthor(text) {
  const m = text.match(/^(.{30,}?[.!?”"’'])\s*[-–—~]\s*(\p{Lu}[\p{L}.'’ -]{1,40})$/su);
  return m ? [m[1], m[2]] : [text, ''];
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const DROP = new Set(['select', 'option', 'button', 'form']);   // (script, style and the like are cut out before the scan)
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : ''; };

// The text blocks of a page that could be a client's comment: block quotes, elements whose class or id says testimonial or review, and itemprop="reviewBody".
// A small scanner instead of a DOM (the Worker has none): it keeps the text of each such element, skips navigation, header and footer, and keeps only the
// innermost block when blocks are nested. Returns [{ text, tag, cls, body (itemprop), cite (has a cite or footer inside) }].
export function readBlocks(html) {
  const src = String(html || '').slice(0, 900_000).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const stack = [];                  // open elements: { name, cls, start, block, microdata, cite }
  let text = '';
  const nodes = [];                  // where each piece of text sits in `text`
  const blocks = [];
  let drop = 0;                      // depth inside script/style/...
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) { if (!drop) { const d = decode(m[4]); if (d.trim()) nodes.push({ s: text.length, e: text.length + d.length }); text += d; } continue; }
    const closing = m[1] === '/', name = m[2].toLowerCase(), rest = m[3] || '';
    if (!closing) {
      if (VOID.has(name) || /\/\s*$/.test(rest)) { if (name === 'br' && !drop) text += ' '; continue; }
      if (DROP.has(name)) { drop++; stack.push({ name, drop: true }); continue; }
      const cls = `${attr(rest, 'class')} ${attr(rest, 'id')}`.trim();
      const microdata = /\breviewBody\b/i.test(attr(rest, 'itemprop'));
      const block = name === 'blockquote' || microdata || (BLOCK_CLASS.test(cls) && !BLOCK_CLASS_SKIP.test(cls));
      const skip = name === 'nav' || name === 'footer' || name === 'header' || name === 'aside';
      if (!drop) text += ' ';
      stack.push({ name, cls, start: text.length, block, microdata, skip, cite: false });
      if ((name === 'cite' || name === 'footer') && stack.length > 1) for (const p of stack) p.cite = true;
    } else {
      let i = stack.length - 1;
      while (i >= 0 && stack[i].name !== name) i--;
      if (i < 0) continue;                                   // a closing tag with no opening one
      while (stack.length > i + 1) stack.pop();              // unclosed children (an li, a p) end here
      const el = stack.pop();
      if (el.drop) { drop--; continue; }
      text += ' ';
      if (el.block && !stack.some((p) => p.skip) && !el.skip) blocks.push({ tag: el.name, cls: el.cls, body: el.microdata, cite: el.cite, start: el.start, end: text.length, text: squash(text.slice(el.start)), chunks: nodes.filter((n) => n.s >= el.start).map((n) => squash(text.slice(n.s, n.e))).filter(Boolean) });
    }
  }
  // only the innermost block: a block with another block inside it that has a comment's worth of words is a container, not the comment
  return blocks.filter((b) => !blocks.some((c) => c !== b && c.start >= b.start && c.end <= b.end && (c.start > b.start || c.end < b.end) && words(c.text) >= 12))
    .map(({ text: t, tag, cls, body, cite, chunks }) => ({ text: t, tag, cls, body, cite, chunks }));
}

// A reviewer's name that sits in its own element at the start or the end of the block ("Maria Gonzalez" above or below the words): 1 to 4 capitalised words, no digits,
// no sentence punctuation. Returns [words, author]; the block is left whole when no such piece is there.
const NAME = /^(?:(?:Mr|Mrs|Ms|Dr|Mme|M)\.?\s+)?(?:\p{Lu}[\p{L}'’-]*\.?)(?:\s+(?:\p{Lu}[\p{L}'’-]*\.?|de|la|van|von|da)){0,3}$/u;
export function splitNameChunk(chunks, whole) {
  if (!Array.isArray(chunks) || chunks.length < 2) return [whole, ''];
  const isName = (c) => c.length <= 40 && !/[\d@:/,!?]/.test(c) && NAME.test(c) && c.split(/\s+/).length <= 4;
  const first = chunks[0], last = chunks[chunks.length - 1];
  if (isName(first)) { const rest = squash(chunks.slice(1).join(' ')); if (words(rest) >= 8) return [rest, first]; }
  if (isName(last)) { const rest = squash(chunks.slice(0, -1).join(' ')); if (words(rest) >= 8) return [rest, last]; }
  return [whole, ''];
}

// schema.org Review markup (JSON-LD): [{ text, author }]
export function jsonLdReviews(html) {
  const out = [];
  const scripts = [...String(html || '').matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)];
  const walk = (n) => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!n || typeof n !== 'object') return;
    const type = Array.isArray(n['@type']) ? n['@type'].join(' ') : String(n['@type'] || '');
    if (/Review/.test(type) && typeof n.reviewBody === 'string') {
      const a = n.author;
      out.push({ text: squash(decode(n.reviewBody)), author: squash(typeof a === 'object' && a ? String(a.name || '') : typeof a === 'string' ? a : '') });
    }
    for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v);
  };
  for (const s of scripts) {
    const raw = s[1].trim();
    let data = null;
    try { data = JSON.parse(raw); } catch { try { data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { /* not readable */ } }
    if (data) walk(data);
  }
  return out;
}

// The links on a page that look like a testimonials or reviews page: same site, https, not a blog post. Best two first.
export function candidateLinks(html, base) {
  let origin = '';
  try { origin = new URL(base).hostname.replace(/^www\./, ''); } catch { return []; }
  const found = new Map();
  for (const m of String(html || '').slice(0, 600_000).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(m[1], 'href');
    if (!href || /^(#|mailto:|tel:|javascript:)/i.test(href)) continue;
    let u;
    try { u = new URL(href.split('#')[0], base); } catch { continue; }
    if (u.protocol !== 'https:' || u.hostname.replace(/^www\./, '') !== origin || u.pathname === '/' || u.pathname === '') continue;
    const label = squash(decode(m[2].replace(/<[^>]*>/g, ' '))).slice(0, 60);
    if (PAGE_SKIP.test(u.pathname) || u.pathname.split('/').filter(Boolean).length > 3) continue;
    if (PAGE_HINT.test(u.pathname) || PAGE_HINT.test(label)) {
      const rank = /testimonial|review|t[ée]moignage|avis/i.test(u.pathname + label) ? 0 : 1;
      const key = `${u.protocol}//${u.host}${u.pathname}`;
      if (!found.has(key)) found.set(key, rank);
    }
  }
  return [...found].sort((a, b) => a[1] - b[1]).map(([u]) => u).slice(0, 2);
}

// A client's own words, not a heading, a case study, a corporate blurb or text copied from elsewhere (pure).
export function genuine(text) {
  // "your family" is the firm talking to a visitor, not a client talking about the firm
  const clientVoice = SINGULAR.test(text) || (PLURAL.test(text) && EXPERIENCE.test(text) && !/\byour\b/i.test(text));
  return !UI_TEXT.test(text) && clientVoice && POSITIVE.test(text) && !BLURB.test(text);
}

// The candidates on one page, best source first: [{ text, author }]. `onReviewsPage` says the page's own address looks like a testimonials page, where a plain block
// quote counts; on an ordinary page a stray quotation does not.
export function candidatesOnPage(html, { onReviewsPage = false } = {}) {
  const out = [];
  const seen = new Set();
  const add = (text, author) => {
    const n = words(text);
    if (n < 8 || n > 200 || text.includes('\uFFFD') || BOILERPLATE.test(text) || PRESS.test(text.slice(0, 90)) || PRESS.test(author)) return;
    const key = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ text, author });
  };
  for (const r of jsonLdReviews(html)) add(r.text, r.author);
  for (const b of readBlocks(html)) {
    const n = words(b.text);
    if (b.body) { if (n >= 8) add(b.text, ''); continue; }                                        // microdata
    if (b.tag === 'blockquote' && !onReviewsPage && !b.cite && !TESTIMONIAL_CLASS.test(b.cls)) continue; // a stray quotation on an ordinary page
    if (b.tag !== 'blockquote' && !TESTIMONIAL_CLASS.test(b.cls)) continue;                          // a class that merely says "quote" or "praise" is not enough
    if (n < 12 || n > 170) continue;
    const [named, nameChunk] = splitNameChunk(b.chunks, b.text);
    const [body, author] = nameChunk ? [named, nameChunk] : splitAuthor(b.text);
    add(body, author);
  }
  return out.filter((c) => genuine(c.text));
}

// ---------------------------------------------------------------- the job
// Reads the firm's site and returns { candidates: [{ text, author, url }], pages, note? }. Never throws.
export async function findComments(env, website, { get = getBinary } = {}) {
  const result = { candidates: [], pages: [] };
  const allowLocal = env.DEV_ECHO_LINK === '1';
  const site = siteUrl(website, { allowLocal });
  if (!site) { result.note = 'no website on file'; return result; }
  const origin = new URL(site).origin;
  let robots = '';
  try { robots = new TextDecoder().decode((await get(env, `${origin}/robots.txt`, { maxBytes: 100_000, accept: 'text/plain' })).bytes); } catch { /* no robots.txt: carry on */ }
  const read = async (url) => {
    if (robotsDisallows(robots, new URL(url).pathname || '/')) return null;
    try { const p = await get(env, url, { maxBytes: 600_000, accept: HTML_ACCEPT }); return { url: p.url, html: decodeHtml(p.bytes) }; } catch { return null; }
  };
  const home = await read(site);
  if (!home) { result.note = 'the home page could not be read, or the website asks not to be read'; return result; }
  const pages = [{ ...home, reviews: false }];
  let links = candidateLinks(home.html, home.url);
  if (!links.length) { const fr = /\/fr(\/|$)|\.qc\.ca|-qc\b/.test(home.url); links = (fr ? ['/temoignages', '/avis'] : ['/testimonials', '/reviews']).map((p) => new URL(p, home.url).toString()); }
  for (const u of links.slice(0, MAX_PAGES - 1)) {
    const p = await read(u);
    if (p) pages.push({ ...p, reviews: /testimonial|review|feedback|client|t[ée]moignage|avis/i.test(new URL(p.url).pathname) });
  }
  const seen = new Set();
  for (const p of pages) {
    result.pages.push(p.url);
    for (const c of candidatesOnPage(p.html, { onReviewsPage: p.reviews })) {
      const key = c.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      result.candidates.push({ text: c.text, author: c.author, url: p.url });
    }
  }
  result.candidates = result.candidates.slice(0, MAX_CANDIDATES);
  return result;
}

// Looks for comments on a live firm's own site and, when it has none, saves the ones that pass the site's rules. `actor` is the admin who approved it. Returns what happened
// (never throws): { skipped } when there was nothing to do, otherwise { found, note? }.
export async function fillCommentsFromSite(env, actor, slug, { get = getBinary } = {}) {
  try {
    const row = await env.DB.prepare('SELECT status, data FROM firms WHERE slug = ?').bind(slug).first();
    if (!row || row.status !== 'live') return { skipped: 'not a live listing' };
    const firm = JSON.parse(row.data);
    if (firm.commentsOff) return { skipped: 'comments are switched off for this firm' };
    if (Array.isArray(firm.comments) && firm.comments.length) return { skipped: 'it already has comments' };
    if (!firm.website) return { skipped: 'no website on file' };
    const r = await findComments(env, firm.website, { get });
    const list = cleanComments(r.candidates, { website: firm.website });
    let saved = 0;
    if (list) {
      const res = await env.DB.prepare("UPDATE firms SET data = json_set(data, '$.comments', json(?)), updated_at = datetime('now') WHERE slug = ? AND status = 'live' AND json_extract(data, '$.comments') IS NULL AND COALESCE(json_extract(data, '$.commentsOff'), 0) = 0")
        .bind(JSON.stringify(list), slug).run();
      saved = res.meta.changes ? list.length : 0;
    }
    const note = saved ? undefined : r.note || (r.candidates.length ? 'nothing fit to show passed the site’s rules' : 'no comments found that the firm publishes in a readable way');
    await audit(env, actor, 'site.comments', 'firm', slug, { found: saved, read: r.pages.length, candidates: r.candidates.length, note: note || null });
    return { found: saved, ...(note ? { note } : {}) };
  } catch (err) {
    console.error('comments from site failed', slug, err);
    return { found: 0, note: 'something went wrong while reading the website' };
  }
}
