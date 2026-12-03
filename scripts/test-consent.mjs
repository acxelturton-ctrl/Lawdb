// The analytics choice (consent.js, site.js, locate.js, privacy-policy.html): Google's tag is loaded only after a visitor says yes, never when the
// browser says no (Do Not Track, Global Privacy Control), the answer is remembered for 180 days, and the Privacy Policy says so.
//   node --no-warnings scripts/test-consent.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failed++;
};

// consent.js is a plain browser script: run it the way a browser does, with a `module` to hand its functions to.
const src = readFileSync('consent.js', 'utf8');
const box = { module: { exports: {} }, Date, JSON, setTimeout, console };
vm.runInNewContext(src, box, { filename: 'consent.js' });
const C = box.module.exports;
const DAY = 86400000;

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const world = ({ nav = {}, now = 1_700_000_000_000, store = memory() } = {}) => {
  const clock = { t: now };
  const heard = [];
  const c = C.createConsent({ nav, store, now: () => clock.t });
  c.on((a) => heard.push(a));
  return { c, clock, store, heard };
};

// ---- the choice
ok(/^GTM-[A-Z0-9]{6,8}$/.test(C.TAG), `the container number has the form GTM- and 6 to 8 letters or digits (${C.TAG})`);
{
  const w = world();
  ok(w.c.state() === 'ask', 'a new visitor is asked');
  w.c.choose('yes');
  ok(w.c.state() === 'yes' && w.heard.join() === 'yes', 'after yes it is yes, and listeners hear it');
  w.clock.t += 179 * DAY;
  ok(w.c.state() === 'yes', 'still yes after 179 days');
  w.clock.t += 2 * DAY;
  ok(w.c.state() === 'ask', 'and asked again after 180 days');
}
{
  const w = world();
  w.c.choose('no');
  ok(w.c.state() === 'no', 'after no it is no (nothing is loaded, no bar)');
  w.c.choose('maybe'); w.c.choose(undefined); w.c.choose({ a: 'yes' });
  ok(w.c.state() === 'no' && w.heard.join() === 'no', 'anything else than yes or no is ignored');
  w.c.choose('yes');
  ok(w.c.state() === 'yes', 'and a visitor can change their mind');
}
{
  const w = world();
  w.store.setItem('lawdb.consent', JSON.stringify({ a: 'yes', t: w.clock.t + 5 * DAY }));
  ok(w.c.state() === 'ask', 'a note dated in the future (a clock set wrong) is not trusted');
  w.store.setItem('lawdb.consent', '{broken');
  ok(w.c.state() === 'ask', 'a damaged note means asking again');
  const blocked = world({ store: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } });
  blocked.c.choose('yes');
  ok(blocked.c.state() === 'ask', 'with storage blocked it asks on every page and never throws');
}
for (const [label, nav] of [['Global Privacy Control', { globalPrivacyControl: true }], ['Do Not Track', { doNotTrack: '1' }], ['Do Not Track ("yes")', { doNotTrack: 'yes' }]]) {
  const w = world({ nav });
  ok(w.c.state() === 'no' && w.c.signal(), `${label}: the answer is no, and no bar`);
  w.c.choose('yes');
  ok(w.c.state() === 'no', `${label}: even a saved yes does not load the tag`);
}
ok(world({ nav: { doNotTrack: '0', globalPrivacyControl: false } }).c.state() === 'ask', 'a browser that says it is fine with tracking is still asked');

// ---- Google's tag
const fakeWin = (cookie = '') => {
  const added = [], writes = [];
  const document = { head: { appendChild: (n) => added.push(n) }, createElement: () => ({}) };
  Object.defineProperty(document, 'cookie', { get: () => cookie, set: (v) => writes.push(v) });
  return { win: { document, location: { hostname: 'www.lawdb.ca' } }, added, writes };
};
{
  const { win, added } = fakeWin();
  ok(added.length === 0 && !win.dataLayer, 'before yes, nothing is loaded and there is no dataLayer');
  ok(C.loadTag(win) === true && added.length === 1, 'after yes the tag is added to the page');
  ok(added[0].src === 'https://www.googletagmanager.com/gtm.js?id=' + C.TAG && added[0].async === true, "it is Google's container script, async, with the container number");
  const cmds = [...win.dataLayer].map((a) => Array.from(a));
  ok(cmds[0][0] === 'consent' && cmds[0][1] === 'default' && cmds[0][2].analytics_storage === 'granted' && cmds[0][2].ad_storage === 'denied' && cmds[0][2].ad_user_data === 'denied' && cmds[0][2].ad_personalization === 'denied', 'consent mode: analytics allowed, advertising storage and personalised-ad signals denied');
  ok(cmds[1][0] === 'js' && cmds[1][1] instanceof Date, "then Google's own gtag('js', new Date()) line");
  ok(C.loadTag(win) === false && added.length === 1, 'asking twice loads it once');
}
{
  const { win, writes } = fakeWin('_ga=GA1.1.1; _ga_ABC123=GS1.1; _gid=2; sid=secret');
  C.loadTag(win);
  C.stopTag(win);
  const last = [...win.dataLayer].pop();
  ok(last[0] === 'consent' && last[1] === 'update' && last[2].analytics_storage === 'denied', 'a no after a yes tells the tag to stop');
  ok(writes.some((w) => /^_ga=;expires=Thu, 01 Jan 1970/.test(w)) && writes.some((w) => /^_ga_ABC123=;expires=Thu, 01 Jan 1970/.test(w)) && writes.some((w) => /^_gid=;expires=Thu, 01 Jan 1970/.test(w)) && writes.some((w) => /domain=\.lawdb\.ca/.test(w)), "and removes Google's cookies, on the host and the parent domain");
  ok(!writes.some((w) => /^sid=/.test(w)), "but never the site's own cookies");
}

