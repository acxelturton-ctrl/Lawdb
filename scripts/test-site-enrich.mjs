// Filling in a new listing's logo and cover from the firm's own website when it is approved (src/lib/site-enrich.js), and the logo and cover
// a person may add while adding a firm:
//   node --no-warnings scripts/test-site-enrich.mjs
// What is checked: a site that asks not to be read is not read; only what is missing is looked for and nothing already there is replaced;
// a logo, icon, badge or social picture is never taken as a cover; a picture must look right (a banner shape and size, a logo of a usable size);
// a website that fails never fails the approval; every run is written to the activity log; and the wiring (approval, admin button, form).
import { readFileSync } from 'node:fs';
import { logoCandidates } from '../src/lib/logo-finder.js';
import { robotsDisallows, siteUrl, coverCandidates, coverFits, logoFits, pickCover, pickLogo, fillFromSite, COVER_RULES, LOGO_RULES } from '../src/lib/site-enrich.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// ---- robots.txt ----
{
  ok(robotsDisallows('User-agent: *\nDisallow: /', '/'), 'a site that disallows everything for everyone is not read');
  ok(!robotsDisallows('User-agent: *\nDisallow: /admin\nDisallow: /wp-admin/', '/'), 'disallowing other folders does not stop the home page being read');
  ok(!robotsDisallows('User-agent: Googlebot\nDisallow: /', '/'), "a rule for another robot is not ours");
  ok(robotsDisallows('User-agent: LawDB-LogoFinder\nDisallow: /', '/'), 'a rule for LawDB itself is');
  ok(robotsDisallows('# no robots\nUser-agent: Bingbot\nUser-agent: *\nDisallow: /   # everything', '/'), 'several agent lines in a row share the rules under them, and comments are ignored');
  ok(!robotsDisallows('User-agent: *\nDisallow: /config\nDisallow:/*?author=*\nDisallow:/*&tag=*\nDisallow: /account$', '/') && !robotsDisallows('User-agent: *\nDisallow:/*?author=*', '/faq'), 'a rule about a query string (a Squarespace site has several) does not stop the pages being read');
  ok(robotsDisallows('User-agent: *\nDisallow: /account/', '/account/login') && robotsDisallows('User-agent: *\nDisallow: /*/private', '/en/private') && robotsDisallows('User-agent: *\nDisallow: /account$', '/account') && !robotsDisallows('User-agent: *\nDisallow: /account$', '/account/x'), 'prefix rules, a wildcard in the middle and a closing $ still work');
  ok(!robotsDisallows('', '/') && !robotsDisallows(undefined, '/') && !robotsDisallows('User-agent: *\nDisallow:', '/'), 'an empty file, or an empty Disallow, allows everything');
}

// ---- the address read ----
{
  ok(siteUrl('lawfirm.ca') === 'https://lawfirm.ca/' && siteUrl('www.lawfirm.ca/') === 'https://www.lawfirm.ca/', 'a bare domain becomes an https address');
  ok(siteUrl('http://lawfirm.ca/about') === 'https://lawfirm.ca/about', 'a plain http address is upgraded to https');
  ok(siteUrl('https://user:pw@lawfirm.ca/') === null && siteUrl('') === null && siteUrl('not a url ::') === null, 'a login in the address, nothing, or nonsense is not read');
  ok(siteUrl('http://127.0.0.1:8000/') === 'https://127.0.0.1:8000/' && siteUrl('http://127.0.0.1:8000/', { allowLocal: true }) === 'http://127.0.0.1:8000/', 'a computer on this network is read only when running tests');
}

// ---- which pictures on a page might be its banner ----
{
  const html = `<html><head>
    <meta property="og:image" content="/img/share-office.jpg">
    <meta name="twitter:image" content="https://cdn.example/logo-share.png">
  </head><body>
    <img src="/img/site-logo.png" class="logo" width="800" height="300">
    <img src="/wp-content/uploads/badges/best-lawyers.jpg" width="900" height="500">
    <img src="/icons/facebook.png" width="900" height="500">
    <div class="hero-banner"><img src="/img/hero-team.webp" srcset="/img/hero-600.webp 600w, /img/hero-1800.webp 1800w" width="1800" height="800"></div>
    <img src="/img/thumb.jpg" width="120" height="80">
    <img src="/img/second-photo.jpg" width="1000" height="600">
    <img src="/img/spinner.png" width="900" height="500">
    <img src="http://insecure.example/x.jpg" width="1000" height="600">
    <div style="background-image:url('/img/office-bg.jpg')"></div>
  </body></html>`;
  const c = coverCandidates(html, 'https://firm.example/');
  const urls = c.map((x) => x.url);
  ok(urls.includes('https://firm.example/img/share-office.jpg'), 'the picture the firm chose for sharing its page is a candidate (even without a file ending)');
  ok(!urls.some((u) => /logo|badge|facebook|spinner|thumb/.test(u)), 'logos, badges, social pictures, spinners and tiny pictures are never candidates');
  ok(urls.includes('https://firm.example/img/hero-1800.webp') && !urls.includes('https://firm.example/img/hero-600.webp'), 'the biggest of a picture\'s sizes is the one taken');
  ok(urls[0] === 'https://firm.example/img/hero-1800.webp', 'a picture in a hero or banner place comes first');
  ok(!urls.some((u) => u.startsWith('http://')), 'a plain http picture is not a candidate');
  ok(urls.includes('https://firm.example/img/office-bg.jpg'), 'a background picture is a candidate');
  ok(coverCandidates('<img src="http://127.0.0.1:9/a.jpg" width="1200" height="600">', 'http://127.0.0.1:9/', { allowLocal: true }).length === 1, 'a test site on this computer works when running tests');
  ok(coverCandidates('<meta property="og:image" content="/wp-content/uploads/2020/Our%20Logo.png">', 'https://x.example/').length === 0, 'a picture named logo is skipped even when it is the share picture');
}

