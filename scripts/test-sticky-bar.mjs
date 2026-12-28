// The phone bar on a profile (the owner, 14 December 2026, after bestlawyers.com): it starts with the round picture of who the page is about (the firm's logo, or the lawyer's own
// photo on a lawyer's page), then Call and Request a consultation, and with JavaScript it comes up only after the visitor has scrolled past the top of the profile.
//   node --no-warnings scripts/test-sticky-bar.mjs
import { readFileSync } from 'node:fs';
import { renderFirmPage } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const css = readFileSync('site.css', 'utf8'), ai = readFileSync('ai-search.css', 'utf8'), sitejs = readFileSync('site.js', 'utf8');

const lawyer = { name: 'Ann Lee', slug: 'ann-lee', title: 'Partner', callYear: 2005, languages: ['French'], phone: '+14165550100', verified: { at: '2026-12-10', society: 'ON' }, confirmed: true };
const other = { name: 'Bo Chan', slug: 'bo-chan', title: 'Associate', callYear: 2015, languages: ['English'], confirmed: true };
const firm = { slug: 'firm-x', handle: 'firmx', name: 'Firm X LLP', city: 'Toronto', province: 'ON', phone: '+14165550123', website: 'https://www.firm.example', featured: false, about: 'x '.repeat(60), lawyers: [lawyer, other] };
const page = (f, view) => renderFirmPage({ firm: f, hours: null, images: [], articles: [], nearby: [], locations: [], origin: 'https://lawdb.ca', view });
const bar = (h) => (h.match(/<div class="pf-sticky"[\s\S]*?<\/div>/) || [''])[0];

