// What a firm's card on the Find and city pages says besides its rating (31 December 2026, the owner after Zocdoc's results: a patient's words, school and languages under every doctor):
//  - say: one short comment from a client, for a FEATURED firm (the owner's plan: it makes a $199 listing stand out). Always one the firm publishes on its own website, by the same
//    rules as "What clients say" on its profile (src/lib/comments.js), and the card says where it is from. A firm that switched its comments off has none here either.
//  - know: the languages spoken there, for every firm that has them; and for a firm of one lawyer the years in practice and the school. Only what the firm's own page shows (lawyersOf).
import { cleanComments } from './comments.js';
import { inPractice, lawyersOf } from './lawyers.js';

export const QUOTE_MAX = 142;
export const MIN_YEARS = 5;

// Which words a card may carry. A lawyer's advertising may not raise hopes about results, claim to be better than others or lean on emotion (Model Code 4.2-1 and its commentary), so the
// card takes one or two whole sentences about the service itself, and a comment with none gives no quote. The profile still shows the comment in full.
const HYPE = /\b(?:pain|suffer\w*|heal\w*|trauma\w*|afraid|intimidat\w*|nightmare|hell|devastat\w*|settle(?:d|ment)\w*|compensat\w*|results?|outcomes?|success\w*|w[io]n|won|victor\w*|awarded|amazing|incredible|outstanding|awesome|excellent|phenomenal|exceptional|absolutely|apart|better|unmatched|unparalleled|easiest|fastest|100 ?%)(?![\w-])|top-notch/i;
const SERVICE = [/\bexplain/i, /\bclear/i, /\brespon(?:sive|d)/i, /\brepl(?:y|ied)/i, /\bprompt/i, /\beasy\b/i, /\bstress-free/i, /\b(?:updated|up to date|informed)\b/i, /\blisten/i, /\bhelpful/i, /\bcommunicat/i, /\bpatient\b/i, /\brespectful/i, /\bprofessional/i, /\bavailab/i, /\bon time\b/i, /\b(?:reasonabl|fair)/i, /\bknowledgeable/i, /\bthorough/i, /\bfollow[- ]?ups?\b/i, /\bpleasure\b/i, /\bcalled me back/i];

// One or two sentences next to each other, whole, that fit; the ones that say most about the service first.
export function quoteOf(firm) {
  // Quebec: article 145 of the Code of Professional Conduct of Lawyers does not let a lawyer's advertising use praise from clients
  if (!firm.featured || firm.commentsOff === true || firm.province === 'QC') return null;
  let best = null;
  (cleanComments(firm.comments, { website: firm.website }) || []).forEach((c, n) => {
    const parts = c.text.match(/[^.!?\u2026]+[.!?\u2026]+(?=\s|$)/g) || [];
    const fit = parts.map((p) => p.trim()).map((p) => (/^\p{Lu}/u.test(p) && /[^.][.!?]$/.test(p) && !p.includes('..') && !HYPE.test(p) ? p : ''));
    fit.forEach((p, i) => [p, p && fit[i + 1] ? `${p} ${fit[i + 1]}` : ''].forEach((t) => {
      if (t.length < 45 || t.length > QUOTE_MAX) return;
      const score = SERVICE.filter((r) => r.test(t)).length * 2 + (/\brecommend/i.test(t) ? 1 : 0) - n / 10 - Math.abs(t.length - 110) / 200;
      if (score > 0 && (!best || score > best.score)) best = { score, t, a: c.author || '' };
    }));
  });
  return best && { t: best.t, a: best.a };
}
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
export function knowOf(firm) {
  const lawyers = lawyersOf(firm), out = [];
  // English everywhere, and French in Quebec, tell nobody anything
  const langs = [...new Set([...(Array.isArray(firm.languages) ? firm.languages : []), ...lawyers.flatMap((l) => l.languages || [])])].filter((l) => l !== 'English' && !(l === 'French' && firm.province === 'QC'));
  if (langs.length) out.push(langs.length > 3 ? `Speaks ${langs.slice(0, 2).join(', ')} and ${langs.length - 2} more` : `Speaks ${and(langs)}`);
  if (lawyers.length === 1 && firm.lawyersSolo === true) {
    const years = inPractice(lawyers[0].callYear), school = String((lawyers[0].education || [])[0] || '').split(', ').slice(1).join(', ').replace(/, Canada$/, '');
    // a short time in practice is on the lawyer's own page; on a card it would only count against the firm
    if (years && years.years >= MIN_YEARS) out.push(`${years.text} in practice`);
    if (school && school.length <= 34) out.push(school);
  }
  return out;
}
export async function cardFacts(env) {
  const { results } = await env.DB.prepare(`SELECT slug, featured, province, json_extract(data, '$.website') AS website, json_extract(data, '$.comments') AS comments, json_extract(data, '$.commentsOff') AS off,
    json_extract(data, '$.languages') AS languages, json_extract(data, '$.lawyers') AS lawyers, json_extract(data, '$.lawyerPhotos') AS photos, json_extract(data, '$.lawyersOff') AS lawyersOff, json_extract(data, '$.lawyersSolo') AS solo
    FROM firms WHERE status = 'live' AND (featured = 1 OR json_array_length(data, '$.languages') > 0 OR data LIKE '%"verified":%' OR data LIKE '%"solo":%')`).all();
  const say = {}, know = {}, read = (v) => { try { return v ? JSON.parse(v) : undefined; } catch { return undefined; } };
  for (const r of results) {
    const firm = { featured: !!r.featured, province: r.province, website: r.website || '', comments: read(r.comments), commentsOff: !!r.off, languages: read(r.languages), lawyers: read(r.lawyers), lawyerPhotos: read(r.photos), lawyersOff: !!r.lawyersOff, lawyersSolo: !!r.solo };
    const q = quoteOf(firm), k = knowOf(firm);
    if (q) say[r.slug] = q;
    if (k.length) know[r.slug] = k;
  }
  return { say, know };
}