// ---- does a file look right ----
{
  const png = (w, h, pad = 40 * 1024) => { const b = new Uint8Array(pad); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); b.set([0x49, 0x48, 0x44, 0x52], 12); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const info = (w, h) => ({ format: 'png', width: w, height: h });
  ok(coverFits(info(1600, 700), 200 * 1024) && coverFits(info(1200, 800), COVER_RULES.maxBytes), 'a wide, big photo is a cover');
  ok(!coverFits(info(800, 400), 200 * 1024) && !coverFits(info(1600, 300), 200 * 1024), 'too small, or too short, is not');
  ok(!coverFits(info(1000, 1000), 200 * 1024) && !coverFits(info(2400, 300), 200 * 1024), 'a square or a strip is not');
  ok(!coverFits(info(1600, 700), 3 * 1024) && !coverFits(info(1600, 700), COVER_RULES.maxBytes + 1), 'a flat graphic (tiny file) or a very heavy file is not');
  ok(!coverFits(null, 5000) && !coverFits(info(1600, 700), 0), 'nothing is not');
  ok(logoFits(info(180, 180), 20000) && logoFits(info(600, 150), 20000), 'a square icon or a wordmark is a logo');
  ok(!logoFits(info(32, 32), 2000) && !logoFits(info(60, 400), 20000) && !logoFits(info(1200, 100), 20000) && !logoFits(info(300, 300), LOGO_RULES.maxBytes + 1), 'a favicon, a sliver, a banner strip or a heavy file is not');

  // the pickers take the first usable one, skipping files that fail
  const files = { 'https://f.example/a.jpg': png(300, 200), 'https://f.example/b.jpg': png(1600, 700), 'https://f.example/c.jpg': png(1700, 700) };
  const get = async (_env, url) => { if (url.endsWith('/boom.jpg')) throw new Error('503'); if (!files[url]) throw new Error('404'); return { url, bytes: files[url], truncated: false }; };
  const html = '<div class="hero"><img src="/boom.jpg" width="1600"><img src="/a.jpg" width="1600"><img src="/b.jpg" width="1600"><img src="/c.jpg" width="1600"></div>';
  const cover = await pickCover({}, html, 'https://f.example/', { get });
  ok(cover && cover.url === 'https://f.example/b.jpg', 'a candidate that fails to load, or is too small, is passed over for the next');
  ok((await pickCover({}, html, 'https://f.example/', { get, skip: new Set(['https://f.example/b.jpg']) })).url === 'https://f.example/c.jpg', 'a picture already used as the logo is skipped');
  ok(!(await pickCover({}, '<p>no pictures</p>', 'https://f.example/', { get })), 'a page with no picture gives none');
  const logoHtml = '<link rel="apple-touch-icon" sizes="180x180" href="/touch.png"><meta property="og:image" content="https://f.example/b.jpg">';
  const logoFiles = { 'https://f.example/touch.png': png(180, 180, 30000) };
  const logo = await pickLogo({}, logoHtml, 'https://f.example/', { get: async (_e, u) => { if (!logoFiles[u]) throw new Error('404'); return { url: u, bytes: logoFiles[u], truncated: false }; } });
  ok(logo && logo.url === 'https://f.example/touch.png' && logo.source === 'site icon', 'the site icon is taken as a logo');
  const kept = (src) => logoCandidates(`<img src="${src}" alt="">`, 'https://f.example/').length;
  ok(!kept('/up/TGAM_Best-Law-Firms2026_EN_Logo_White.png') && !kept('/up/chamber-of-commerce-logo.png') && !kept('/up/logo-gdpr.png') && kept('/up/chambers-law-logo.png') === 1 && kept('/up/smith-law-firm-logo.png') === 1, 'award, chamber of commerce and GDPR badges are never the logo; a firm called Chambers still gets its own');
  ok(!(await pickLogo({}, '<meta property="og:image" content="https://f.example/b.jpg">', 'https://f.example/', { get })), 'a share picture is never taken as a logo');
}

