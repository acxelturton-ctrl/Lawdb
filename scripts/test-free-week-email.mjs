// The "try Featured free for 7 days" email (scripts/email/free-week-invite.mjs): both versions say the real offer, carry Brevo's unsubscribe link, use only the site's colours,
// and every merge tag is filled in the preview.
//   node --no-warnings scripts/test-free-week-email.mjs
import { readFileSync } from 'node:fs';
import { inviteHtml, withSamples, SUBJECT, MAILING_ADDRESS_PLACEHOLDER } from './email/free-week-invite.mjs';
import { FIRM_PRICE, TRIAL_DAYS, FIRM_LAWYER_PAGES } from '../src/lib/plans.js';
import { PALETTE_HEX } from './palette.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

for (const v of ['owners', 'lawyers']) {
  const html = inviteHtml(v), preview = withSamples(html);
  ok(html.includes('{{ unsubscribe }}') && html.includes('{{ mirror }}'), `${v}: carries Brevo's unsubscribe and view-in-browser links`);
  ok(html.includes(`$${FIRM_PRICE} a month`) && html.includes(`${TRIAL_DAYS} days`) && html.includes(`${FIRM_LAWYER_PAGES} of your lawyers`) && !html.includes('$49') && !html.includes('$99'), `${v}: says the real price, free week and lawyer pages, and no lawyer price`);
  ok(/Every enquiry emailed to you in full/.test(html) && /we only tell you that one arrived/.test(html), `${v}: says what a free listing gets for enquiries and what Featured adds`);
  ok(/No card/.test(html) && /goes back to Basic by itself/.test(html), `${v}: says no card, and that it ends by itself`);
  const colours = [...html.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase());
  ok(colours.length > 20 && colours.every((c) => PALETTE_HEX.has(c)), `${v}: only the site's colours (${new Set(colours).size} of them)`);
  ok(!/\{\{/.test(preview) && !/\{%/.test(preview), `${v}: the preview has no merge tag left`);
  ok(html.includes(MAILING_ADDRESS_PLACEHOLDER), `${v}: the footer still holds the address placeholder, so it is easy to see and replace`);
  ok(SUBJECT[v].length < 70, `${v}: the subject fits a phone's inbox ("${SUBJECT[v]}")`);
}
const owners = inviteHtml('owners'), lawyers = inviteHtml('lawyers');
ok(owners.includes("{{ contact.FIRM | default: 'your firm' }}") && owners.includes('https://lawdb.ca/account/#stats/{{ contact.SLUG }}'), "owners: names the person's firm and opens its own free-week page");
ok(!lawyers.includes('contact.FIRM') && !lawyers.includes('contact.SLUG') && lawyers.includes('https://lawdb.ca/list-your-firm'), 'lawyers: no merge tags to fill in, and the button goes to List Your Firm');

// The campaigns are offers, so the privacy policy has to say that members get them and how to stop them.
const policy = readFileSync(new URL('../privacy-policy.html', import.meta.url), 'utf8');
ok(/<strong>Offers from LawDB:<\/strong> if you have a LawDB account, we may email you/.test(policy) && /Every offer has an unsubscribe link/.test(policy) && /If you unsubscribe, we stop sending you offers/.test(policy), 'the privacy policy says members may get offers by email, and how to stop them');
ok(/<strong>Brevo:<\/strong>[^<]*offers from LawDB[^<]*records opens, clicks and unsubscribes/.test(policy), 'and what Brevo keeps for them');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
