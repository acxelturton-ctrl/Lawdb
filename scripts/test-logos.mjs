// Firm logos are shown whole on their own colour (src/lib/logo-look.js, logo-fit.js):  node --no-warnings scripts/test-logos.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { logoLook, logoKey, coverLook, CHARCOAL } from '../src/lib/logo-look.js';
import { LOGO_COLORS, COVER_COLORS } from '../src/lib/logo-colors.generated.js';
import { renderFirmPage } from '../src/render/firm-page.js';
import { homeFirmCard } from '../src/render/home-cards.js';

let failed = 0; const ok = (c, m) => { console.log(c ? 'PASS ' : 'FAIL ', m); if (!c) failed++; };
const HEX = (c) => `#${c}`; // a firm's own colour, not one of the site's (scripts/recolor-site.mjs --check reads every #rrggbb as a page colour)
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const js = read('logo-fit.js'), css = read('site.css');

// ---- the lists
const browserList = JSON.parse(/var LIST = (\{.*\}); \/\/ GENERATED/.exec(js)[1]);
ok(JSON.stringify(browserList) === JSON.stringify(LOGO_COLORS) && Object.keys(LOGO_COLORS).length > 200, 'the browser and the Worker use the same list');
ok(Object.values(LOGO_COLORS).every((v) => v === 1 || v === 2 || /^[0-9a-f]{6}$/.test(v)) && Object.values(COVER_COLORS).every((v) => /^[0-9a-f]{6}$/.test(v)), 'every entry is charcoal, a photograph or a colour');
ok(/^#[ef][0-9a-f]{5}$/.test(logoLook({ src: 'images/logos/barbarian-law.jpg' }).bg) && logoLook({ src: '/images/logos/barbarian-law.jpg' }).full, 'Barbarian Law\'s logo sits on its own orange');

// ---- the look
const NAVY = 'images/logos/test-navy.png', LETTERS = 'images/logos/test-white.png', FACE = 'img/' + 'f'.repeat(24), CARD = 'img/' + 'c'.repeat(24);
LOGO_COLORS[logoKey(NAVY)] = '102030'; LOGO_COLORS[logoKey(LETTERS)] = 1; LOGO_COLORS[logoKey(FACE)] = 2; COVER_COLORS[logoKey(CARD)] = 'ffffff';
ok(logoLook({ src: LETTERS }).bg === CHARCOAL && !logoLook({ src: LETTERS }).full, 'white letters go on charcoal');
ok(['images/logos/other.png', '', undefined, null].every((src) => logoLook({ src }).bg === '' && !logoLook({ src }).full), 'anything else stays on white');
ok(logoLook({ logoBg: HEX('aabbcc'), src: NAVY }).bg === HEX('aabbcc') && logoLook({ logoBg: 'red;x', src: 'x.png' }).bg === '', 'a colour saved on the firm wins, and only a real colour is used');
ok(coverLook('/' + CARD) === '#ffffff' && coverLook('images/hero/photo.webp') === '' && coverLook('') === '', 'a cover that is a flat graphic is known, a photo is not');
const firm = { slug: 'acme', handle: 'acme', name: 'Acme Law', city: 'Toronto', province: 'ON', address: '1 Bay St, Toronto', phone: '+14165550100', about: 'We help. '.repeat(40), type: 'logo' };
const page = (f) => renderFirmPage({ firm: { ...firm, ...f }, hours: null });
ok(page({ src: NAVY }).includes(`<span class=\"li-logo li-logo-full\" style=\"background:${HEX('102030')}\">`) && page({ src: NAVY }).includes(`class=\"sk-av sk-av-full\" style=\"background:${HEX('102030')}\"`), 'the profile draws the logo on its colour, and so does the bar at the bottom of a phone');
ok(/<span class="li-logo" style="background:#2a2a2a">/.test(page({ src: LETTERS })) && /<span class="li-logo li-logo-photo">/.test(page({ src: FACE })), 'white letters on charcoal, a photograph as a photo');
ok(/li-cover"><img [^>]*style="object-fit:contain;background:#ffffff;"/.test(page({ src: NAVY, heroImage: CARD })) && /li-cover"><img [^>]*style="object-position:center;"/.test(page({ src: NAVY, heroImage: 'images/hero/photo.webp' })), 'a logo used as a cover is shown whole; a photo still fills it');
ok(homeFirmCard({ ...firm, src: NAVY }).includes(`<span class=\"lc-logo\" style=\"background:${HEX('102030')}\">`), 'the Featured cards on the home page do the same');
ok(/li-logo-full img\{ padding:0; object-fit:contain; \}/.test(css) && /li-logo-photo img\{ padding:0; object-fit:cover; \}/.test(css) && /sk-av-full img\{ padding:11%; object-fit:contain;/.test(css), 'a logo is never cropped');
ok(/\.lc-cover\.brand\{ background:#fff;/.test(css), 'a logo card is white, not cream');
ok(/logo-fit\.js/.test(read('site.js')) && /<script src="\/logo-fit\.js"/.test(read('account/index.html')), 'every public page and the owner\'s dashboard load it');

ok(/\.hm-map\{ position:relative; isolation:isolate;/.test(read('home-map.css')), 'the logos on the home page map stay under the search suggestions');

// ---- the same in the browser, with a pretend page
const load = (img, box, pixels) => {
  const win = { getComputedStyle: () => ({ borderTopLeftRadius: box?.round ? '50%' : '12px' }) };
  const canvas = { getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: pixels(w, h) }) }) };
  vm.runInNewContext(js.replace(/var LIST = \{.*\};/, `var LIST = ${JSON.stringify({ [logoKey(NAVY)]: '102030', [logoKey(LETTERS)]: 1, [logoKey(FACE)]: 2 })};`), { window: win, document: { images: img ? [img] : [], addEventListener() {}, createElement: () => canvas }, location: { origin: 'https://lawdb.ca' }, getComputedStyle: win.getComputedStyle, URL, Math, Array, Object, Uint8Array });
  return win.LawdbLogo;
};
const paint = (h, w, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y, w, h), (y * w + x) * 4); return d; };
const show = (path, { round = false, wide = false, cover = false, pixels = () => new Uint8ClampedArray(0) } = {}) => {
  const classes = cover ? ['li-cover'] : wide ? ['lc-cover', 'brand'] : ['hj-logo'];
  const box = { round, style: {}, classList: { contains: (c) => classes.includes(c) }, parentNode: { className: '' } };
  const img = { tagName: 'IMG', src: 'https://lawdb.ca/' + path, naturalWidth: 60, naturalHeight: 60, complete: true, style: {}, at: {}, parentNode: box, closest: () => (cover ? null : box), getAttribute(k) { return this.at[k]; }, setAttribute(k, v) { this.at[k] = v; }, removeAttribute() { this.style = {}; } };
  load(img, box, pixels); return { box: box.style, img: img.style };
};
ok(load(null).key('/' + NAVY) === logoKey(NAVY), 'both sides name a picture the same way');
{ const a = show(NAVY), b = show(NAVY, { round: true }), c = show(LETTERS), d = show(FACE), e = show('images/logos/plain.png');
  ok(a.box.background === HEX('102030') && a.img.padding === '0' && a.img.objectFit === 'contain', 'a list draws the logo on its colour, edge to edge');
  ok(b.box.background === HEX('102030') && b.img.padding === '11%', 'in a circle it keeps a little room, so its corners are not cut off');
  ok(c.box.background === '#2a2a2a' && c.img.padding === undefined && d.img.objectFit === 'cover' && e.box.background === undefined, 'charcoal keeps its padding, a photograph fills the box, a logo that is in no list is left alone'); }
