// A firm's own FAQs, for the "Questions people ask" block on its page (src/lib/firm-guide.js): look on the firm's OWN website for the questions and answers it publishes itself, and show up to four of them
// under "Answers from <firm>", with a link to the page they are on. Read once, when a listing is approved (src/routes/admin.js, after the logo, cover and testimonial readers) and by
// the admin's "Look now" button; the answers are saved in the firm record as `faqs` and never re-read by themselves.
//
// The same rules as the testimonial reader (src/lib/comments-finder.js), which this is built on:
//  - only the firm's own website is read, a public https address, with an honest user agent; robots.txt is honoured; at most 4 requests (robots.txt, the home page and up to two
//    pages that look like a FAQ page);
//  - only what a firm publishes in a readable way is taken: schema.org FAQPage markup (JSON-LD), <details>/<summary> blocks, definition lists, and question headings followed by
//    their answer on a FAQ page. Accordions that draw their answers with JavaScript cannot be read and are left alone;
//  - a question must be a real question about the work or the process (not "Why choose us?" or a request for a free consultation), the answer must be plain information: no phone
//    numbers, e-mail or links, no "call us" or "book now", no prices or "free"/"no win, no fee" claims, nothing that the site's own text rules (src/lib/content-rules.js) refuse;
//    a long answer is cut at a sentence; the source must be a page of the firm's own site; at most four, and a firm that already has FAQs, or whose record says faqsOff, is never touched;
//  - it never throws: approving a listing must not wait for, or fail because of, somebody else's website. Every run is written to the activity log (`site.faqs`).
// LawDB has not verified any answer, says so under them, and gives the firm a way to change or remove them.
import { getBinary } from './logo-finder.js';
import { robotsDisallows, siteUrl } from './site-enrich.js';
import { decodeHtml, decode, squash } from './comments-finder.js';
import { shorten, sameSite, PHONE_OR_EMAIL } from './comments.js';
import { checkOwnerText } from './content-rules.js';
import { audit } from './audit.js';

export const MAX_FAQS = 4;
const MAX_PAGES = 3;             // the home page and two more
const MIN_Q = 14, MAX_Q = 150;   // characters
const MIN_A = 12, MAX_A = 70;    // words (a longer answer is cut at a sentence)
const HTML_ACCEPT = 'text/html,application/xhtml+xml';

const PAGE_HINT = /faq|frequently[-_ ]?asked|questions?[-_ ]?(and|&)?[-_ ]?answers?|common[-_ ]?questions|foire|questions[-_ ]?fr[ée]quentes|fr[ée]quemment|q[-_]?and[-_]?a/i;
const PAGE_SKIP = /blog|news|article|\/20\d\d\/|tag\/|category|privacy|terms|login|career|\.pdf|wp-content|sitemap|cart|shop|contact|about/i;

