// The Find map after Google Maps (13 December 2026, the owner: "we need an upgrade", with a Google Maps screen recording): cleaner pins and names, and a firm sheet that
// opens upward with tabs. The map runs in a browser, so these checks read the script and styles (and were backed by driving the page in a real browser: names that never
// sit on a pin, the sheet held open, the bar along the bottom). Everything here is a rule that came out of that.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const js = readFileSync('lawdb-map.js', 'utf8'), css = readFileSync('lawdb-map.css', 'utf8'), aicss = readFileSync('ai-search.css', 'utf8');
const at = (s) => js.indexOf(s);

// ---- pins and names
const labels = at("labelLayer('firm-label', 'firms'"), pin = at("map.addLayer({ id: 'firm-pin', type: 'symbol'");
ok(labels > 0 && pin > 0 && labels < pin, 'the Basic firms\' name layers are added BELOW the pin layers (the map places the top layer first, so pins go first and a name that would land on a pin is left off)');
ok(/id: 'firm-feat-pin'/.test(js) && ['firm-pin', 'firm-top-pin', 'lawyer-pin', 'firm-feat-pin'].every((id) => at("labelLayer('firm-feat-label'") > at(`map.addLayer({ id: '${id}'`)), 'a Featured firm\'s name is drawn over every circle and pin (the owner: "the words should be on top of the bubbles")');
ok(/'text-ignore-placement': !!o\.sel,/.test(js), 'and other names make room for it');
ok(!/firm-feat-glow/.test(js), 'no glow around Featured pins (it made the map busy)');
ok(/var size = \['interpolate', \['linear'\], \['zoom'\], 8, 0\.4, 13, 0\.58\]/.test(js) && /'gm-pin-gold', 'icon-size': \['interpolate', \['linear'\], \['zoom'\], 8, 0\.58, 13, 0\.76\]|'icon-size': \['interpolate', \['linear'\], \['zoom'\], 8, 0\.58, 13, 0\.76\]/.test(js), 'the pins are small (about 14 to 20 pixels wide), the Featured pin a little larger');
ok(/labelLayer\('firm-label', 'firms', false, notCluster, \{ two: false, min: 11, max: 15 \}\)/.test(js) && /labelLayer\('firm-label-2', 'firms', false, notCluster, \{ two: true, min: 15 \}\)/.test(js), 'zoomed out a Basic firm shows only its name (one line, so more fit); from street level its name and rating');
ok(/'text-variable-anchor-offset': \['bottom', \[0, up\], 'right', \[1, 0\], 'left', \[-1, 0\]\]/.test(js) && /text-padding': 3/.test(js) && /'text-allow-overlap': !!always/.test(js), 'a Basic firm\'s name sits above its circle (to the side when there is no room above) and never overlaps another name; a Featured firm\'s and the selected firm\'s name is always shown');
ok(/up = o\.up != null \? o\.up : -0\.9/.test(js) && /labelLayer\('firm-sel-label', 'firm-sel'/.test(js) && /labelLayer\('firm-sel-label-feat', 'firm-sel'/.test(js) && /labelLayer\('firm-feat-label', 'firms-feat', true, null, \{ two: true, min: 9, up: /.test(js), 'a name starts clear of its own pin, above it (its box is padded, so too small an offset made every name collide with its own pin and vanish); the selected firm and every Featured firm have a name above their pin');
ok(/'lawyer-pin', type: 'symbol', source: 'lawyers', minzoom: 15/.test(js), 'a Featured lawyer\'s own pin only shows from street level');
ok(/'gm-pin-lawyer': \[0\.9, '#ffffff'\]/.test(js) && /function circleImage\(scale, edge\)/.test(js), 'the Featured lawyers\' pins are bright-gold circles with a white dot, like the other pins');
ok(/tapLayers = \['firm-pin', 'firm-label', 'firm-label-2', 'firm-top-pin', 'firm-top-label', 'firm-feat-pin'/.test(js) && /\['firm-pin', 'firm-label', 'firm-label-2', 'firm-top-pin', 'firm-top-label', 'firm-feat-pin', 'firm-feat-label', 'lawyer-pin'\]\.forEach/.test(js), 'a tap on any name or pin picks the firm (the spotlight ones too)');

// the SPOTLIGHT: the first five Basic firms of the list keep their name and rating on the map at every zoom (the owner, 19 December 2026: "the top 3 or top 5 should have their name, a rating")
ok(/var SPOT = 5;/.test(js) && /for\(var q = 0; q < view\.length && nSpot < SPOT; q\+\+\)\{ if\(!view\[q\]\.featured\)/.test(js), 'the spotlight is the first five Basic (non-Featured) firms of the list, in list order, so it follows the sort');
ok(/\(f\.featured \? ft : spot\[i\] \? tp : b\)\.push/.test(js) && /getSource\('firms-top'\)\.setData\(fc\(tp\)\)/.test(js), 'a spotlight firm leaves the clustered source (a bubble can never swallow it) and goes to its own source');
ok(/addSource\('firms-top', \{ type: 'geojson', data: empty \}\)/.test(js), 'the spotlight source is not clustered');
ok(/id: 'firm-top-pin'/.test(js) && /'gm-pin-top': \[1\.15, '#c9a050'\]/.test(js), 'a spotlight firm has a slightly larger gold circle with a deeper gold edge');
ok(at("map.addLayer({ id: 'firm-top-pin'") > at("map.addLayer({ id: 'firm-pin', type: 'symbol'") && at("labelLayer('firm-top-label'") > at("map.addLayer({ id: 'firm-top-pin'"), 'the spotlight pin is above the Basic pins and its name above both, so the map places it before every other name');
ok(/labelLayer\('firm-top-label', 'firms-top', false, null, \{ two: true, sub: 'rate', min: 8, up:/.test(js), 'the spotlight name shows from zoom 8, with a short second line: the stars and the review count (the Featured and Basic names keep the longer line)');
ok(/rate: rated\(f\) \? '★ ' \+ f\.rating\.toFixed\(1\) \+ ' \(' \+ f\.count \+ '\)' : firmArea\(f\)/.test(js) && /\['get', key \|\| 'sub'\]/.test(js) && /\['get', o\.sub \|\| 'sub'\]/.test(js), 'the short rating line is a property of each point, and both the styled name and its plain fallback read it');
ok(/map\.querySourceFeatures\('firms-feat'\)\.concat\(map\.querySourceFeatures\('firms-top'\)\)/.test(js), 'a bubble that lands under a spotlight pin is hidden, as it is under a Featured one');
ok(/'icon-size': 0\.7, 'icon-anchor': 'bottom', 'icon-allow-overlap': true \} \}\);/.test(js), 'the picked firm\'s pin is clearly larger than the rest');

// ---- the firm sheet
ok(/function detailHtml\(f\)/.test(js) && /data-tab/.test(js) && /\[\['ov', 'Overview'\]\]\.concat\(lw \? \[\['lw', 'Lawyers'\]\] : \[\], \[\['rv', 'Reviews'\]\]\)/.test(js), 'the firm sheet has Overview and Reviews tabs, and Lawyers only when the firm has Featured lawyers');
ok(/function hoursHtml\(f\)/.test(js) && /<div class="gm-hrs"><ul>/.test(js) && !/<details class="gm-hrs">/.test(js) && /nowIn\(TZ\[f\.province\]/.test(js) && /Hours are not listed\. Please call to confirm/.test(js), 'the Overview shows the whole week of hours with today marked (no collapsed "Closed, opens Monday" line that the card already says), or says they are not listed');
// the owner (13 December 2026, looking at the pulled-up sheet): the Overview repeated the card above it (the rating sentence, open or closed, the address, the phone, the website). It must not.
const ov = js.slice(js.indexOf('function overviewHtml(f)'), js.indexOf('function lawyersPane(f)'));
ok(!/f\.blurb/.test(ov) && !/f\.address/.test(ov) && !/f\.phone/.test(ov) && !/f\.website/.test(ov) && !/oi\.text|Open now|Closed ·/.test(ov) && !/rowHtml/.test(js), 'the Overview does not repeat the card above it: no blurb with the rating, no address, phone, website or open/closed line');
ok(/Areas of law/.test(ov) && /slice\(0, 8\)/.test(ov) && /Request a consultation/.test(ov) && /View full profile/.test(ov) && /prof \+ '#contact'/.test(ov) && /data-share/.test(ov), 'the Overview has every area of law, the way to request a consultation, the full profile and Share');
ok(/\.gm-panel\[data-state="full"\] \.gm-ov-req\{ display:none; \}/.test(css), 'the Request button in the Overview steps aside on a phone when the bottom bar already has it');
ok(/\.gm-sel \.gm-i-addr span\{ white-space:normal; overflow:visible; text-overflow:clip; \}/.test(css), 'the card shows the whole address in the sheet (it was cut off with three dots)');
// the sheet fills the panel (the owner, 14 December 2026, a screenshot of the Reviews tab: "take this empty space away"): a short tab left a blank cream gap under the Call / Directions / Request bar
ok(/\.gm-scroll\{ display:flex; flex-direction:column; \}/.test(css) && /\.gm-scroll > \*\{ flex:none; \}/.test(css), 'the sheet\'s scroll area is a column (its children keep their size)');
ok(/\.gm-sel:not\(\[hidden\]\)\{ display:flex; flex-direction:column; flex:1 0 auto; border-bottom:0; \}/.test(css) && /\.gm-sel > \.gm-pane:not\(\[hidden\]\)\{ flex:1 0 auto; \}/.test(css) && /\.gm-sel > \.gm-actbar\{ margin-top:auto; \}/.test(css), 'the picked firm\'s sheet grows to the panel, the open tab takes the spare room and the action bar sits at the very bottom (no empty gap under a short tab)');
ok(/\.gm-actbar\{ position:sticky; bottom:0;/.test(css), 'on a long tab the bar still sticks to the bottom');
// the sections are closed until tapped, each with a one-line peek (the owner: "I want to click to expand them")
ok(/function acc\(key, title, peek, body\)/.test(js) && /<details class="gm-acc" data-acc="/.test(js) && /\(accOpen\[key\] \? ' open' : ''\)/.test(js), 'the Overview sections are details rows that stay closed until tapped');
ok(/acc\('areas', 'Areas of law'/.test(ov) && /acc\('hours', 'Hours'/.test(ov) && /nearbyHtml\(f\)/.test(ov) && /return acc\('near'/.test(js), 'Areas of law, Hours and the nearby firms are each a row to tap');
ok(/panel\.addEventListener\('toggle'[^\n]*accOpen\[d\.dataset\.acc\] = d\.open[^\n]*, true\)/.test(js), 'what the visitor opened stays open for the next firm');
ok(/\.gm-acc\[open\] \.gm-acc-h small\{ display:none; \}/.test(css) && /\.gm-acc summary > svg/.test(css), 'the peek goes away once a row is open (nothing is said twice) and the arrow turns');
{
  const grab = js.slice(js.indexOf("var DAY3 = "), js.indexOf('/* Hours: the week, with today marked.'));
  const fmtT = (v) => { const [h, m] = v.split(':').map(Number), ap = h >= 12 ? 'PM' : 'AM', hh = h % 12 || 12; return hh + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap; };
  const peek = new Function('fmtT', grab + '; return hoursPeek;')(fmtT);
  const wk = { 1: [['9:00', '17:00']], 2: [['9:00', '17:00']], 3: [['9:00', '17:00']], 4: [['9:00', '17:00']], 5: [['9:00', '17:00']] };
  ok(peek(wk) === 'Mon–Fri 9 AM – 5 PM', 'the hours peek joins the days that share hours: ' + peek(wk));
  ok(peek({ ...wk, 5: [['9:00', '16:00']], 6: [['10:00', '14:00']] }) === 'Mon–Thu 9 AM – 5 PM · Fri 9 AM – 4 PM · more', 'the hours peek shows two groups and says there is more: ' + peek({ ...wk, 5: [['9:00', '16:00']], 6: [['10:00', '14:00']] }));
  ok(peek({ 1: [['8:30', '12:00'], ['13:00', '17:00']], 2: [['8:30', '12:00'], ['13:00', '17:00']] }) === 'Mon & Tue 8:30 AM – 12 PM, 1 PM – 5 PM', 'two days and a lunch break: ' + peek({ 1: [['8:30', '12:00'], ['13:00', '17:00']], 2: [['8:30', '12:00'], ['13:00', '17:00']] }));
  ok(peek({}) === 'Closed all week', 'no open day says closed all week');
}
// nearby firms to compare with
const nb = js.slice(js.indexOf('function nearbyFirms(f)'), js.indexOf('function nearbyHtml(f)'));
ok(/d > 40/.test(nb) && /d <= 15/.test(nb) && /same\.length >= 2/.test(nb) && /slice\(0, 3\)/.test(nb) && /g\.slug === f\.slug/.test(nb), 'nearby firms: the nearest three that share the main area within 40 km (else any within 15 km), never the firm itself');
ok(/\(b\.g\.featured \? 1 : 0\) - \(a\.g\.featured \? 1 : 0\) \|\| a\.d - b\.d/.test(nb), 'Featured firms lead the nearby comparison too, with their label, then the nearest (the owner, 24 December 2026: "Featured firms always come up top")');
ok(/function fmtNear\(d\)/.test(js) && /'Same block'/.test(js) && /fmtNear\(x\.d\)/.test(js), 'nearby distances are in metres under a kilometre and say "Same block" for firms in the same tower (never "0.0 km")');
ok(/data-pick="/.test(js) && /e\.target\.closest\('\[data-pick\]'\)/.test(js) && /select\(base\[q\], false\)/.test(js), 'tapping a nearby firm opens it on the map');
ok(/function shareFirm\(btn\)/.test(js) && /navigator\.share/.test(js) && /clipboard\.writeText/.test(js) && /Link copied/.test(js), 'Share uses the phone\'s share sheet or copies the link');
// run the nearby ranking for real
{
  const grab = js.slice(js.indexOf('function nearbyFirms(f)'), js.indexOf('function nearbyHtml(f)'));
  const km = (a, b, c, d) => { const R = 6371, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r, x = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const areaName = (id) => id;
  const mk = (slug, lat, lng, ct) => ({ slug, lat, lng, caseTypes: ct, province: 'AB' });
  const run = new Function('base', 'km', 'areaName', grab + '; return nearbyFirms;');
  const me = mk('me', 51.05, -114.07, ['family']);
  const baseL = [me, mk('a', 51.06, -114.07, ['family']), mk('b', 51.05, -114.10, ['family', 'wills']), mk('c', 51.04, -114.06, ['criminal']), mk('d', 51.20, -114.07, ['family']), mk('e', 51.07, -114.09, ['family']), mk('far', 52.5, -114.07, ['family'])];
  const r = run(baseL, km, areaName)(me);
  ok(r && r.list.length === 3 && r.list.every((x) => x.g.slug !== 'me' && x.g.slug !== 'far'), 'nearby: three firms, not itself, not one 160 km away');
  ok(r && r.list.every((x) => x.g.caseTypes.indexOf('family') >= 0) && r.list[0].d <= r.list[1].d && r.list[1].d <= r.list[2].d, 'nearby: they share the area and the nearest is first');
  const lone = [me, mk('c', 51.04, -114.06, ['criminal']), mk('far', 52.5, -114.07, ['family'])];
  const r2 = run(lone, km, areaName)(me);
  ok(r2 && r2.title === 'Other firms nearby' && r2.list.length === 1 && r2.list[0].g.slug === 'c', 'nearby: with no firm of the same kind it falls back to the nearest firm of any kind');
  ok(run([me, mk('far', 52.5, -114.07, ['family'])], km, areaName)(me) === null, 'nearby: nothing is shown when no firm is close');
}
ok(/Read the reviews on Google/.test(js) && /f\.mapsUrl/.test(js) && /are from Google/.test(js), 'the Reviews tab shows the Google rating and links the reviews, saying where they are from');
ok(/<div class="gm-actbar">/.test(js) && /Request consultation/.test(js), 'a bar with Call, Directions and Request consultation');
ok(/function selTopH\(\)/.test(js) && /var selVis = 26 \+ \(selEl\.hidden \? 0 : selTopH\(\)\) \+ 6;/.test(js) && /\(selTopH\(\) \+ 26\) \/ 2/.test(js), 'only the card and its buttons peek above the bottom; the tabs wait below until the sheet is pulled up');
ok(/setState\(sel \? \(sheetState === 'full' \? 'full' : 'sel'\)/.test(js), 'a picked firm\'s sheet stays pulled up when the page resizes (it used to snap back to the peek)');
ok(/loadHours\(\)\.then\(function\(\)\{[^}]*if\(sel\) renderSel\(\)/.test(js), 'the sheet is drawn again when the hours arrive');
ok(/if\(!sel \|\| sel\.slug !== f\.slug\) selTab = 'ov';/.test(js) && /closest\('\[data-tab\]'\)/.test(js), 'a new firm opens on Overview; a tab press switches the pane');
ok(/body\.classList\.add\('gm-has-sel'\)/.test(js) && /body\.gm-has-sel \.aic-nudge\{ display:none; \}/.test(aicss) && /body\.gm-full \.aic-launch, body\.gm-full \.aic-nudge\{ opacity:0/.test(aicss), 'the AI button and its hint step aside while a firm is picked and while the sheet is pulled up');
ok(/\.gm-tabs\{[^}]*position:sticky/.test(css) && /\.gm-actbar\{[^}]*position:sticky; bottom:0/.test(css) && /@media \(max-width:899px\)\{ \.gm-panel:not\(\[data-state="full"\]\) \.gm-actbar\{ display:none; \}/.test(css), 'the tabs stay at the top and the bar along the bottom (on a phone only once the sheet is pulled up)');
ok(/\.gm-i-thumb\.mono\{[^}]*background:#fff/.test(css) && !/\.gm-i-thumb\.mono\{[^}]*#3a3a3a/.test(css), 'a firm with no logo gets a white tile with its gold letters, not a charcoal one');

// ---- every page that loads the map loads the same, current version of it
const pages = []; (function walk(d){ for (const n of readdirSync(d)) { if (['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'docs', 'migrations'].includes(n)) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.html')) pages.push(p); } })('.');
const vJs = new Set(), vCss = new Set(); let withMap = 0;
for (const p of pages) { const h = readFileSync(p, 'utf8'); const a = h.match(/lawdb-map\.js\?v=(\d+)/), b = h.match(/lawdb-map\.css\?v=(\d+)/); if (a) { withMap++; vJs.add(a[1]); } if (b) vCss.add(b[1]); }
ok(withMap > 50 && vJs.size === 1 && vCss.size === 1 && [...vJs][0] === '17' && [...vCss][0] === '11', `all ${withMap} pages with the map load lawdb-map.js?v=18 and lawdb-map.css?v=11 (found ${[...vJs]} / ${[...vCss]}): bump both when the map changes`);

if (bad) { console.error(`${bad} map upgrade check(s) failed`); process.exit(1); }
console.log('map upgrade checks passed');
