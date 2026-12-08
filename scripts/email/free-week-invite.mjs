// The "try Featured free for 7 days" email for people who have a LawDB account but are not on a Featured plan. Built for a Brevo campaign (Campaigns, create an email, "Paste your code"):
// plain tables and inline styles so it looks the same in Gmail, Outlook and Apple Mail, the site's palette, and Brevo's own merge tags for the firm name and the link.
//   node scripts/email/free-week-invite.mjs --out <folder> [--address "..."]   writes free-week-owners.html and free-week-lawyers.html (what to paste into Brevo) and a *-preview.html for each (sample name filled in); --address puts the sender's mailing address in the footer
//   node scripts/email/free-week-invite.mjs --check          fails if a page of the email is wrong (used by scripts/test-free-week-email.mjs)
// Two versions, same design:
//   owners   a person who asked to manage a firm that is not Featured. Merge tags: FIRM (the firm's name), SLUG (its address, for the button that opens its own analytics and free-week page).
//   lawyers  a lawyer or firm person with an account but no firm yet. No merge tags: the button goes to List Your Firm.
// Brevo merge tags used: {{ contact.FIRM }}, {{ contact.SLUG }}, {{ unsubscribe }} (Brevo fills it in and keeps its own opt-out list), {{ mirror }} (view in browser).
// The prices and the length of the free week come from src/lib/plans.js, like every other page that says them.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { FIRM_PRICE, TRIAL_DAYS, FIRM_LAWYER_PAGES } from '../../src/lib/plans.js';
import { PALETTE as P } from '../palette.mjs';

export const SUBJECT = { owners: `Try Featured on LawDB free for ${TRIAL_DAYS} days`, lawyers: `List your firm on LawDB, and try Featured free for ${TRIAL_DAYS} days` };
export const PREHEADER = { owners: 'No card, nothing to cancel. See what a week at the top of your city does for your firm.', lawyers: 'Free to list, no card. Then a free week at the top of your city.' };
export const MAILING_ADDRESS_PLACEHOLDER = '[your business mailing address]';

const FIRM = "{{ contact.FIRM | default: 'your firm' }}";
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const COPY = {
  owners: {
    eyebrow: 'A free week of Featured',
    h1: `Try Featured on LawDB, free for ${TRIAL_DAYS}\u00a0days`,
    sub: `${FIRM} is listed on LawDB. For one week, put it first in your city and case type, with no card and nothing to cancel.`,
    button: 'Start my free week',
    href: 'https://lawdb.ca/account/#stats/{{ contact.SLUG }}',
    steps: [['Sign in to LawDB', 'Use the email you signed up with.'], ['Open your firm', 'The button above takes you straight to it.'], ['Press Start my free week', 'Your firm is Featured straight away.']],
    why: 'You are getting this because you asked to manage a firm on LawDB.ca.',
  },
  lawyers: {
    eyebrow: 'Free to list, free week of Featured',
    h1: `List your firm on LawDB, then try Featured free for ${TRIAL_DAYS}\u00a0days`,
    sub: `You have a LawDB account but no firm on it yet. Add or claim your firm in about two minutes, then try a week at the top of your city, with no card.`,
    button: 'List my firm, free',
    href: 'https://lawdb.ca/list-your-firm',
    steps: [['Find your firm', 'Type its name. If it is already listed, ask to manage it.'], ['We check, then you are live', 'Most requests are reviewed within a day.'], ['Press Start my free week', `Your firm is Featured for ${TRIAL_DAYS} days, with no card.`]],
    why: 'You are getting this because you created a LawDB.ca account.',
  },
};

const check = (text, extra = '') => `<tr><td width="34" valign="top" style="padding:7px 0 7px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="24" height="24" align="center" valign="middle" style="width:24px;height:24px;border-radius:12px;background:${P.goldLight};color:${P.ink};font:bold 14px/24px ${SANS}">&#10003;</td></tr></table></td><td valign="top" style="padding:7px 0;font:16px/1.45 ${SANS};color:${P.ink}">${text}${extra ? `<br><span style="font:14px/1.45 ${SANS};color:${P.slate}">${extra}</span>` : ''}</td></tr>`;

