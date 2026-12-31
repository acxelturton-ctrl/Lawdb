// The owner dashboard (account/): a white sidebar beside a white page, and a home screen made of the headline, "On your docket", the stack (the firm's four numbers as the
// discs of the LawDB logo), the marketplace leads as case files, and the feed. Checked without a browser: what the page links, what the sidebar offers, the routes, that nothing
// writes a style attribute (the page's content security policy refuses them), that nothing from the server is inserted as HTML, and that the server sends what the screen needs.
import { readFileSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');

const html = read('account/index.html'), acc = read('account/account.js'), dash = read('account/dashboard.js'), css = read('account/dash.css');
const market = read('account/marketplace.js'), fa = read('admin/firm-analytics.js'), route = read('src/routes/account.js');

// ---- the page
const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
ok(links.indexOf('/account/dash.css') > links.indexOf('/account/shell.css') && links.indexOf('/account/shell.css') > links.indexOf('/admin/msp.css'), 'the page loads dash.css last, after msp.css and shell.css, so it wins');
ok(/acc.*import \{ viewDashboard, icon as ico \} from '\/account\/dashboard\.js'/s.test(acc.slice(0, 900)) || /import \{ viewDashboard, icon as ico \} from '\/account\/dashboard\.js'/.test(acc), 'account.js imports the dashboard screen and its icons');

// ---- the sidebar
const shell = acc.slice(acc.indexOf('function shell('), acc.indexOf('// The firm the dashboard shows'));
for (const label of ['Dashboard', 'Analytics', 'Enquiries', 'Lead Marketplace', 'Credits & Billing', 'Feed', 'My network', 'Saved', 'Settings', 'Help & Support']) ok(shell.includes(`'${label}'`), `the sidebar has "${label}"`);
ok(/marketOpen && mine\.length \? link\('market'/.test(shell), 'the Lead Marketplace item shows only while the marketplace is open and the person has a firm');
ok(/!unlocked/.test(shell) && /lockIcon\(13\)/.test(shell), 'Analytics and Enquiries carry a padlock until a firm is Featured');
ok(/dx-open/.test(shell) && /dx-burger/.test(shell) && /dx-scrim/.test(shell), 'on a phone the sidebar is a slide-in menu with a button and a backdrop');
ok(/'aria-current': id === active \? 'page' : false/.test(shell), 'the open page is marked for screen readers');
ok(/href: '\/contact'/.test(shell), 'Help & Support goes to the Contact page');

// ---- the routes
ok(/\['feed', 'network', 'saved', 'profile', 'find', 'leads', 'stats', 'market', 'billing', 'jobs', 'calls'\]\.includes\(name\)/.test(acc), 'billing is a page of its own, and so is Jobs');
ok(/name === 'firms' \|\| name === 'edit' \|\| name === 'setup' \? 'firms' : 'dashboard'/.test(acc), 'an empty or unknown address opens the dashboard; Listings, the editor and the setup call keep the Listings item lit');
ok(/else if \(name === 'billing'\) view = await viewBilling\(arg\)/.test(acc) && /async function viewBilling\(/.test(acc), 'the Credits & Billing page exists and is routed');
ok(/viewMarket\(m\.slug, m\.name, \{ section: 'ledger', title: false \}\)/.test(acc) && /opts\.section \|\| 'board'/.test(market) && /opts\.title === false/.test(market), 'Credits & Billing reuses the marketplace credits list (balance, top-ups, every credit that came or went)');
ok(/planPanel\(`\/api\/account\/firms\/\$\{encodeURIComponent\(m\.slug\)\}\/plan`\)/.test(acc), 'and shows the plan next to it');
ok(/classList\.remove\('ap', 'ap-in', 'dash'\)/.test(acc) && acc.split("'ap', 'ap-in', 'dash'").length - 1 >= 3, 'the sign-in page and the welcome steps do not use the dashboard look');
ok(/function pickedSlug\(\)/.test(acc) && /sessionStorage\.setItem\(PICK, v\)/.test(acc), 'a person with several firms picks the one the dashboard shows, and it is remembered for the visit');
ok(/Continue with Google/.test(acc) && /Continue with LinkedIn/.test(acc) && /\.\.\.social, social\.length \? h\('p', \{ class: 'auth-or' \}/.test(acc) && /forms, msg/.test(acc), 'the sign-in card still offers Google and LinkedIn, now with the email and password form always beneath them');

// ---- the home screen
for (const part of ['dk-say', 'dk-docket', 'dk-stack', 'dk-market', 'dk-feed']) ok(dash.includes(part) && css.includes(`.${part}`), `the ${part.slice(3)} part is built and styled`);
ok(/api\('GET', `\$\{base\}\/analytics\?days=30`\)/.test(dash) && /\$\{base\}\/marketplace`/.test(dash) && /\/marketplace\/board\$\{isLocal\(m\) \? '\?local=1' : ''\}`/.test(dash) && /'\/api\/account\/feed'/.test(dash), 'the parts read the real endpoints: analytics, marketplace, board and feed');
ok(dash.split('/analytics?days=30`').length === 2 && dash.split('readMarket(m, base').length === 3, 'the analytics and the marketplace are each asked for once and shared by the parts that need them');
ok(/lawdb\.mk\.local\.\$\{m\.slug\}/.test(dash) && /Only leads in my area/.test(dash), 'the leads have an "only leads in my area" tick, remembered in the browser');
ok(/d\.locked/.test(dash) && /sampleReport\(30\)/.test(dash) && /inert: true/.test(dash) && /The chart behind this is a sample/.test(dash), 'a Basic firm sees its own four totals as discs and a greyed, untouchable chart that says it is a sample, with the way to start the free week');
ok(/k\.eligible/.test(dash) && /k\.reason/.test(dash) && /k\.open/.test(dash), 'a firm that cannot unlock yet is told why, and a closed marketplace says so');
ok(/topUps/.test(dash) && /Add \$\{t\.credits\}/.test(dash) && /STEPS/.test(dash), 'the leads show the credit balance, one-tap top-ups and, for a firm that has not started, the three steps');
ok(!/replaceChildren\([^)]*: null\)/.test(dash), 'no empty piece is handed to replaceChildren (it would print the word "null")');
ok(/R \* Math\.sqrt\(v \/ max\)/.test(dash), "a disc's area is its number (the radius is the square root), so the discs compare fairly");
ok(/\['enquiries', 'Enquiries'\], \['clicks', 'Button clicks'\], \['visitors', 'Visitors'\], \['views', 'Page views'\]/.test(dash), 'the discs use the same four names as the Analytics page');
ok(/'aria-pressed'/.test(dash) && /h\('button', \{ type: 'button', class: 'dk-row'/.test(dash), 'each number is a button that puts its own daily chart beside the discs, for the keyboard and screen readers too');
{ // the rows are as tall as the discs: 58 per row and a 6 margin on top, in the drawing and in the stylesheet
  const row = /ROW = (\d+)/.exec(dash)[1], wide = /WIDE = (\d+)/.exec(dash)[1];
  ok(css.includes(`height: calc(${row}px * var(--k))`) && css.includes(`width: calc(${wide}px * var(--k))`) && /mid = 6 \+/.test(dash) && css.includes('padding-top: calc(6px * var(--k))'), 'each number sits beside its own disc: the drawing and the stylesheet use the same sizes');
}
ok(/m\.newLeads/.test(dash) && /waiting for you/.test(dash) && /came to your page in the last 30 days/.test(dash), 'the headline says what matters most: new messages first, then visitors');
ok(/pending/.test(dash) && /Find or add my firm/.test(dash), 'a member with no firm sees how to claim one (or that the request is waiting)');
ok(!/gradient\(/.test(css), 'no gradients (the owner)');
{ // no dark panel and no cream page: the only charcoal is text, lines and a see-through backdrop or shadow
  const dark = [...css.matchAll(/background(?:-color)?:\s*(#[0-9a-f]{3,6})/gi)].map((m) => m[1].toLowerCase()).filter((c) => ['#2a2a2a', '#3a3a3a', '#fffdf8', '#f7f1e0'].includes(c));
  ok(dark.length === 0 && /body\.dash \{[^}]*background: #fff;/.test(css), 'the dashboard is white: no black panels and no cream background (the owner)');
}

// ---- safety
ok(!/\bstyle\s*:/.test(dash) && !/setAttribute\(['"]style/.test(dash) && !/\.cssText/.test(dash) && !/ style=/.test(dash), 'dashboard.js sets no style attribute (the content security policy refuses them)');
ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(dash + acc.slice(acc.indexOf('function shell('), acc.indexOf('// The firm the dashboard shows'))), 'nothing from the server is inserted as HTML');
ok(!/\bstyle=/.test(css) && !/@import/.test(css), 'dash.css has no inline styles or imports');
ok(!/\bsrc: ['"]http:/.test(dash), 'no picture is loaded over plain http');

// ---- the server and the chart helper
ok(/json_extract\(f\.data, '\$\.type'\) = 'logo'/.test(route) && /AS logo/.test(route) && /todo: s\.todo\.slice\(0, 3\)/.test(route), '/api/account/me sends the firm logo and the next three steps for the docket');
ok(/export function trendChart\(box, report, key = 'views', height = 190\)/.test(fa) && /export function deltaChip/.test(fa) && /height = 232/.test(fa), 'the analytics chart can be drawn smaller for the dashboard, and its numbers chip is shared');
ok(/prefers-reduced-motion/.test(css) && /@media \(max-width: 899px\)/.test(css) && /@media \(max-width: 1179px\)/.test(css) && /@media \(max-width: 640px\)/.test(css), 'the layout has a phone, a tablet and a desktop form, and respects reduced motion');

if (bad) { console.error(`${bad} check(s) failed`); process.exit(1); }
console.log('Dashboard: all checks passed');
