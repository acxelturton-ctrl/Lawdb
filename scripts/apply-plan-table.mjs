// The "Free or Featured" plans on For Law Firms and List Your Firm: two cards side by side (one under the other on a phone), each with the plan name, a one-line promise, the price,
// a button and a tick list. Basic lists what every free listing gets; Featured is the dark card, "Everything in Basic, plus", in groups.
// It is the same on both pages (only the two buttons differ), so it is written here once and put into each page between the plan-table:start / plan-table:end markers:
//   node scripts/apply-plan-table.mjs          (rewrite both pages)
//   node scripts/apply-plan-table.mjs --check  (fail if a page's plans are not these)
// Style: plan-compare.css (linked from both pages). When Featured gains a feature, add a row to FEATURED below, run this, and update the other
// places listed in docs/ARCHITECTURE.md ("Where Featured is described to firms"). A feature that Basic gets goes in FREE. Only the title of a row is shown on the card
// (the second item of a row is kept for the owner's dashboard and the tests); keep titles short and plain.
import { readFileSync, writeFileSync } from 'node:fs';
import { FIRM_PRICE, FIRM_LAWYER_PAGES } from '../src/lib/plans.js';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// [title, one line under it]
export const FREE = {
  title: 'Free on every listing',
  note: 'Create an account, add or claim your firm, and run your profile yourself. No card needed.',
  rows: [
    ['List your firm and manage your own profile', 'Create a free account, add or claim your firm'],
    ['Keep your details up to date yourself', 'Name, address, phone, website, hours and practice areas, any time'],
    ['Write your own description and tagline', 'Tell clients about your firm in your own words'],
    ['Say who you serve and whether you are taking clients', 'Languages, the year you started practising, new-client status and virtual consultations'],
    ['Get verified by LawDB', 'We check your law society registration and show a Verified badge, with what we checked and a link to the directory'],
    ['Listed by case type and city', 'Your firm has its own page in the directory'],
    ['Your lawyers listed', 'Every lawyer you list shows their name, role and years in practice, and can claim their listing'],
    ['Clients can book a call with you', 'You choose the days and hours. We email you each call to confirm, with their name and number'],
    ['Say how clients can pay you', 'Free first call, Legal Aid, only if you win, flat fee or payment plan. People can search by it'],
    ['A heads-up when someone sends an enquiry', 'You are told it arrived. Reading it is a Featured benefit'],
    ['Your numbers for the last 30 days', 'Page views, visitors, clicks and enquiries as totals, with a weekly email'],
    ['Your blog posts on an Articles tab', 'Once you have three, all on a page of their own that links to your own site'],
    ['Your articles on LawDB News', 'Shown as cards'],
    ['Members can follow your firm', 'A Follow button on your page. You never see who follows'],
  ],
};

export const FEATURED = {
  title: 'Featured adds',
  note: 'Locked on Basic. All of it opens the day you start your free week.',
  groups: [
    ['Be seen first', [
      ['Above Basic firms in search results', 'With a Featured Partner card. Basic firms follow, sorted by rating'],
      ['First in the live search box', 'With a gold badge. Basic firms come after'],
      ['A client\'s words on your card in search', 'A short comment from your own website, right under your rating'],
      ['Gold highlighted pin on the map', 'Basic firms get a standard pin'],
      ['Gold tick and Featured badge', 'On your profile and wherever your firm appears'],
      ['First among nearby firms', 'On other firms\' profiles and story pages'],
      ['Featured badge and story pages on LawDB News', 'Story pages that search engines can find, with higher placement'],
      ['Your Articles page offered to search engines', 'Every firm\'s articles have a tab of their own. Yours is open to search engines, once you have three'],
    ]],
    ['Your page, your way', [
      ['Your logo, cover picture and photos', 'Make the page look like your firm'],
      ['Your own booking link', 'If you already use a calendar like Calendly, your button can open it'],
    ]],
    ['Your lawyers', [
      ['A page of their own for up to ' + FIRM_LAWYER_PAGES + ' of your lawyers', 'A profile page, a direct phone number, awards and their own pin on the map for each, included'],
    ]],
    ['More than one office', [
      ['A page for every office', 'Each office gets its own page, in its own city and on the map. One plan covers every page'],
    ]],
    ['Enquiries', [
      ['Every enquiry emailed to you in full', 'The name, email, phone and message, the moment someone writes'],
      ['Enquiries dashboard', 'Filters, private notes, one-tap reply, spreadsheet export'],
      ['Enquiries also sent to a second email address', 'For example your intake desk'],
    ]],
    ['Analytics', [
      ['Full analytics dashboard', 'Every button clicked, where visitors came from, phone or computer, provinces and busiest days, compared with the period before'],
      ['Spreadsheet export of your numbers', 'Open it in Excel or Google Sheets'],
    ]],
  ],
};

