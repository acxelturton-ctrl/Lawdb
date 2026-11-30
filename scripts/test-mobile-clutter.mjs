// Keeping a phone screen calm (the owner's list, 30 November 2026: a signed-in member had a bar along the bottom, the "Ask LawDB AI" hint popped up at once
// and covered things, and the map caption sat on top of the search suggestions):
//   node scripts/test-mobile-clutter.mjs
//  - there is no member tab bar along the bottom of a phone, and nothing still makes room for one;
//  - the AI hint waits, shows for a few seconds, fades by itself, is not shown again for a day, keeps quiet while something else is asking for attention,
//    and sits beside the round button (never on it or on the scroll-to-top arrow);
//  - the map's caption is layered under the hero (where the search suggestions open), and the location question sits above the sign-in sheet.
import { readFileSync } from 'node:fs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
const lw = read('lw-app.js'), lwCss = read('lw-app.css'), ai = read('ai-search.js'), aiCss = read('ai-search.css'), site = read('site.css'), map = read('home-map.css'), home = read('index.html'), loc = read('locate.js');

// ---- no bar along the bottom
ok(!/lw-tabbar|lw-has-tabs|tabbar/i.test(lw + lwCss + aiCss + site), 'no member tab bar, and no style still makes room for one (lw-app, ai-search, site)');
ok(/class = 'lw-ava'|className = 'lw-ava'/.test(lw) && /lw-panel/.test(lw) && /Your feed/.test(lw) && /My network/.test(lw) && /Saved stories/.test(lw) && /Profile and settings/.test(lw) && /Sign out/.test(lw), 'the header avatar still opens the panel with everything a member needs (feed, network, saved stories, profile, sign out)');
ok(/body\.lw-focus \.site-header\{display:none\}/.test(lwCss), 'the account page keeps hiding the site header on its focus screens');

// ---- the AI hint
const num = (re) => Number((ai.match(re) || [])[1]);
const wait = num(/NUDGE_WAIT = (\d+)/), shown = num(/NUDGE_SHOWN = (\d+)/), tries = num(/NUDGE_TRIES = (\d+)/);
ok(wait >= 6000 && wait <= 15000, `it waits before it appears (${wait / 1000} seconds), not at once`);
ok(shown >= 3000 && shown <= 10000 && /classList\.add\('out'\)/.test(ai) && /\.aic-nudge\.out\{[^}]*opacity:0/.test(aiCss), `it stays a few seconds (${shown / 1000}) and then fades away by itself`);
ok(/NUDGE_DAY = 24 \* 3600 \* 1000/.test(ai) && /localStorage\.getItem\(NUDGE_AT\)/.test(ai) && /localStorage\.setItem\(NUDGE_AT/.test(ai) && /sessionStorage\.getItem\(NUDGE\)/.test(ai), 'it is not shown again for a day on the same device (and not twice in one visit)');
ok(/remember\(\); \/\/ counted as shown now/.test(ai), 'it counts as shown the moment it appears, so a reload does not bring it back');
ok(/getElementById\('lwloc'\)/.test(ai) && /classList\.contains\('has-sheet'\)/.test(ai) && /INPUT\|TEXTAREA\|SELECT/.test(ai) && tries >= 1 && tries <= 5, 'it keeps quiet while the location question, the sign-in sheet or a field being typed in is on screen, and tries again a few times at most');
ok(/\.aic-nudge\{[^}]*right:calc\(18px \+ 60px \+ 10px\)/.test(aiCss) && /@media \(max-width:640px\)\{ \.aic-nudge\{ right:calc\(18px \+ 56px \+ 10px\)/.test(aiCss), 'the hint sits beside the round button (to its left), on a computer and on a phone');
ok(!/\.aic-nudge\{[^}]*right:18px/.test(aiCss), 'it is no longer stacked above the button, where it covered the scroll-to-top arrow');

// ---- layers on the home page
const z = (css, sel) => Number((css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{[^}]*?z-index:\\s*(\\d+)')) || [])[1]);
const heroZ = z(home, '.hero5'), badgeZ = z(map, '.hm-badge');
ok(heroZ > 0 && badgeZ >= 0 && badgeZ < heroZ, `the map's caption (layer ${badgeZ}) is under the hero (layer ${heroZ}), where the search suggestions open, so it can never show through them`);
ok(/body\.has-sheet \.lwloc\{bottom:calc\(112px/.test(loc), 'on a phone the location question sits above the sign-in sheet instead of covering it');

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nmobile clutter checks passed');