// ---- the bar
ok(['title', 'body', 'yes', 'no', 'more'].every((k) => C.TEXT.en[k] && C.TEXT.fr[k]), 'the bar has every line in English and in French');
ok(/Accept/.test(C.TEXT.en.yes) && /No thanks/.test(C.TEXT.en.no) && /Accepter/.test(C.TEXT.fr.yes) && /Non merci/.test(C.TEXT.fr.no), 'Accept and No thanks (Accepter and Non merci)');
ok(!/lwcons-(yes|go)/.test(src) && (src.match(/\.lwcons button\{/g) || []).length === 1, 'both answers share one style: neither is nudged');
const cardZ = Number((src.match(/\.lwcons\{[^}]*?z-index:(\d+)/) || [])[1]);
const page = readFileSync('index.html', 'utf8');
const overlayZ = Number((page.match(/\.menu-overlay\{[^}]*?z-index:(\d+)/) || [])[1]);
ok(cardZ > 0 && cardZ < overlayZ && /body:has\(#menuDrawer\.open\) \.lwcons\{display:none\}/.test(src), `the bar (z-index ${cardZ}) sits under the open menu's overlay (${overlayZ}) and is hidden while it is open`);
ok(/\^\\\/\(admin\|account\)/.test(src) && /win\.top !== win\.self/.test(src), 'not in the admin or member pages, and not inside another page');
ok(/data-lw-consent="reopen"/.test(src) && /LawdbConsent = \{[\s\S]*?reopen: function/.test(src), 'a button marked data-lw-consent="reopen" shows the bar again');

// ---- nothing reaches Google before yes: the address of Google's tag is in consent.js and nowhere else
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.git', '.wrangler', 'scripts', 'docs', 'data', 'db', 'migrations', 'images', 'email-previews'].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|js|mjs)$/.test(name)) files.push(p);
  }
};
walk('.');
const mentions = files.filter((f) => /googletagmanager\.com|google-analytics\.com/.test(readFileSync(f, 'utf8')));
ok(mentions.length === 1 && mentions[0] === 'consent.js', `the address of Google's tag is in one file only, consent.js (found in: ${mentions.join(', ') || 'none'})`);
ok(files.filter((f) => f.endsWith('.html') && /GTM-[A-Z0-9]{6,8}/.test(readFileSync(f, 'utf8'))).length === 0, 'and no page carries the container number in its own code');

// ---- how the pieces connect
const site = readFileSync('site.js', 'utf8');
ok(/cs\.src = '\/consent\.js\?v=1'/.test(site) && (site.match(/\baddLocate\(\);/g) || []).length === 1, 'site.js loads consent.js on every page, and locate.js only after it (or when it was already there)');
ok(/cs\.onload = addLocate; cs\.onerror = addLocate/.test(site), 'and locate.js still loads if consent.js cannot');
const loc = readFileSync('locate.js', 'utf8');
ok(/afterConsent\(show\)/.test(loc) && /LawdbConsent/.test(loc) && /lawdb:consent/.test(loc), 'the location card waits until the bar is answered, so the two are never stacked');

// ---- the Privacy Policy says what the bar does
const pp = readFileSync('privacy-policy.html', 'utf8');
const ppText = pp.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok(/<h2 id="analytics">Analytics \(only if you accept\)<\/h2>/.test(pp) && /Google Analytics/.test(ppText) && /Google Tag Manager/.test(ppText), 'the Privacy Policy has an Analytics section (the bar links to #analytics) that names Google Analytics and Tag Manager');
ok(/off until you say yes/.test(ppText) && /not loaded unless you tap Accept/.test(ppText) && /Do Not Track or Global Privacy Control signal, we treat that as a no/.test(ppText), 'it says nothing is loaded before Accept, and that Do Not Track and Global Privacy Control count as no');
ok(/180 days/.test(ppText) && /never longer than 14 months/.test(ppText), 'it says how long the answer, and the data, are kept');
ok(/data-lw-consent="reopen"/.test(pp) && /tools\.google\.com\/dlpage\/gaoptout/.test(pp), "and has the button to change the answer and a link to Google's opt-out add-on");
ok(!/third-party analytics|the only counting is our own|We do not use advertising cookies/.test(ppText), 'it no longer promises that no outside analytics are used');

if (failed) { console.error(`\n${failed} FAILED`); process.exit(1); }
console.log('\nAnalytics choice: all checks passed');