// pictures uploaded after the scan are read
const N = [16, 32, 64, 255], W = [255, 255, 255, 255], O = [0, 0, 0, 0], up = 'img/' + 'a'.repeat(24);
const letters = (ink, ground) => (w, h) => paint(h, w, (x, y) => (y > h * 0.3 && y < h * 0.7 && x > w * 0.1 && x < w * 0.9 && x % 12 < 5 ? ink : ground));
ok(show(up, { pixels: letters(W, N) }).box.background === HEX('102040'), 'white letters on navy: navy');
ok(show(up, { pixels: letters(N, W) }).box.background === undefined, 'navy letters on white: white');
ok(show(up, { pixels: letters(W, O) }).box.background === '#2a2a2a' && show(up, { pixels: letters(N, O) }).box.background === undefined, 'white letters on nothing: charcoal; navy letters on nothing: white');
ok(show(up, { pixels: (w, h) => paint(h, w, (x, y) => (x < 8 || y < 8 || x > w - 9 || y > h - 9 ? O : x % 8 < 4 ? N : W)) }).box.background === undefined, 'a white panel with writing on it, on nothing: white, not charcoal');
ok(show(up, { pixels: (w, h) => paint(h, w, (x) => (x % 20 < 10 ? N : O)) }).box.background === undefined, 'a coloured drawing with gaps in it is not filled in with its own colour');
ok(show(up, { cover: true, pixels: (w, h) => paint(h, w, (x, y) => (y > h * 0.4 && y < h * 0.6 && x > w * 0.1 && x < w * 0.9 && x % 9 < 4 ? N : W)) }).img.objectFit === 'contain' && show(up, { cover: true, pixels: (w, h) => paint(h, w, (x, y) => [x * 4 % 256, y * 4 % 256, 90, 255]) }).img.objectFit === undefined, 'an uploaded cover that is a logo is shown whole; a photo is not');