// ---- the firm's page: the logo
const withLogo = page({ ...firm, src: 'images/logos/firm-x.png' });
let b = bar(withLogo);
ok(/^<div class="pf-sticky" data-watch="\.pf-card \.pf-actions">/.test(b), 'the bar watches the header card\'s buttons, so it comes up once they are out of sight');
ok(/<a class="sk-av" href="#top" aria-label="Back to the top of Firm X LLP"><img src="[^"]*images\/logos\/firm-x\.png" alt=""/.test(b), 'on a firm\'s page the round picture is the firm\'s logo, and it takes the visitor back to the top');
ok(b.indexOf('class="sk-av') < b.indexOf('class="sk-web"') && b.indexOf('class="sk-web"') < b.indexOf('class="sk-msg"') && b.indexOf('class="sk-msg"') < b.indexOf('class="sk-call"'), 'picture first, then Website, then Contact, then the phone number (as on bestlawyers.com)');
ok(/class="sk-web" href="https:\/\/www\.firm\.example" target="_blank" rel="noopener nofollow">Website<\/a>/.test(b), 'a Basic firm\'s Website button opens its site in a new tab, nofollow');
ok(/class="sk-web"[^>]*rel="noopener sponsored"/.test(bar(page({ ...firm, featured: true }))), 'a Featured firm\'s Website button is marked sponsored instead');
ok(/class="sk-msg" href="#contact" data-open-contact>Contact<\/a>/.test(b) && !/Request a consultation|>Call</.test(b), 'Contact opens the contact form (no more "Request a consultation" and "Call" in the bar)');
ok(/class="sk-call" href="tel:\+14165550123" aria-label="Call Firm X LLP"><svg[^>]*>[\s\S]*?<\/svg><span>\(416\) 555&#8209;0123<\/span><\/a>/.test(b), 'the phone number is shown as a link that calls');
ok(!/sk-web/.test(bar(page({ ...firm, website: '' }))) && /class="sk-msg"/.test(bar(page({ ...firm, website: '' }))), 'a firm with no website has no Website button');
ok(!/sk-call/.test(bar(page({ ...firm, phone: '' }))) && /class="sk-web"/.test(bar(page({ ...firm, phone: '' }))), 'a firm with no phone number has no number in the bar');
ok(!/sk-web/.test(bar(page({ ...firm, website: 'javascript:alert(1)' }))), 'a website that is not http(s) is never linked');
// a logo on its own colour fills the circle
ok(/<a class="sk-av sk-av-full" style="background:#2a2a2a"/.test(bar(page({ ...firm, src: 'images/logos/firm-x.png', logoBg: '#2a2a2a' }))), 'a logo drawn on its own colour fills the circle');
// no logo: the letters, and a logo from the firm\'s website goes over them
const noLogo = bar(page(firm));
ok(/<a class="sk-av"[^>]*><b>FX<\/b><\/a>/.test(noLogo), 'a firm with no logo shows the letters of its name in the circle (Firm X LLP -> FX): ' + noLogo.slice(0, 160));
const remote = bar(page({ ...firm, logoUrl: 'https://www.firm.example/logo.png' }));
ok(/<b>[A-Z]{1,3}<\/b><img src="https:\/\/www\.firm\.example\/logo\.png" alt="" [^>]*onerror="this\.remove\(\)"/.test(remote), 'a logo from the firm\'s website goes over the letters and disappears if it does not load');
ok(!/javascript:|<script/.test(bar(page({ ...firm, name: 'A "quoted" <b>name</b>', initials: '<i>' }))) && !/<b>name<\/b>/.test(bar(page({ ...firm, name: 'A "quoted" <b>name</b>' }))), 'a name with markup in it cannot break the bar');

// ---- a lawyer's page: the lawyer's own photo, or the letters of their name
const lp = page({ ...firm, featured: true, lawyers: [{ ...lawyer, photo: 'https://www.firm.example/ann.jpg', photoConfirmed: true }, other] }, { tab: 'lawyer', lawyer: 'ann-lee' });
if (!lp) ok(false, 'the lawyer test page did not render');
else {
  const lb = bar(lp);
  ok(/data-watch="\.lp-head"/.test(lb), 'on a lawyer\'s page the bar watches the lawyer\'s name block');
  ok(/<a class="sk-av sk-av-photo" href="#top" aria-label="Back to the top of Ann Lee"><img src="https:\/\/www\.firm\.example\/ann\.jpg"/.test(lb), 'on a lawyer\'s page the round picture is the lawyer\'s own photo');
  ok(/class="sk-web" href="https:\/\/www\.firm\.example"/.test(lb), 'a lawyer with no site of their own gets the firm\'s Website button');
  const lps = page({ ...firm, featured: true, lawyers: [{ ...lawyer, site: 'https://ann.example/about' }, other] }, { tab: 'lawyer', lawyer: 'ann-lee' });
  ok(lps && /class="sk-web" href="https:\/\/ann\.example\/about"/.test(bar(lps)), 'a lawyer with a site of their own gets that one');
  const lp2 = page({ ...firm, featured: true, lawyers: [lawyer, other] }, { tab: 'lawyer', lawyer: 'ann-lee' });
  ok(lp2 && /<a class="sk-av"[^>]*aria-label="Back to the top of Ann Lee"><b>AL<\/b><\/a>/.test(bar(lp2)), 'a lawyer with no photo shows the letters of their name (AL)');
  ok(!/class="sk-av[^>]*Firm X/.test(lb) && /class="sk-call" href="tel:\+14165550123" aria-label="Call Firm X LLP"/.test(lb), 'the picture is the lawyer\'s; Call still rings the firm (the number the page has)');
}

// ---- the script: shows the bar once the watched block has gone above the top, and the round picture scrolls to the top
const script = (withLogo.match(/<script>\(function\(\)\{var b=document\.querySelector\('\.pf-sticky'\)[\s\S]*?<\/script>/) || [''])[0];
ok(script && /IntersectionObserver/.test(script) && /boundingClientRect\.bottom<=0/.test(script) && /classList\.toggle\('sk-on'/.test(script) && /scrollTo\(\{top:0/.test(script) && /prefers-reduced-motion/.test(script), 'the script comes up with the bar after the top is out of sight, scrolls to the top on the picture, and respects reduced motion');
ok(/if\(!b\|\|!s\|\|!\('IntersectionObserver' in window\)\)return;/.test(script), 'with no IntersectionObserver (or nothing to watch) the script does nothing and the bar stays where it always was');
ok(page(firm).split('<script>(function(){var b=document.querySelector(\'.pf-sticky\')').length === 2, 'the script is on the page once');
// the script runs for real against a fake page
{
  let cb; const calls = [];
  const cls = () => { const set = new Set(); return { add: (c) => set.add(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); }, has: (c) => set.has(c) }; };
  const barEl = { classList: cls(), getAttribute: () => '.pf-card .pf-actions', querySelector: () => ({ addEventListener: (t, f) => { barEl.click = f; } }) };
  const doc = { querySelector: (q) => (q === '.pf-sticky' ? barEl : {}), body: { classList: cls() } };
  class IO { constructor(f) { cb = f; } observe() {} }
  new Function('document', 'IntersectionObserver', 'window', 'matchMedia', script.replace(/^<script>|<\/script>$/g, '').replace("'IntersectionObserver' in window", 'true'))(doc, IO, { scrollTo: (o) => calls.push(o) }, () => ({ matches: false }));
  ok(barEl.classList.has('sk-js') && doc.body.classList.has('sk-bar-js') && !barEl.classList.has('sk-on'), 'the script marks the page and the bar hidden at the start');
  cb([{ isIntersecting: false, boundingClientRect: { bottom: -40 } }]);
  ok(barEl.classList.has('sk-on') && doc.body.classList.has('sk-bar-on'), 'scrolled past the top: the bar comes up');
  cb([{ isIntersecting: true, boundingClientRect: { bottom: 120 } }]);
  ok(!barEl.classList.has('sk-on') && !doc.body.classList.has('sk-bar-on'), 'back at the top: the bar goes down again');
  cb([{ isIntersecting: false, boundingClientRect: { bottom: 700 } }]);
  ok(!barEl.classList.has('sk-on'), 'a block that is only below the screen (not scrolled past) does not bring the bar up');
  barEl.click({ preventDefault() {} });
  ok(calls.length === 1 && calls[0].top === 0 && calls[0].behavior === 'smooth', 'tapping the round picture scrolls smoothly to the top');
}

// ---- the profile card's logo is small on a phone (the owner, 14 December 2026: "nice and small"); a computer keeps the big one
ok(/@media \(max-width:719px\)\{\s*body\.pg-msp \.pf-card \.li-logo\{ width:68px; height:68px; margin-top:-38px; border-radius:18px;/.test(css), 'on a phone the logo on a profile card is 68px (it was 104px) and overlaps the cover by about half');
ok(/body\.pg-msp \.pf-card \.li-logo\{ width:104px; height:104px; margin-top:-66px;/.test(css), 'a computer keeps the 104px logo');
// ---- the styles
ok(/\.pf-sticky\.sk-js\{ transform:translateY\(115%\); visibility:hidden;/.test(css) && /\.pf-sticky\.sk-js\.sk-on\{ transform:none; visibility:visible;/.test(css), 'the bar is hidden below the screen until it is switched on');
ok(/\.pf-sticky a\.sk-av\{[^}]*border-radius:50%/.test(css) && /\.pf-sticky a\.sk-av-photo img\{ padding:0; object-fit:cover; \}/.test(css), 'the picture is a circle, and a face fills it');
ok(!/pf-sticky \.sk-msg\{[^}]*gradient/.test(css), 'the Request button is plain gold (no gradient)');
ok(/body\.pg-firm\.sk-bar-js:not\(\.sk-bar-on\) \.aic-launch\{ bottom:calc\(18px/.test(ai) && /ai-search\.css\?v=4/.test(sitejs), 'the round AI button stays low until the bar is up (and only when the page\'s script says the bar is hidden)');

ok(/\.pf-sticky \.sk-call\{[^}]*white-space:nowrap/.test(css), 'the phone number stays on one line');
ok(/\.wrap\.pf-wrap\{ padding-bottom:18px; \}/.test(css) && /\.site-footer[^{]*\{ padding-bottom:calc\(92px/.test(css), 'no empty gap above the footer: the room for the bar is under the footer\'s last line');

if (bad) { console.error(`${bad} sticky bar check(s) failed`); process.exit(1); }
console.log('sticky bar checks passed');
