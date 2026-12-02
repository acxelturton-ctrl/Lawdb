// What search engines see first: the https redirect, the page titles, and links that do not bounce.
//   node --no-warnings scripts/test-seo-titles.mjs
//  - plain http for lawdb.ca (and www) is sent to https in ONE permanent step, only for the live host, and https answers carry HSTS;
//  - a firm's title says what it does when that fits ("... | Personal Injury Lawyers in North York, ON") and is never over 70 characters;
//  - an article's title is never cut off mid-word in a search result;
//  - the "browse other lawyers" cards and the city pages link to a firm's /<handle>, not to the old /<slug> that redirects;
//  - a city page's title says the same number of firms as its text.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { httpsRedirect, withHsts } from '../src/lib/redirects.js';
import { firmTitle, storyTitle, practicePhrase, TITLE_FIT } from '../src/lib/seo-titles.js';
import { renderFirmPage } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const env = { SITE_ORIGIN: 'https://lawdb.ca' };
const req = (method = 'GET') => new Request('https://x.invalid/', { method });

// ---- http -> https ----
{
  const go = (u, method) => httpsRedirect(req(method), new URL(u), env);
  const r = go('http://lawdb.ca/ontario/toronto?x=1');
  ok(r && r.status === 301 && r.headers.get('location') === 'https://lawdb.ca/ontario/toronto?x=1', 'http://lawdb.ca/... goes to the same https address in one permanent step, path and query kept');
  const w = go('http://www.lawdb.ca/goodmanhalioua');
  ok(w && w.status === 301 && w.headers.get('location') === 'https://lawdb.ca/goodmanhalioua', 'http://www goes straight to https on lawdb.ca (no www hop after the http hop)');
  ok(go('http://lawdb.ca/', 'HEAD')?.status === 301, 'a HEAD request is redirected too');
  ok(go('https://lawdb.ca/') === null && go('https://www.lawdb.ca/') === null, 'an https request is left alone');
  ok(go('http://lawdb.ca/api/auth/request-link', 'POST') === null, 'only plain reads are redirected: a POST is not turned into a GET');
  ok(go('http://127.0.0.1:8799/') === null && go('http://localhost:8787/x') === null && go('http://evil.example/') === null, 'testing on this computer, or any other host, is untouched');
  ok(httpsRedirect(req(), new URL('http://lawdb.ca/'), {}) === null && httpsRedirect(req(), new URL('http://lawdb.ca/'), { SITE_ORIGIN: 'nonsense' }) === null, 'with no site address configured it does nothing');
}