// What a question may not be: marketing about the firm, a request for a consultation, a claim about being the best.
const BAD_Q = /what sets|how is .{0,60} different|how (do|does) (you|we) (compare|differ)|why (choose|hire|work with|use|pick)|why should (i|you|we) (choose|hire|pick)|what makes (you|us|your|our)|free (consultation|case|review|estimate|assessment)|\b(best|top|leading|ranked|award)\b|pourquoi (nous )?choisir|consultation gratuite|\b(your|our) (firm|team|lawyers?|office)\b|\b(do|can) you (offer|provide)\b.*\b(free|payment plan)\b/i;
// What an answer may not be: a pitch, a price, a link or a way to reach the firm.
const BAD_A = /\b(secured|obtained|recovered|won)\b[^.]{0,60}\b(for (our |its |their )?clients|charges|cases|millions)|track record|proven|thousands of (cases|clients|charges)|\bsuccessful(ly)?\b|decades of|\b\d+\+? years\b|specializ\w+|\b(call|contact|e-?mail|text|reach out to|get in touch|speak (to|with)|book|schedule|request)\s+(us|our|the (firm|office)|a (free )?(consultation|call)|today|now)\b|\bfree\b|no (win|fee)|contingen|\$\s?\d|\b\d[\d,.]*\s?(dollars|\$)|(?:https?:\/\/|www\.)\S+|call now|appelez|communiquez avec nous|gratuit/i;
const NOT_Q = /^(home|menu|search|share|print|related|more|read more|learn more|contact|about)\b/i;

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 60);
const words = (s) => (String(s).match(/[\p{L}\p{N}'’-]+/gu) || []).length;

// ---------------------------------------------------------------- reading a page
// The page as plain lines, with a marker before each line that could be a question (a heading, a summary, a definition term).
const CUT = /<(script|style|noscript|svg|nav|header|footer|form|aside|select|iframe)\b[\s\S]*?<\/\1>/gi;
export function pageLines(html) {
  let h = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(CUT, ' ');
  h = h.replace(/<(h[1-6]|summary|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, inner) => `\n\u0001${inner.replace(/<[^>]+>/g, ' ')}\n`);
  // <p><strong>Question?</strong> answer</p>: the bold lead-in is the question
  h = h.replace(/<p\b[^>]*>\s*<(strong|b)\b[^>]*>([^<]{12,200}\?)\s*<\/\1>\s*(?:<br\s*\/?>)?/gi, (_, _t, q) => `\n\u0001${q}\n<p>`);
  h = h.replace(/<\/(p|li|div|dd|details|section|article|tr|ul|ol|table|blockquote)>|<br\s*\/?>|<(p|li|dd|div)\b[^>]*>/gi, '\n');
  const text = decode(h.replace(/<[^>]+>/g, ' '));
  return text.split('\n').map((l) => squash(l.replace(/^\u0001\s*/, (m) => m))).map((l, i, a) => l).filter((l) => l.replace(/\u0001/g, '').trim());
}

// Question/answer pairs from the lines: a marked line that ends in a question mark, and the plain lines under it up to the next marked line.
export function pairsFromLines(lines) {
  const out = [];
  let q = null, ans = [];
  const flush = () => { if (q && ans.length) out.push({ q, a: ans.join(' ') }); q = null; ans = []; };
  for (const raw of lines) {
    const marked = raw.startsWith('\u0001');
    const line = squash(raw.replace(/\u0001/g, ''));
    if (marked) { flush(); if (/\?$/.test(line)) q = line.replace(/^(q(uestion)?\s*[:.)-]|\d+[.)]\s*)\s*/i, ''); continue; }
    if (q && words(ans.join(' ')) < MAX_A * 2) ans.push(line);
  }
  flush();
  return out;
}

// schema.org FAQPage (JSON-LD): the most reliable source, and the only one read on any page.
export function jsonLdFaqs(html) {
  const out = [];
  for (const m of String(html || '').matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (n, depth = 0) => {
      if (!n || typeof n !== 'object' || depth > 6) return;
      if (Array.isArray(n)) { n.forEach((x) => walk(x, depth + 1)); return; }
      const t = [].concat(n['@type'] || []);
      if (t.includes('Question') && n.name && n.acceptedAnswer) {
        const a = [].concat(n.acceptedAnswer)[0];
        const text = a && typeof a === 'object' ? a.text : '';
        if (typeof n.name === 'string' && typeof text === 'string') out.push({ q: squash(decode(n.name.replace(/<[^>]+>/g, ' '))), a: squash(decode(text.replace(/<\/(p|li|div)>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))) });
      }
      for (const k of ['mainEntity', '@graph', 'hasPart', 'itemListElement']) if (n[k]) walk(n[k], depth + 1);
    };
    walk(data);
  }
  return out;
}

// The links on the home page that lead to a FAQ page of the same site (at most two).
export function faqLinks(html, base) {
  let origin; try { origin = new URL(base).origin; } catch { return []; }
  const seen = new Set(), out = [];
  for (const m of String(html || '').matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(decode(m[1]), base); } catch { continue; }
    if (u.origin !== origin || !/^https:$/.test(u.protocol)) continue;
    const label = squash(decode(m[2].replace(/<[^>]+>/g, ' ')));
    if (!(PAGE_HINT.test(u.pathname) || (PAGE_HINT.test(label) && label.length < 60)) || PAGE_SKIP.test(u.pathname)) continue;
    u.hash = ''; u.search = '';
    const key = u.toString();
    if (seen.has(key) || key === new URL(base).toString()) continue;
    seen.add(key); out.push(key);
  }
  return out;
}

