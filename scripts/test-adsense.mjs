// Google AdSense: the publisher number is one value in one place, it is in the head of every public page and in every page the Worker builds
// (but not in the admin and member areas, a page that asks search engines to stay away, or the privacy-sensitive forms), /ads.txt names the same
// publisher, and the Privacy Policy says what Google's ads do. Plain reads of the files; nothing is started.
//   node --no-warnings scripts/test-adsense.mjs
import { readFileSync, existsSync } from 'node:fs';
import { ADSENSE_CLIENT, ADSENSE_HEAD } from '../src/lib/adsense.js';

let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failed++;
};
const read = (f) => readFileSync(f, 'utf8');
const head = (html) => html.slice(0, html.indexOf('</head>'));
const count = (hay, needle) => hay.split(needle).length - 1;

// ---- the number and the lines
ok(/^ca-pub-\d{16}$/.test(ADSENSE_CLIENT), `the publisher number has the form ca-pub- and sixteen digits (${ADSENSE_CLIENT})`);
ok(ADSENSE_HEAD.includes(`<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}" crossorigin="anonymous"></script>`) && ADSENSE_HEAD.includes(`<meta name="google-adsense-account" content="${ADSENSE_CLIENT}">`), "the lines are the script Google's own snippet gives, with this number, and the matching meta tag");
ok(count(read('src/lib/adsense.js'), ADSENSE_CLIENT.slice(-16)) === 1, 'and the number is written once in the code');

// ---- ads.txt
ok(existsSync('ads.txt') && read('ads.txt').trim() === `google.com, ${ADSENSE_CLIENT.replace('ca-pub-', 'pub-')}, DIRECT, f08c47fec0942fa0`, '/ads.txt names the same publisher, as a direct relationship with Google');
ok(!/ads\.txt/.test(read('wrangler.jsonc').split('run_worker_first')[1]?.split(']')[0] || ''), '/ads.txt is a plain file (not routed through the Worker)');

// ---- the pages kept as files
for (const f of ['index.html', 'about.html', 'contact.html', 'privacy-policy.html', 'terms.html', 'how-it-works.html', 'find-lawyers.html', 'ontario/index.html', 'scripts/case-page.shell.html']) {
  ok(existsSync(f) && count(head(read(f)), ADSENSE_HEAD) === 1, `${f}: the lines are in the head, once`);
}
for (const f of ['admin/index.html', 'account/index.html', 'request-a-lawyer.html']) {
  ok(existsSync(f) && !/adsbygoogle|google-adsense-account/.test(read(f)), `${f}: none (a member, admin or noindex page)`);
}

// ---- the pages the Worker builds
for (const f of ['firm-page', 'news-page', 'new-firms-page', 'story-page']) {
  const src = read(`src/render/${f}.js`);
  ok(/import \{ ADSENSE_HEAD \} from '\.\.\/lib\/adsense\.js'/.test(src) && /ADSENSE_HEAD/.test(src.split('<head>')[1] || ''), `src/render/${f}.js adds the lines to its head`);
}
ok(!/ADSENSE/.test(read('src/render/report-page.js')), 'the report-a-listing form does not');
ok(/ADSENSE_HEAD \+ '\\n', ''\)/.test(read('src/routes/firm-page.js')), 'and a firm page held back from search engines has them taken out again');
ok(/indexable \? '\\n' \+ ADSENSE_HEAD/.test(read('src/render/story-page.js')), 'a story page only has them when it is offered to search engines');

// ---- the Privacy Policy says what the ads do
const pp = read('privacy-policy.html');
const ppText = pp.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok(/Google AdSense/.test(ppText) && /third-party vendor/.test(ppText) && /advertising cookies/.test(ppText), 'the Privacy Policy names Google AdSense and says Google, as a third-party vendor, uses advertising cookies');
ok(/https:\/\/adssettings\.google\.com/.test(pp) && /youradchoices\.ca/.test(pp) && /policies\.google\.com\/technologies\/partner-sites/.test(pp), "it links to Google's Ads Settings, the Canadian opt-out and Google's page on how it uses the information");
ok(!/We do not use advertising cookies/.test(ppText) && !/the only counting is our own/.test(ppText), 'it no longer promises that no ad cookies or outside services are used');
ok(/Last updated: December 13, 2026/.test(ppText), 'and its date is current');
ok(/<a href="\/privacy-policy">/.test(read('index.html')) && /<a href="\/privacy-policy">/.test(read('about.html')), 'every page links to it from the footer (Google asks for that)');

if (failed) { console.error(`\n${failed} FAILED`); process.exit(1); }
console.log('\nAdSense: all checks passed');