const button = (href, label, { dark = false } = {}) => `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${P.goldLight}" style="border-radius:999px;background:${P.goldLight}"><a href="${href}" target="_blank" style="display:inline-block;padding:15px 30px;border-radius:999px;font:bold 16px/1.2 ${SANS};color:${P.ink};text-decoration:none">${esc(label)}</a></td></tr></table>`;

const row = (name, tag, { first = false } = {}) => `<tr><td style="padding:10px 14px;${first ? `background:${P.goldTint};` : `background:${P.white};`}border-top:1px solid ${P.line};font:15px/1.3 ${SANS};color:${P.ink}">${first ? `<span style="color:${P.gold}">&#9733;</span>&nbsp; <b>${name}</b>` : `<span style="color:${P.slate2}">${name}</span>`}</td><td align="right" style="padding:10px 14px;${first ? `background:${P.goldTint};` : `background:${P.white};`}border-top:1px solid ${P.line}">${tag ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${P.ink};color:${P.goldLight};font:bold 11px/1.4 ${SANS};letter-spacing:.04em;text-transform:uppercase">${tag}</span>` : ''}</td></tr>`;

export function inviteHtml(variant = 'owners', { address = MAILING_ADDRESS_PLACEHOLDER } = {}) {
  const c = COPY[variant];
  const gets = [
    ['Above every Basic firm', 'In search results for your city and case type, with a Featured Partner card on top.'],
    ['First in the live search box', 'With a gold Featured badge, as people type.'],
    ['A gold pin on the map', 'Plus a gold tick and Featured badge on your page.'],
    ['Your logo, cover and photos', 'And a Book a call button with your own booking link.'],
    ['Every enquiry emailed to you in full', 'On a Basic listing we only tell you that one arrived.'],
    ['Your analytics', 'Page views, every button clicked, and where visitors came from.'],
    [`A page for up to ${FIRM_LAWYER_PAGES} of your lawyers`, 'A profile page, a direct phone number and awards for each.'],
  ];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<title>${esc(SUBJECT[variant])}</title>
<style>@media only screen and (max-width:480px){.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:28px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${P.cream};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${P.cream};font-size:1px;line-height:1px">${esc(PREHEADER[variant])}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${P.cream}"><tr><td align="center" style="padding:24px 12px 32px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">

  <tr><td align="center" style="padding:4px 0 18px">
    <a href="https://lawdb.ca" target="_blank" style="text-decoration:none"><img src="https://lawdb.ca/images/logo-icon.png" width="44" height="44" alt="" style="display:inline-block;vertical-align:middle;border:0"><span style="display:inline-block;vertical-align:middle;margin-left:10px;font:bold 26px/1 ${SERIF};color:${P.ink}">Law<span style="color:${P.gold}">DB</span></span></a>
  </td></tr>

  <tr><td class="px" style="background:${P.ink};border-radius:18px 18px 0 0;padding:40px 36px 38px" bgcolor="${P.ink}">
    <p style="margin:0 0 12px;font:bold 12px/1.3 ${SANS};letter-spacing:.16em;text-transform:uppercase;color:${P.goldLight}">${esc(c.eyebrow)}</p>
    <h1 class="h1" style="margin:0 0 14px;font:bold 34px/1.12 ${SERIF};color:${P.white}">${esc(c.h1)}</h1>
    <p style="margin:0 0 26px;font:17px/1.55 ${SANS};color:${P.slate3}">${c.sub}</p>
    ${button(c.href, c.button)}
    <p style="margin:16px 0 0;font:13.5px/1.4 ${SANS};color:${P.slate3}">No card. It goes back to Basic by itself after ${TRIAL_DAYS} days unless you choose to keep it.</p>
  </td></tr>

  <tr><td class="px" style="background:${P.white};border:1px solid ${P.line};border-top:0;border-radius:0 0 18px 18px;padding:34px 36px 34px" bgcolor="${P.white}">

    <h2 style="margin:0 0 6px;font:bold 22px/1.25 ${SERIF};color:${P.ink}">What changes the day you start</h2>
    <p style="margin:0 0 14px;font:15px/1.5 ${SANS};color:${P.slate}">Everything on your free page stays. Featured adds:</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${gets.map(([t, d]) => check(esc(t), esc(d))).join('')}</table>

    <h2 style="margin:30px 0 12px;font:bold 22px/1.25 ${SERIF};color:${P.ink}">How your firm shows up</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${P.line};border-radius:12px;border-collapse:separate;overflow:hidden">
      <tr><td colspan="2" style="padding:11px 14px;background:${P.cream};font:14px/1.3 ${SANS};color:${P.slate}">a family lawyer in your city</td></tr>
      ${row(variant === 'owners' ? FIRM : 'Your firm', 'Featured', { first: true })}
      ${row('Another firm in your city', '')}
      ${row('Another firm in your city', '')}
    </table>
    <p style="margin:8px 0 0;font:13px/1.4 ${SANS};color:${P.slate2}">An example. Featured firms are listed first; the rest follow, sorted by rating.</p>

    <h2 style="margin:30px 0 4px;font:bold 22px/1.25 ${SERIF};color:${P.ink}">Start in under a minute</h2>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${c.steps.map(([t, d], i) => `<tr><td width="44" valign="top" style="padding:12px 0 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="32" height="32" align="center" valign="middle" style="width:32px;height:32px;border-radius:16px;background:${P.gold};color:${P.ink};font:bold 15px/32px ${SANS}">${i + 1}</td></tr></table></td><td valign="top" style="padding:12px 0 0;font:16px/1.4 ${SANS};color:${P.ink}"><b>${esc(t)}</b><br><span style="font:14.5px/1.45 ${SANS};color:${P.slate}">${esc(d)}</span></td></tr>`).join('')}</table>

    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 0"><tr><td>${button(c.href, c.button)}</td></tr></table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td style="background:${P.goldTint};border:1px solid ${P.goldEdge};border-radius:12px;padding:16px 18px;font:14.5px/1.55 ${SANS};color:${P.ink}"><b>Nothing to remember to cancel.</b> After ${TRIAL_DAYS} days your listing goes back to Basic by itself. We email you two days before, with your own page views and clicks so far. If you like what you see, Featured is $${FIRM_PRICE} a month, with no contract.</td></tr></table>

    <p style="margin:26px 0 0;font:15.5px/1.6 ${SANS};color:${P.ink}">Questions? Just reply to this email, or <a href="https://lawdb.ca/book-a-call" target="_blank" style="color:${P.ink};font-weight:bold;text-decoration:underline">book a short call</a>. No pitch.</p>
    <p style="margin:18px 0 0;font:15.5px/1.5 ${SANS};color:${P.ink}">Acxel Turton<br><span style="color:${P.slate}">Founder, LawDB</span></p>
  </td></tr>

  <tr><td align="center" style="padding:22px 20px 0;font:12.5px/1.6 ${SANS};color:${P.slate2}">
    ${esc(c.why)}<br>
    <a href="{{ unsubscribe }}" style="color:${P.slate};text-decoration:underline">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="{{ mirror }}" style="color:${P.slate};text-decoration:underline">View in your browser</a> &nbsp;&middot;&nbsp; <a href="https://lawdb.ca/privacy-policy" style="color:${P.slate};text-decoration:underline">Privacy</a><br>
    LawDB.ca &middot; ${address}
  </td></tr>

</table>
</td></tr></table>
</body>
</html>
`;
}

// The same page with sample words in place of Brevo's merge tags, for looking at before sending.
export const withSamples = (html) => html
  .replace(/\{\{ contact\.FIRM \| default: 'your firm' \}\}/g, 'Sample Family Law')
  .replace(/\{\{ contact\.SLUG \}\}/g, 'sample-family-law-toronto')
  .replace(/\{\{ unsubscribe \}\}/g, '#').replace(/\{\{ mirror \}\}/g, '#');

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
if (process.argv[1] && process.argv[1].endsWith('free-week-invite.mjs')) {
  const out = arg('--out');
  const address = arg('--address'); // the sender's mailing address for the footer; not kept in the repository
  if (out) {
    mkdirSync(out, { recursive: true });
    for (const v of ['owners', 'lawyers']) {
      const html = address ? inviteHtml(v, { address: esc(address) }) : inviteHtml(v);
      writeFileSync(join(out, `free-week-${v}.html`), html);
      writeFileSync(join(out, `free-week-${v}-preview.html`), withSamples(html));
    }
    console.log(address ? `wrote the two emails to ${out}, with the address in the footer.` : `wrote the two emails to ${out}. Replace ${MAILING_ADDRESS_PLACEHOLDER} with the real address in the footer before sending (or run again with --address "...").`);
  }
}