// ---- the whole job, with a pretend database, website and storage ----
{
  const png = (w, h, pad = 40 * 1024) => { const b = new Uint8Array(pad); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); b.set([0x49, 0x48, 0x44, 0x52], 12); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const site = {
    'https://firm.example/robots.txt': 'User-agent: *\nDisallow: /private',
    'https://firm.example/': '<html><head><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"></head><body><div class="hero"><img src="/office.jpg" width="1800" height="800"></div></body></html>',
    'https://firm.example/touch.png': png(180, 180, 30000),
    'https://firm.example/office.jpg': png(1800, 800, 200 * 1024),
  };
  const mkGet = (overrides = {}) => { const calls = []; const get = async (_e, url) => { calls.push(url); const v = { ...site, ...overrides }[url]; if (v === undefined) throw new Error('The website answered 404.'); if (v instanceof Error) throw v; return { url, bytes: typeof v === 'string' ? new TextEncoder().encode(v) : v, truncated: false }; }; get.calls = calls; return get; };
  const mkEnv = ({ data, status = 'live', images = {} } = {}) => {
    const log = [];
    const env = { log, DB: { prepare: (sql) => { let args = []; const q = { bind: (...a) => { args = a; return q; },
      first: async () => { if (/FROM firms WHERE slug/.test(sql)) return { status, data: JSON.stringify(data) }; if (/FROM firm_images/.test(sql)) return images[args[1]] ? { x: 1 } : null; return null; },
      run: async () => { log.push({ sql, args }); return {}; } }; return q; } } };
    return env;
  };
  const firm = { name: 'Firm LLP', website: 'https://firm.example', type: 'mono' };
  const actor = { id: 1, email: 'admin@example.com' };
  const saved = () => { const list = []; const save = async (_env, _a, slug, req) => { const u = new URL(req.url); list.push({ slug, kind: u.searchParams.get('kind'), alt: u.searchParams.get('alt'), size: (await req.arrayBuffer()).byteLength }); }; save.list = list; return save; };
  const audits = (env) => env.log.filter((l) => /INSERT INTO audit_log/.test(l.sql)).map((l) => ({ action: l.args[2], id: l.args[4], detail: JSON.parse(l.args[5] || 'null') }));

  { // both missing
    const env = mkEnv({ data: firm }), save = saved(), get = mkGet();
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(r.logo === 'https://firm.example/touch.png' && r.cover === 'https://firm.example/office.jpg', 'a firm with neither gets the logo and the cover found on its website');
    ok(save.list.length === 2 && save.list[0].kind === 'logo' && save.list[0].alt === 'Firm LLP logo' && save.list[1].kind === 'cover' && save.list[1].alt === 'Firm LLP' && save.list.every((s) => s.slug === 'firm-llp' && s.size > 1000), 'they are saved as an ordinary logo and cover, with a description');
    const a = audits(env);
    ok(a.length === 1 && a[0].action === 'site.fill' && a[0].id === 'firm-llp' && a[0].detail.logo === r.logo && a[0].detail.cover === r.cover, 'the run is written to the activity log');
  }
  { // only the cover is missing: the logo is not even looked for
    const env = mkEnv({ data: { ...firm, type: 'logo', src: 'img/abc' } }), save = saved(), get = mkGet();
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(r.logo === null && r.cover && save.list.length === 1 && save.list[0].kind === 'cover', 'a firm that has a logo only gets a cover');
  }
  { // nothing missing: the website is not touched at all
    const env = mkEnv({ data: { ...firm, type: 'logo', src: 'images/logos/x.png', heroImage: 'images/hero/x.webp' } }), save = saved(), get = mkGet();
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(r.skipped === 'nothing is missing' && get.calls.length === 0 && save.list.length === 0, 'a firm that has both is left alone, and its website is not read');
  }
  { // an owner's own upload that is not on the record yet
    const env = mkEnv({ data: firm, images: { logo: true, cover: true } }), save = saved(), get = mkGet();
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(r.skipped === 'nothing is missing' && save.list.length === 0, 'a logo and cover the owner already uploaded are never replaced');
  }
  { // a person checked the website: it has no usable logo of the firm's own
    const env = mkEnv({ data: { ...firm, logoChecked: true } }), save = saved(), get = mkGet();
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(!r.logo && !save.list.some((x) => JSON.stringify(x).includes('"logo"')), 'a listing marked logoChecked is not given a logo from its website again');
  }
  { // an owner uploads while the website is being read
    let reads = 0;
    const env = mkEnv({ data: firm });
    const base = env.DB.prepare;
    env.DB.prepare = (sql) => { const q = base(sql); if (/FROM firm_images/.test(sql)) { const first = q.first; q.bind = (...a) => { const inner = q; return { first: async () => { reads++; return reads > 2 ? { x: 1 } : null; }, run: inner.run }; }; } return q; };
    const save = saved(), get = mkGet();
    await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(save.list.length === 0, 'a logo or cover that appears while the website is being read is not replaced');
  }
  { // not live
    const save = saved(), get = mkGet();
    ok((await fillFromSite(mkEnv({ data: firm, status: 'pending' }), actor, 'firm-llp', { get, save })).skipped === 'not a live listing' && get.calls.length === 0, 'a listing that is not live is not looked up');
    ok((await fillFromSite(mkEnv({ data: { ...firm, website: '' } }), actor, 'firm-llp', { get, save })).skipped === 'no website on file', 'a firm with no website is skipped');
  }
  { // the website asks not to be read
    const env = mkEnv({ data: firm }), save = saved(), get = mkGet({ 'https://firm.example/robots.txt': 'User-agent: *\nDisallow: /' });
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(r.note === 'the website asks not to be read' && !get.calls.includes('https://firm.example/') && save.list.length === 0 && audits(env).length === 1, 'a website that disallows robots is not read, and that is logged');
  }
  { // robots.txt missing: carry on; the site down: no throw
    const env = mkEnv({ data: firm }), save = saved(), get = mkGet({ 'https://firm.example/robots.txt': new Error('The website answered 404.') });
    ok((await fillFromSite(env, actor, 'firm-llp', { get, save })).cover, 'a site with no robots.txt is read');
    const env2 = mkEnv({ data: firm }), get2 = mkGet({ 'https://firm.example/': new Error('The website answered 503.') });
    const r2 = await fillFromSite(env2, actor, 'firm-llp', { get: get2, save: saved() });
    ok(/could not be read/.test(r2.note) && !r2.logo && !r2.cover && audits(env2).length === 1, 'a website that is down changes nothing, says so, and does not throw');
  }
  { // nothing suitable
    const env = mkEnv({ data: firm }), save = saved(), get = mkGet({ 'https://firm.example/': '<html><body><p>Coming soon</p></body></html>' });
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save });
    ok(/no suitable logo or cover/.test(r.note) && save.list.length === 0, 'a page with nothing suitable adds nothing and says so');
  }
  { // saving fails: still no throw
    const env = mkEnv({ data: firm }), get = mkGet(), quiet = console.error;
    console.error = () => {}; // the failure is logged on purpose; keep this test's output clean
    const r = await fillFromSite(env, actor, 'firm-llp', { get, save: async () => { throw new Error('storage is down'); } });
    console.error = quiet;
    ok(/went wrong/.test(r.note), 'a failure while saving is caught');
  }
}