// ---- the listings that showed somebody else's logo (migrations/0075_wrong_logos.sql)
{
  const wrong = { 'ross-mcbride-llp': 'img/669add1fc8caa590d12810a8', 'ppd-law-office-brandon': 'img/e2912da30e6c29b6373dd44e', 'nyota-avocate': 'images/logos/nyota-avocate.png', 'harris-ramdowar-professional-corporation': 'images/logos/harris-ramdowar-professional-corporation.svg' };
  const run = (src) => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, data TEXT, updated_at TEXT); CREATE TABLE firm_images (id TEXT, firm_slug TEXT, kind TEXT)');
    for (const s of [...Object.keys(wrong), 'other-firm']) {
      db.prepare('INSERT INTO firms VALUES (?, ?, ?)').run(s, JSON.stringify({ name: s, type: 'logo', initials: 'AB', src: src || wrong[s] || 'img/x', heroImage: 'images/hero/a.webp' }), 'before');
      db.prepare('INSERT INTO firm_images VALUES (?, ?, ?)').run((src || wrong[s] || 'img/x').split('/').pop(), s, 'logo'); db.prepare('INSERT INTO firm_images VALUES (?, ?, ?)').run('cover1', s, 'cover');
    }
    db.exec(read('migrations/0075_wrong_logos.sql'));
    return { firms: Object.fromEntries(db.prepare('SELECT * FROM firms').all().map((r) => [r.slug, { ...JSON.parse(r.data), at: r.updated_at }])), images: db.prepare('SELECT firm_slug, kind FROM firm_images').all() };
  };
  const a = run(), b = run('img/their-own-upload');
  ok(Object.keys(wrong).every((s) => { const f = a.firms[s]; return f.type === 'mono' && !('src' in f) && f.logoChecked === true && f.heroImage && f.at !== 'before'; }), 'the four listings show initials, keep their cover, and are marked as looked at');
  ok(a.firms['ppd-law-office-brandon'].initials === 'PPD' && a.firms['ross-mcbride-llp'].initials === 'AB', 'PPD Law Office reads PPD; the others keep their own initials');
  ok(a.images.filter((i) => i.kind === 'logo' && /^(ross|ppd)/.test(i.firm_slug)).length === 0 && a.images.filter((i) => i.kind === 'cover').length === 5, 'the two wrong uploads are gone, so a later picture edit cannot bring them back');
  ok(a.firms['other-firm'].src === 'img/x' && a.firms['other-firm'].at === 'before' && Object.keys(wrong).every((s) => b.firms[s].src === 'img/their-own-upload' && b.firms[s].at === 'before') && b.images.length === 10, 'no other firm changes, and a logo uploaded since is never touched');
  ok(logoLook({ src: 'images/logos/pushor-mitchell-llp.png' }).bg === '' && logoLook({ src: 'images/logos/pare-duquette-avocats-inc-drummondville.png' }).full, 'the two real logos: Pushor Mitchell on white, Paré Duquette on its own dark square');
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('logos: all checks passed');
