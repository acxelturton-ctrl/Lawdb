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
ok(labels > 0 && pin > 0 && labels < pin && at("labelLayer('firm-feat-label'") < pin, 'the name layers are added BELOW the pin layers (the map places the top layer first, so pins go first and a name that would land on a pin is left off)');
ok(/id: 'firm-feat-pin'/.test(js) && at("labelLayer('firm-feat-label'") < at("id: 'firm-feat-pin'"), 'Featured names are under the Featured pins too');
ok(!/firm-feat-glow/.test(js), 'no glow around Featured pins (it made the map busy)');
ok(/var size = \['interpolate', \['linear'\], \['zoom'\], 8, 0\.4, 13, 0\.58\]/.test(js) && /'gm-pin-gold', 'icon-size': \['interpolate', \['linear'\], \['zoom'\], 8, 0\.58, 13, 0\.76\]|'icon-size': \['interpolate', \['linear'\], \['zoom'\], 8, 0\.58, 13, 0\.76\]/.test(js), 'the pins are small (about 14 to 20 pixels wide), the Featured pin a little larger');
ok(/labelLayer\('firm-label', 'firms', false, notCluster, \{ two: false, min: 11, max: 15 \}\)/.test(js) && /labelLayer\('firm-label-2', 'firms', false, notCluster, \{ two: true, min: 15 \}\)/.test(js), 'zoomed out a Basic firm shows only its name (one line, so more fit); from street level its name and rating');
ok(/'text-variable-anchor-offset': \['left', \[dx, -1\.3\], 'right', \[-dx, -1\.3\]\]/.test(js) && /text-padding': 3/.test(js) && /'text-allow-overlap': false/.test(js), 'a name goes to the right of its pin, or to the left when there is no room, and never overlaps another name');
ok(/dx = feat \? 1\.75 : 1\.3/.test(js), 'a name starts clear of its own pin (its box is padded, so too small an offset made every name collide with its own pin and vanish)');
ok(/'lawyer-pin', type: 'symbol', source: 'lawyers', minzoom: 15/.test(js), 'a Featured lawyer\'s own pin only shows from street level');
ok(/var LAWYER_PIN = '#ffffff'/.test(js) && /'gm-pin-lawyer': \[LAWYER_PIN, '#c9a050', 0\.9, false, '#c9a050'\]/.test(js), 'the Featured lawyers\' pins are white with a gold edge, not black');
ok(/tapLayers = \['firm-pin', 'firm-label', 'firm-label-2', 'firm-feat-pin'/.test(js) && /\['firm-pin', 'firm-label', 'firm-label-2', 'firm-feat-pin', 'firm-feat-label', 'lawyer-pin'\]\.forEach/.test(js), 'a tap on any name or pin picks the firm');
ok(/'icon-size': 0\.7, 'icon-anchor': 'bottom', 'icon-allow-overlap': true \} \}\);/.test(js), 'the picked firm\'s pin is clearly larger than the rest');

// ---- the firm sheet
ok(/function detailHtml\(f\)/.test(js) && /data-tab/.test(js) && /\[\['ov', 'Overview'\]\]\.concat\(lw \? \[\['lw', 'Lawyers'\]\] : \[\], \[\['rv', 'Reviews'\]\]\)/.test(js), 'the firm sheet has Overview and Reviews tabs, and Lawyers only when the firm has Featured lawyers');
ok(/function hoursHtml\(f\)/.test(js) && /<details class="gm-hrs">/.test(js) && /nowIn\(TZ\[f\.province\]/.test(js) && /not listed, please call to confirm/.test(js), 'hours open to the week with today marked, or say they are not listed');
ok(/f\.blurb/.test(js) && /Areas of law/.test(js) && /Request a consultation/.test(js) && /View full profile/.test(js) && /prof \+ '#contact'/.test(js), 'the Overview has the short about, the areas of law and the way to request a consultation');
ok(/Read the reviews on Google/.test(js) && /f\.mapsUrl/.test(js) && /are from Google/.test(js), 'the Reviews tab shows the Google rating and links the reviews, saying where they are from');
ok(/<div class="gm-actbar">/.test(js) && /Request consultation/.test(js), 'a bar with Call, Directions and Request consultation');
ok(/function selTopH\(\)/.test(js) && /var selVis = 26 \+ \(selEl\.hidden \? 0 : selTopH\(\)\) \+ 6;/.test(js) && /\(selTopH\(\) \+ 26\) \/ 2/.test(js), 'only the card and its buttons peek above the bottom; the tabs wait below until the sheet is pulled up');
ok(/setState\(sel \? \(sheetState === 'full' \? 'full' : 'sel'\)/.test(js), 'a picked firm\'s sheet stays pulled up when the page resizes (it used to snap back to the peek)');
ok(/loadHours\(\)\.then\(function\(\)\{[^}]*if\(sel\) renderSel\(\)/.test(js), 'the sheet is drawn again when the hours arrive');
ok(/if\(!sel \|\| sel\.slug !== f\.slug\) selTab = 'ov';/.test(js) && /closest\('\[data-tab\]'\)/.test(js), 'a new firm opens on Overview; a tab press switches the pane');
ok(/body\.classList\.add\('gm-has-sel'\)/.test(js) && /body\.gm-has-sel \.aic-nudge\{ display:none; \}/.test(aicss) && /body\.gm-full \.aic-launch, body\.gm-full \.aic-nudge\{ opacity:0/.test(aicss), 'the AI button and its hint step aside while a firm is picked and while the sheet is pulled up');
ok(/\.gm-tabs\{[^}]*position:sticky/.test(css) && /\.gm-actbar\{[^}]*position:sticky; bottom:0/.test(css) && /@media \(max-width:899px\)\{ \.gm-panel:not\(\[data-state="full"\]\) \.gm-actbar\{ display:none; \} \}/.test(css), 'the tabs stay at the top and the bar along the bottom (on a phone only once the sheet is pulled up)');
ok(/\.gm-i-thumb\.mono\{[^}]*background:#fff/.test(css) && !/\.gm-i-thumb\.mono\{[^}]*#3a3a3a/.test(css), 'a firm with no logo gets a white tile with its gold letters, not a charcoal one');

// ---- every page that loads the map loads the same, current version of it
const pages = []; (function walk(d){ for (const n of readdirSync(d)) { if (['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'docs', 'migrations'].includes(n)) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.html')) pages.push(p); } })('.');
const vJs = new Set(), vCss = new Set(); let withMap = 0;
for (const p of pages) { const h = readFileSync(p, 'utf8'); const a = h.match(/lawdb-map\.js\?v=(\d+)/), b = h.match(/lawdb-map\.css\?v=(\d+)/); if (a) { withMap++; vJs.add(a[1]); } if (b) vCss.add(b[1]); }
ok(withMap > 50 && vJs.size === 1 && vCss.size === 1 && [...vJs][0] === '8' && [...vCss][0] === '5', `all ${withMap} pages with the map load lawdb-map.js?v=8 and lawdb-map.css?v=5 (found ${[...vJs]} / ${[...vCss]}): bump both when the map changes`);

if (bad) { console.error(`${bad} map upgrade check(s) failed`); process.exit(1); }
console.log('map upgrade checks passed');