// ---- the wiring ----
{
  const admin = read('src/routes/admin.js'), account = read('src/routes/account.js'), images = read('src/lib/images.js'), worker = read('src/worker.js'), ui = read('admin/ui.js'), acc = read('account/account.js');
  ok(/if \(body\.status === 'approved'\) exec\(fillFromSite\(env, admin, m\.slug\)(?:\.then\(\(\) => fillCommentsFromSite\(env, admin, m\.slug\)\))?(?:\.then\(\(\) => fillFaqsFromSite\(env, admin, m\.slug\)\))?\)/.test(admin), 'approving a listing starts the look-up, after the answer (then the look for client comments, scripts/test-comments-finder.mjs)');
  ok(/route\('POST', '\/api\/admin\/firms\/:slug\/fill-from-site', admin\.fillFromSiteNow\)/.test(worker) && /export async function fillFromSiteNow[\s\S]{0,200}requireAdmin/.test(admin), 'the admin can run it for a firm, and only the admin');
  // the creator of a pending listing may add a logo and cover: not a stranger, not an approved owner's Featured rules, not photos
  ok(/m\.status = 'pending' AND f\.status = 'pending' AND f\.created_by = \?1/.test(account) && /if \(setup && !\(await isSetupCreator/.test(account), 'only the person who created a still-pending listing can add pictures to it before approval');
  ok(/setup && kind === 'photo'/.test(images) && /!admin && !setup && !firm\.featured/.test(images), 'before approval it is a logo and a cover only; photos and later changes stay a Featured benefit');
  ok(/pictureProblem\(f\.logo\.files\[0\], 'Logo'\)/.test(acc) && /sendFirmPicture\(made\.slug, kind, file\)/.test(acc) && /export const PICTURE_MAX/.test(ui), 'the Add your firm form checks and sends the logo and cover');
}

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nsite-enrich: all checks passed');
