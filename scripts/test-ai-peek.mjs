// On a phone the round AI button is tucked away, comes out about once a minute and stays out ten seconds (the owner, 14 December 2026: "there is too much going on ... it comes out maybe
// every minute, only stays out for like 10 seconds"), and the scroll-to-top arrow is gone. The timing block of ai-search.js is run here with a fake clock.
//   node --no-warnings scripts/test-ai-peek.mjs
import { readFileSync } from 'node:fs';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const ai = readFileSync('ai-search.js', 'utf8'), css = readFileSync('ai-search.css', 'utf8'), site = readFileSync('site.css', 'utf8'), sitejs = readFileSync('site.js', 'utf8');
const block = ai.slice(ai.indexOf('/* peek:start */'), ai.indexOf('/* peek:end */'));
ok(block.length > 500, 'the peek block is in ai-search.js');

function world({ phone = true, open = false, hidden = false, active = null } = {}) {
  const timers = []; let now = 0, id = 0, changeFn = null; const L = {}; const classes = new Set(); const state = { open, kbd: false };
  const setT = (fn, ms) => { timers.push({ id: ++id, at: now + ms, fn }); return id; };
  const clearT = (i) => { const k = timers.findIndex((t) => t.id === i); if (k >= 0) timers.splice(k, 1); };
  const launch = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, addEventListener: (t, f) => { L[t] = f; }, matches: () => state.kbd };
  const mq = { matches: phone, addEventListener: (t, f) => { changeFn = f; } };
  const doc = { hidden, activeElement: active };
  const api = new Function('launch', 'isOpen', 'document', 'window', 'setTimeout', 'clearTimeout', block + '; return { peekStart, peekOut, onPhone, get timer() { return peekTimer; } };')(launch, () => state.open, doc, { matchMedia: () => mq }, setT, clearT);
  const advance = (ms) => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.fn(); } now = end; };
  return { classes, advance, L, state, doc, mq, api, change: () => changeFn && changeFn() };
}
const away = (w) => w.classes.has('away'), pop = (w) => w.classes.has('pop');

// ---- the rhythm: tucked at first, out at 8 seconds, away after 10 more, out again a minute after it came out
{
  const w = world();
  ok(away(w), 'on a phone the button starts tucked away');
  w.advance(7900); ok(away(w), 'still tucked away at 7.9 seconds');
  w.advance(200); ok(!away(w) && pop(w), 'it comes out at about 8 seconds');
  w.advance(9800); ok(!away(w), 'and is still out nine seconds later');
  w.advance(400); ok(away(w) && !pop(w), 'it tucks away again after ten seconds');
  w.advance(49000); ok(away(w), 'it stays away for the rest of the minute (at 67 seconds)');
  w.advance(1500); ok(!away(w), 'and comes out again a minute after it first came out (at 68 seconds)');
  w.advance(10200); ok(away(w), 'for ten seconds again');
}
// ---- it never gets in the way
{
  const w = world({ open: true });
  w.advance(8100); ok(away(w), 'while the chat is open it does not come out');
  w.state.open = false; w.advance(4100); ok(!away(w), 'and comes out soon after the chat closes');
}
{
  const w = world(); w.advance(8100);
  w.state.open = true; w.advance(10000); ok(!away(w), 'if the chat opens while it is out, it does not tuck away under the visitor');
  w.state.open = false; w.advance(4100); ok(away(w), 'and tucks away once the chat is closed');
}
{
  const w = world(); w.advance(8100);
  w.L.touchstart(); w.advance(15000); ok(!away(w), 'a finger on the button keeps it out');
  w.L.touchend(); w.advance(4100); ok(away(w), 'it tucks away after the finger lifts');
}
{
  const w = world({ active: { tagName: 'INPUT' } }); w.advance(8100);
  ok(away(w), 'it waits while a field is being typed in');
  w.doc.activeElement = null; w.advance(4100); ok(!away(w), 'and comes out when the typing is done');
}
{
  const w = world({ hidden: true }); w.advance(8100); ok(away(w), 'it does not come out in a tab nobody is looking at');
}
{
  const w = world(); w.state.kbd = true; w.L.focus(); ok(!away(w), 'keyboard focus on the button brings it out');
  w.advance(20000); ok(!away(w), 'and keeps it out while the focus is there');
  w.L.blur(); w.advance(4100); ok(away(w), 'it tucks away after the focus leaves');
}
{
  const w = world(); w.advance(8100);
  w.state.open = false; w.api.peekOut(); ok(!away(w), 'closing the chat brings the button out (it calls peekOut) and the timer then tucks it away');
}
// ---- a computer: always there
{
  const w = world({ phone: false });
  ok(!away(w), 'on a computer the button is never tucked away'); w.advance(120000); ok(!away(w), 'not even after two minutes');
  w.mq.matches = true; w.change(); ok(away(w), 'turning the phone sideways to a narrow window tucks it away');
  w.mq.matches = false; w.change(); ok(!away(w), 'and back to a wide one brings it back for good');
}

// ---- the wiring and the styles
ok(/function close\(\)[\s\S]*?if \(onPhone\(\)\) \{ clearTimeout\(peekTimer\); peekOut\(\); \}/.test(ai), 'closing the chat on a phone shows the button for ten seconds');
ok(/if \(!mount && !onPhone\(\)\) \{ \/\/ on a phone the button coming out is the hint/.test(ai), 'on a phone the little "Ask LawDB AI" hint is not shown (the button coming out is the hint)');
ok(/@media \(max-width:719px\)\{[\s\S]*?\.aic-launch\.away\{ transform:translateX\(calc\(100% \+ 28px\)\); opacity:0; pointer-events:none; \}/.test(css), 'tucked away means off the right edge, faded and not tappable');
ok(!/\.aic-launch\.away[^{]*\{[^}]*visibility:hidden/.test(css), 'it stays in the page for screen readers and the keyboard (nothing is hidden from them)');
ok(/prefers-reduced-motion:reduce\)\{ \.aic-launch\{ transition:none; \}/.test(css), 'with reduced motion it appears and goes without sliding');

// ---- the scroll-to-top arrow is gone
ok(!/to-top|top\.classList|Back to top/.test(site + sitejs + css + ai), 'no scroll-to-top arrow: nothing creates it and nothing styles it');
ok(/ai-search\.js\?v=3/.test(sitejs) && /ai-search\.css\?v=4/.test(sitejs), 'the new script and styles are fetched fresh');

// ---- the Request a consultation button is gold, not black
ok(/body\.pg-msp \.pf-btn\.pf-primary\{[^}]*background:#c9a050; border-color:#c9a050; color:#2a2a2a;/.test(site) && /body\.pg-msp \.pf-btn\.pf-primary:hover\{ background:#e2bd6a; border-color:#e2bd6a; color:#2a2a2a; \}/.test(site), 'the profile card\'s Request a consultation button is gold with charcoal text (no black, no white on gold)');
ok(!/pf-primary\{[^}]*(#2a2a2a|#3a3a3a);[^}]*color:#fff/.test(site), 'and it is no longer the black button');

if (bad) { console.error(`${bad} AI peek check(s) failed`); process.exit(1); }
console.log('AI peek checks passed');
