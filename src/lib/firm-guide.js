// The one block a firm's page keeps from what used to be "Before you call about ...": the questions and answers the firm publishes on its OWN website (src/lib/faq-finder.js, found by
// scripts/find-firm-faqs.mjs, stored in the firm's record as `faqs`), as the firm wrote them, with a link to the page they are on.
// The owner asked on 7 December 2026 for everything else to go: "Questions worth asking", "How this work is usually billed", "What to have ready" and the general block per kind of
// lawyer were the same words on page after page (the pages were thin), and only the firm's own answers were wanted. A firm with no FAQs of its own has no such block at all.
import { cleanFaqs } from './faq-finder.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const GUIDE_CSS = '<style>.guide-p details{break-inside:avoid;margin:0 0 8px;padding:0 14px;border:1px solid #ece6d3;border-radius:10px;background:#fff}.guide-p summary{cursor:pointer;padding:12px 0;font-weight:600;font-size:15px;color:#2a2a2a}.guide-p details[open] summary{border-bottom:1px solid #ece6d3;margin-bottom:10px}.guide-p details p{margin:0 0 12px;font-size:14.5px;line-height:1.6}.guide-p .g-more a{color:#2a2a2a;font-weight:600}.guide-p .g-src{margin:10px 0 0;font-size:13px;line-height:1.55;color:#5f5f5f}.guide-p .g-src a{color:#2a2a2a;font-weight:600}</style>';

// The firm's own FAQs as HTML, or '' when it has none (or switched them off: `faqsOff`).
export function guideHtml(f) {
  const faqs = f.faqsOff ? [] : cleanFaqs(f.faqs, { website: f.website }) || [];
  return faqs.length ? faqSection(f, faqs) : '';
}

const FRENCH = /\b(quel(le)?s?|comment|pourquoi|combien|puis-je|dois-je|vos|votre|notre|nous|avocats?|est-ce)\b|[éèêàç]/i;   // a firm's own French answers are marked as French for readers and screen readers
function faqBlock(f, faqs) {
  const src = faqs[0].url;
  return `<h3>Answers from ${esc(f.name)}</h3>${faqs.map((x) => `<details${FRENCH.test(`${x.q} ${x.a}`) ? ' lang="fr"' : ''}><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p>${x.more ? `<p class="g-more">Further reading: <a href="${esc(x.more.url)}" rel="noopener nofollow" target="_blank">${esc(x.more.label)}</a></p>` : ''}</details>`).join('')}` +
    `<p class="g-src">As ${esc(f.name)} published them on <a href="${esc(src)}" rel="noopener nofollow" target="_blank">its own website</a>. LawDB has not verified these answers. Firm owner? <a href="mailto:info@lawdb.ca?subject=${encodeURIComponent(`Change or remove the answers shown for ${f.name}`)}">Ask us to change or remove this</a>.</p>`;
}
function faqSection(f, faqs) { return `<div class="guide guide-p">${GUIDE_CSS}<h2>Questions people ask ${esc(f.name)}</h2><p class="g-sub">The firm’s own answers, general information and not advice about your situation.</p>${faqBlock(f, faqs)}</div>`; }