const SPRITE = '<svg class="pp-sprite" width="0" height="0" aria-hidden="true" focusable="false"><symbol id="pp-star" viewBox="0 0 24 24"><path d="m12 2 2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7L12 2Z" fill="currentColor"/></symbol></svg>';

const items = (rows) => `<ul class="pp-list">\n${rows.map(([title]) => `          <li>${esc(title)}</li>`).join('\n')}\n        </ul>`;

export function table({ basicHref, basicLabel, featHref, featLabel }) {
  const basic = `<article class="pp-card">
        <h3 class="pp-name">Basic</h3>
        <p class="pp-tag">A free page that gets your firm found.</p>
        <p class="pp-price">Free</p>
        <p class="pp-bill">Always free. No card.</p>
        <a class="pp-btn" href="${basicHref}">${basicLabel}</a>
        <p class="pp-head">Every listing includes</p>
        ${items(FREE.rows)}
      </article>`;
  const featured = `<article class="pp-card pp-feat" id="planFeatured">
        <span class="pp-flag">first 7 days free</span>
        <h3 class="pp-name"><svg class="pp-star" aria-hidden="true"><use href="#pp-star"/></svg>Featured firm</h3>
        <p class="pp-tag">Be found first, and make your page your own.</p>
        <p class="pp-price">$${FIRM_PRICE}<small> / month</small></p>
        <p class="pp-bill">No card to start. Cancel any time.</p>
        <a class="pp-btn go" href="${featHref}">${featLabel}</a>
        <p class="pp-head">Everything in Basic, plus</p>
        ${FEATURED.groups.map(([name, rows]) => `<p class="pp-group">${esc(name)}</p>\n        ${items(rows)}`).join('\n        ')}
      </article>`;
  return `<div class="pp" id="plan-compare" role="group" aria-label="Basic and Featured plans">${SPRITE}
      ${basic}
      ${featured}
      <p class="pp-note">No setup fees &middot; No contract &middot; Cancel Featured any time</p>
    </div>`;
}

export const PAGES = [
  { file: 'for-firms.html', indent: '  ', basicHref: '/list-your-firm', basicLabel: 'List your firm free', featHref: '/list-your-firm?plan=featured', featLabel: 'Start your free week' },
  { file: 'list-your-firm.html', indent: '    ', basicHref: '/account/#find', basicLabel: 'Create your free account', featHref: '/account/#firms', featLabel: 'Start your free week' },
];

const START = '<!-- plan-table:start -->', END = '<!-- plan-table:end -->';
const check = process.argv.includes('--check');
let bad = 0;
for (const pg of PAGES) {
  const text = readFileSync(pg.file, 'utf8');
  const i = text.indexOf(START), j = text.indexOf(END);
  if (i < 0 || j < i) { console.error(`FAIL  ${pg.file}: the plan-table markers are missing`); bad++; continue; }
  const want = `${START}\n${pg.indent}${table(pg)}\n${pg.indent}`;
  const have = text.slice(i, j);
  if (have === want) continue;
  if (check) { console.error(`FAIL  ${pg.file}: the Free or Featured plans are not the ones in scripts/apply-plan-table.mjs (run it)`); bad++; } else writeFileSync(pg.file, text.slice(0, i) + want + text.slice(j));
}
if (bad) process.exit(1);
console.log(check ? 'the Free or Featured plans are the same on both pages' : 'Free or Featured plans written to both pages');