// ---- HSTS ----
{
  const base = () => new Response('<html>hello</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  const live = withHsts(base(), new URL('https://lawdb.ca/x'), env);
  ok(live.headers.get('strict-transport-security') === 'max-age=31536000' && (await live.text()) === '<html>hello</html>' && live.status === 200 && live.headers.get('content-type') === 'text/html', 'an https answer for lawdb.ca carries a one-year HSTS header, the rest unchanged');
  ok(!withHsts(base(), new URL('http://lawdb.ca/x'), env).headers.get('strict-transport-security'), 'never over plain http');
  ok(!withHsts(base(), new URL('https://www.lawdb.ca/x'), env).headers.get('strict-transport-security') && !withHsts(base(), new URL('https://127.0.0.1/x'), env).headers.get('strict-transport-security'), 'only the live host (not www, not this computer)');
  const redirected = withHsts(Response.redirect('https://lawdb.ca/a', 301), new URL('https://lawdb.ca/b'), env);
  ok(redirected.status === 301 && redirected.headers.get('location') === 'https://lawdb.ca/a' && !!redirected.headers.get('strict-transport-security'), 'a redirect (whose headers are normally locked) gets it too');
  ok(!/includeSubDomains|preload/i.test(live.headers.get('strict-transport-security')), 'no sub-domains and no preload list: nothing here a year of waiting cannot undo');
}

// ---- firm titles ----
{
  const t = (f) => firmTitle({ city: 'North York', province: 'ON', ...f });
  ok(t({ name: 'Goodman Halioua LLP', tags: ['Personal Injury'] }) === 'Goodman Halioua LLP | Personal Injury Lawyers in North York, ON', 'a firm\'s title says what it does when that fits (the brand drops off first)');
  ok(t({ name: 'Ahmad Law', city: 'Mississauga', tags: ['Family Law'] }) === 'Ahmad Law | Family Lawyers in Mississauga, ON | LawDB', 'a short name keeps the brand too');
  ok(t({ name: 'Parlee McLaws LLP', city: 'Edmonton', province: 'AB', tags: ['Business Law'] }) === 'Parlee McLaws LLP | Business Lawyers in Edmonton, AB | LawDB', 'the label is the phrase people search ("Business Lawyers"), not the raw tag');
  ok(t({ name: 'Smith & Co', tags: ['Wills & Estates'] }).includes('Wills & Estates Lawyers'), 'an ampersand stays as typed (the page escapes it)');
  ok(t({ name: 'Adept Family Lawyers', tags: ['Family Law'] }) === 'Adept Family Lawyers | North York, ON Lawyers | LawDB', 'a name that already says it does not say it twice');
  ok(t({ name: 'Jones LLP', tags: ['General Practice'] }) === 'Jones LLP | North York, ON Lawyers | LawDB' && t({ name: 'Jones LLP' }) === 'Jones LLP | North York, ON Lawyers | LawDB' && t({ name: 'Jones LLP', tags: ['Energy'] }) === 'Jones LLP | North York, ON Lawyers | LawDB', 'no practice area, or one we do not recognise, keeps the title it had');
  ok(t({ name: 'Henderson Whitfield Partners and Associates PC', tags: ['Family Law'] }) === 'Henderson Whitfield Partners and Associates PC', 'a long name falls back, step by step, to just the name (never over 70 characters)');
  const names = ['X', 'Fasken Martineau DuMoulin LLP', 'Blaney McMurtry LLP', 'The Law Office of Christopher Charles Benedetto', 'Beaudry Bertrand Avocats Immigration Canada Inc'];
  const areas = ['Family Law', 'Criminal Defence', 'Personal Injury', 'Real Estate', 'Immigration', 'Wills & Estates', 'Employment Law', 'Civil Litigation', 'Business Law', 'Traffic Tickets', 'Energy', ''];
  let worst = 0;
  for (const n of names) for (const a of areas) for (const c of ['Ottawa', 'Rouyn-Noranda', 'North Vancouver', 'Saint-Jean-sur-Richelieu']) worst = Math.max(worst, firmTitle({ name: n, city: c, province: 'QC', tags: a ? [a] : [] }).length);
  ok(worst <= 70, `no firm title is over 70 characters (the longest tried is ${worst})`);
  ok(practicePhrase('Family Law') === 'Family Lawyers' && practicePhrase(' personal injury ') === 'Personal Injury Lawyers' && practicePhrase('General Practice') === '' && practicePhrase(undefined) === '', 'the label list knows the main areas, ignores case and spaces, and nothing else');
  const page = renderFirmPage({ firm: { slug: 'goodmanhalioua', handle: 'goodmanhalioua', name: 'Goodman Halioua LLP', city: 'North York', province: 'ON', tags: ['Personal Injury'], address: '4789 Yonge Street', phone: '416-555-0100', lat: 43.76, lng: -79.41 } });
  ok(page.includes('<title>Goodman Halioua LLP | Personal Injury Lawyers in North York, ON</title>'), 'the firm page uses it');
}

// ---- article titles ----
{
  const f = 'Barbarian Law';
  ok(storyTitle('Closing Day in Ontario', f) === 'Closing Day in Ontario | Barbarian Law | LawDB News', 'a short headline keeps the firm and LawDB News');
  ok(storyTitle('Closing Day in Ontario: When You Get the Keys', f) === 'Closing Day in Ontario: When You Get the Keys | Barbarian Law', 'a longer one drops the site name first');
  ok(storyTitle('Selling Your Home in Ontario: What Your Lawyer Does', f) === 'Selling Your Home in Ontario: What Your Lawyer Does', 'one that only fits alone is just the headline');
  const long = 'Closing Day in Ontario: When Do You Get the Keys, and What Happens If Something Goes Wrong at the Last Minute';
  const cut = storyTitle(long, f);
  ok(cut.length <= TITLE_FIT && cut.endsWith('…') && !/\s…$/.test(cut) && long.startsWith(cut.slice(0, -1)), 'one too long even alone is cut at a whole word, with an ellipsis');
  ok(storyTitle('', f) === 'Barbarian Law | LawDB News' && storyTitle(undefined, undefined) === 'LawDB News', 'an empty headline cannot leave a title that starts with a bar');
}

// ---- links that do not bounce ----
{
  const firm = { slug: 'main-firm-toronto', handle: 'mainfirm', name: 'Main Firm', city: 'Toronto', province: 'ON', tags: ['Family Law'] };
  const near = { slug: 'zinati-kay-toronto', handle: 'zinatikay', name: 'Zinati Kay', city: 'Toronto', province: 'ON', tags: ['Family Law'], rating: 4.8, count: 20 };
  const html = renderFirmPage({ firm, nearby: [near] });
  ok(html.includes('href="/zinatikay"') && !html.includes('href="zinati-kay-toronto"') && !html.includes('href="/zinati-kay-toronto"'), 'a "browse other lawyers" card links to the firm\'s /<handle>, not the old slug that redirects');
  const noHandle = renderFirmPage({ firm, nearby: [{ ...near, handle: undefined }] });
  ok(noHandle.includes('href="/zinati-kay-toronto"'), 'a firm with no handle yet is linked by its slug, with the slash in front');
}

// ---- the city pages: the title and the text agree ----
{
  const dirs = ['ontario', 'quebec', 'alberta', 'british-columbia', 'manitoba'];
  let pages = 0, wrong = [];
  for (const d of dirs) {
    if (!existsSync(d)) continue;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const file = `${d}/${e.name}/index.html`;
      if (!e.isDirectory() || !existsSync(file)) continue;
      const html = readFileSync(file, 'utf8');
      const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      const m = title.match(/\| (\d+) Law Firms? Compared/);
      if (!m) continue;
      pages++;
      const text = (html.match(/Compare (\d+) law firms in/) || [])[1]; // not every small city page has this sentence
      const all = (html.match(/<h3>All (\d+) law firms in/) || [])[1];
      if (m[1] !== all || (text && m[1] !== text)) wrong.push(`${file} (title ${m[1]}, text ${text}, list ${all})`);
      const og = (html.match(/og:title" content="[^"]*\| (\d+) Law Firms? Compared/) || [])[1];
      if (og !== m[1]) wrong.push(`${file} og:title ${og}`);
    }
  }
  ok(pages > 40 && wrong.length === 0, `every city page's title, share title, description and list name the same number of firms (${pages} pages${wrong.length ? '; wrong: ' + wrong.slice(0, 3).join(', ') : ''})`);
}

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nseo titles, redirects and links: all checks passed');