// What a page gives: from a FAQ page every method, from any other page only FAQPage markup and <details> blocks (a heading ending in "?" elsewhere is rarely a FAQ).
export function faqsOnPage(html, { onFaqPage = false } = {}) {
  const found = jsonLdFaqs(html);
  const body = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(CUT, ' ');   // not what is inside a script, the menu or the footer
  const details = [...body.matchAll(/<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi)]
    .map((m) => ({ q: squash(decode(m[1].replace(/<[^>]+>/g, ' '))), a: squash(decode(m[2].replace(/<\/(p|li|div)>|<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))) }));
  found.push(...details);
  if (onFaqPage || !found.length) { if (onFaqPage) found.push(...pairsFromLines(pageLines(html))); }
  return found;
}

// ---------------------------------------------------------------- what is fit to show
// list: [{ q, a, url }] in order of preference. website: the firm's own site (a source must be on it). Returns up to MAX_FAQS of { q, a, url }, or null.
const PLACES = /^(alberta|manitoba|ontario|quebec|columbia|british|toronto|ottawa|calgary|edmonton|winnipeg|vancouver|victoria|canada|canadian|montreal|mississauga|brampton|hamilton|london|saskatchewan|saskatoon|regina|halifax|etobicoke|scarborough|markham|surrey|burnaby|kelowna|oakville|vaughan)$/i;
const NAME_STOP = /^(law|laws|llp|lawyer|lawyers|legal|office|offices|group|corporation|professional|associates?|firm|barristers?|solicitors?|company|services?|avocats?|notaires?|family|criminal|injury|immigration|estates?|real|business|employment|litigation|defen[cs]e|civil|wills?|traffic|corporate|personal|labou?r|divorce|trial|counsel|attorneys?)$/i;
// The firm's own name in a question ("How is MG Law different?", "What outcomes can Saggi Law Firm achieve?") is the firm talking about itself, not a question about the work.
const aboutFirm = (q, name) => {
  const flat = (t) => ` ${String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const n = flat(name).trim(), fq = flat(q);
  if (n.length >= 4 && fq.includes(` ${n} `)) return true;
  return n.split(' ').some((t) => t.length >= 4 && !NAME_STOP.test(t) && !PLACES.test(t) && fq.includes(` ${t} `));
};

// An answer may carry one "Further reading" link the firm asked for: more = { url, label }. Only an https page on the firm's own website, with a short plain label; anything else is dropped.
function cleanMore(m, website) {
  if (!m || typeof m !== 'object' || typeof m.url !== 'string' || typeof m.label !== 'string') return null;
  const label = squash(m.label);
  return /^https:\/\/[^\s"'<>]+$/.test(m.url) && sameSite(m.url, website) && /^[\p{L}][\p{L}\p{N} ,&’'-]{3,59}$/u.test(label) ? { url: m.url, label } : null;
}

export function cleanFaqs(list, { website = '', name = '' } = {}) {
  if (!Array.isArray(list)) return null;
  const out = [], seen = new Set();
  for (const x of list) {
    if (!x || typeof x !== 'object' || typeof x.q !== 'string' || typeof x.a !== 'string') continue;
    const q = squash(x.q.replace(/<[^>]+>/g, ' ')).replace(/\s+([,.;:!?])/g, '$1').replace(/^["“”«»'‘’]+|["“”«»'‘’]+$/g, '').replace(/^(q(uestion)?\s*\d*\s*[:.)-]|\d+\s*[.):-])\s*/i, '');
    let a = squash(x.a.replace(/<[^>]+>/g, ' ')).replace(/\s+([,.;:!?])/g, '$1').replace(/^(a(nswer)?\s*[:.)-])\s*/i, '');
    if (q.length < MIN_Q || q.length > MAX_Q || !/\?$/.test(q) || NOT_Q.test(q) || BAD_Q.test(q)) continue;
    if (BAD_A.test(a) || PHONE_OR_EMAIL.test(a) || (name && aboutFirm(q, name))) continue;
    a = shorten(a, MAX_A);
    const n = words(a.replace(/…$/, ''));
    if (n < MIN_A || n > MAX_A + 1) continue;
    try { checkOwnerText('faq question', q); checkOwnerText('faq answer', a); } catch { continue; }   // links, markup, restricted claims
    const url = typeof x.url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(x.url) ? x.url : '';
    if (!url || !sameSite(url, website)) continue;
    const key = norm(q);
    if (seen.has(key)) continue;
    seen.add(key);
    const more = cleanMore(x.more, website);
    out.push(more ? { q, a, url, more } : { q, a, url });
    if (out.length === MAX_FAQS) break;
  }
  return out.length ? out : null;
}

// ---------------------------------------------------------------- the job
// Reads the firm's site and returns { candidates: [{ q, a, url }], pages, note? }. Never throws.
export async function findFaqs(env, website, { get = getBinary } = {}) {
  const result = { candidates: [], pages: [] };
  const allowLocal = env.DEV_ECHO_LINK === '1';
  const site = siteUrl(website, { allowLocal });
  if (!site) { result.note = 'no website on file'; return result; }
  const origin = new URL(site).origin;
  let robots = '';
  try { robots = new TextDecoder().decode((await get(env, `${origin}/robots.txt`, { maxBytes: 100_000, accept: 'text/plain' })).bytes); } catch { /* no robots.txt: carry on */ }
  const read = async (url) => {
    if (robotsDisallows(robots, new URL(url).pathname || '/')) return null;
    try { const p = await get(env, url, { maxBytes: 1_500_000, accept: HTML_ACCEPT }); return { url: p.url, html: decodeHtml(p.bytes) }; } catch { return null; }
  };
  const home = await read(site);
  if (!home) { result.note = 'the home page could not be read, or the website asks not to be read'; return result; }
  const pages = [{ ...home, faq: PAGE_HINT.test(new URL(home.url).pathname) }];
  let links = faqLinks(home.html, home.url);
  if (!links.length) { const fr = /\/fr(\/|$)|\.qc\.ca|-qc\b/.test(home.url); links = (fr ? ['/faq', '/foire-aux-questions'] : ['/faq', '/faqs']).map((p) => new URL(p, home.url).toString()); }
  for (const u of links.slice(0, MAX_PAGES - 1)) {
    const p = await read(u);
    if (p) pages.push({ ...p, faq: true });
  }
  const seen = new Set();
  for (const p of pages) {
    result.pages.push(p.url);
    for (const c of faqsOnPage(p.html, { onFaqPage: p.faq })) {
      const key = norm(c.q);
      if (seen.has(key)) continue;
      seen.add(key);
      result.candidates.push({ q: c.q, a: c.a, url: p.url });
    }
  }
  result.candidates = result.candidates.slice(0, 40);
  return result;
}

// Looks for FAQs on a live firm's own site and, when it has none, saves the ones that pass the rules. `actor` is the admin who approved it. Returns what happened
// (never throws): { skipped } when there was nothing to do, otherwise { found, note? }.
export async function fillFaqsFromSite(env, actor, slug, { get = getBinary } = {}) {
  try {
    const row = await env.DB.prepare('SELECT status, data FROM firms WHERE slug = ?').bind(slug).first();
    if (!row || row.status !== 'live') return { skipped: 'not a live listing' };
    const firm = JSON.parse(row.data);
    if (firm.faqsOff) return { skipped: 'FAQs are switched off for this firm' };
    if (Array.isArray(firm.faqs) && firm.faqs.length) return { skipped: 'it already has FAQs' };
    if (!firm.website) return { skipped: 'no website on file' };
    const r = await findFaqs(env, firm.website, { get });
    const list = cleanFaqs(r.candidates, { website: firm.website, name: firm.name });
    let saved = 0;
    if (list) {
      const res = await env.DB.prepare("UPDATE firms SET data = json_set(data, '$.faqs', json(?)), updated_at = datetime('now') WHERE slug = ? AND status = 'live' AND json_extract(data, '$.faqs') IS NULL AND COALESCE(json_extract(data, '$.faqsOff'), 0) = 0")
        .bind(JSON.stringify(list), slug).run();
      saved = res.meta.changes ? list.length : 0;
    }
    const note = saved ? undefined : r.note || (r.candidates.length ? 'nothing fit to show passed the site’s rules' : 'no FAQs found that the firm publishes in a readable way');
    await audit(env, actor, 'site.faqs', 'firm', slug, { found: saved, read: r.pages.length, candidates: r.candidates.length, note: note || null });
    return { found: saved, ...(note ? { note } : {}) };
  } catch (err) {
    console.error('faqs from site failed', slug, err);
    return { found: 0, note: 'something went wrong while reading the website' };
  }
}
