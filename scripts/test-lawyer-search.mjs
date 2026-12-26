// A lawyer's name finds the lawyer in the search box (suggest.js, on the home page and the Find page): the firm list carries `lp` (name, address of the page, role) for every
// lawyer that has a page of their own (src/routes/dynamic.js, slimRow), and the box matches typed words against the names.
//   node --no-warnings scripts/test-lawyer-search.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { slimRow } from '../src/routes/dynamic.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// ---- the firm list: who travels as `lp`
const verified = { at: '2026-12-10', society: 'ON' };
const pnz = (extra = {}) => JSON.stringify({ slug: 'pnz-law', handle: 'pnzlaw', name: 'PNZ Law', featured: true, lawyersSolo: true, lawyers: [{ name: 'Peace Penzi', slug: 'peace-penzi', title: 'Founder', callYear: 2019, featured: true, verified }], ...extra });
const dir = { byFirm: new Map([['pnz-law', { 'peace-penzi': 'peacepenzi' }], ['basic-firm', { 'tatiana-gulyaeva': 'tatianagulyaeva' }]]) };
const lp = (json, d = dir) => JSON.parse(slimRow(json, d)).lp;
ok(JSON.stringify(lp(pnz())) === JSON.stringify([{ n: 'Peace Penzi', a: 'peacepenzi', t: 'Founder' }]), 'a Featured firm\'s verified lawyer: name, the address of their page and their role');
ok(!('lawyers' in JSON.parse(slimRow(pnz(), dir))), 'the lawyers themselves still stay out of the firm list');
ok(lp(pnz(), null) === undefined, 'with no directory of lawyer pages, nothing is listed (no link that could be wrong)');
ok(lp(pnz({ lawyers: [{ name: 'Peace Penzi', slug: 'peace-penzi', title: 'Founder', callYear: 2019, featured: true, verified }, { name: 'Bo Chan', slug: 'bo-chan', title: 'Associate', callYear: 2020, featured: true, verified }] })).length === 1, 'a lawyer with no address in the directory is left out');
const basic = JSON.stringify({ slug: 'basic-firm', handle: 'basicfirm', name: 'Basic Firm', featured: false, lawyersSolo: true, lawyers: [{ name: 'Tatiana Gulyaeva', slug: 'tatiana-gulyaeva', title: 'Lawyer', callYear: 2012, verified }] });
ok(JSON.stringify(lp(basic)) === JSON.stringify([{ n: 'Tatiana Gulyaeva', a: 'tatianagulyaeva', t: 'Lawyer' }]), 'a lawyer LawDB has verified at a firm on the free plan is found too');
ok(lp(JSON.stringify({ slug: 'basic-firm', featured: false, lawyersSolo: true, lawyers: [{ name: 'Tatiana Gulyaeva', slug: 'tatiana-gulyaeva', title: 'Lawyer', callYear: 2012 }] })) === undefined, 'a lawyer who is not verified at a free firm has no page, so is not found');
ok(lp(pnz({ lawyersOff: true })) === undefined, 'a firm that turned its lawyers off lists none');
ok(lp(JSON.stringify({ slug: 'x', name: 'X', featured: false })) === undefined, 'a firm with no lawyers carries no lp');

// ---- the box, run the way a browser runs it with a pretend page
const el = () => {
  const attrs = {}, handlers = {};
  const o = { attrs, handlers, value: '', innerHTML: '', id: 'box', classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); }, toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); } },
    setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; }, removeAttribute(k) { delete attrs[k]; },
    addEventListener(t, f) { (handlers[t] = handlers[t] || []).push(f); }, closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, contains() { return false; }, focus() {} };
  return o;
};
const win = { addEventListener() {}, location: { href: '' }, LawdbPlaces: null };
const sandbox = { window: win, document: { addEventListener() {}, createElement: () => el(), head: { appendChild() {} } }, sessionStorage: { getItem: () => null, setItem() {} }, navigator: {}, Event: function () {}, Promise, setTimeout, JSON, Math, Date, String, Object, Array, RegExp, Number, console };
vm.runInNewContext(read('suggest.js'), sandbox, { filename: 'suggest.js' });

const firm = (o) => ({ slug: o.name.toLowerCase().replace(/\W+/g, '-'), province: 'ON', rating: 4.5, count: 50, tags: ['Law firm'], caseTypes: ['family'], ...o });
const FIRMS = [
  firm({ name: 'PNZ Law', handle: 'pnzlaw', city: 'Toronto', featured: true, lp: [{ n: 'Peace Penzi', a: 'peacepenzi', t: 'Founder' }] }),
  firm({ name: 'Amer Ali Law', handle: 'ameralilaw', city: 'Ottawa', featured: true, lp: [{ n: 'Amer Ali', a: 'amerali', t: 'Lawyer' }] }),
  firm({ name: 'Nutakor Law', handle: 'nutakorlaw', city: 'Ottawa', featured: true, lp: [{ n: 'April Nutakor', a: 'aprilnutakor' }] }),
  firm({ name: 'Island Legal', handle: 'islandlegal', city: 'Victoria', province: 'BC', lp: [{ n: 'Victoria Smith', a: 'victoriasmith', t: 'Associate' }] }),
  firm({ name: 'Plain Firm', handle: 'plainfirm', city: 'Hamilton' }),
  firm({ name: 'Odd <b>Law</b>', handle: 'oddlaw', city: 'Barrie', lp: [{ n: 'Zed <i>Quill</i>', a: 'zed"quill' }] }),
];
// the box draws into the element it was given: hold on to the input and the box
const input = el(), out = el();
const api = win.LawdbSuggest(input, out, { firms: FIRMS, root: '/' });
async function show(text) { input.value = text; api.render(); await new Promise((r) => setTimeout(r, 5)); return out.innerHTML.replace(/<\/?mark>/g, ''); } // <mark>: the letters that were typed
const rowsOf = (h) => [...h.matchAll(/<(?:a|div) class="ls-i[^"]*"[^>]*>/g)].map((m) => m[0]);

const h1 = await show('peace penzi');
ok(/<div class="ls-h">Lawyers<\/div>/.test(h1) && /href="\/peacepenzi"/.test(h1) && /Peace Penzi/.test(h1) && /Founder &middot; PNZ Law, Toronto/.test(h1), 'typing "peace penzi" suggests Peace Penzi, with her role and firm');
ok(/class="ls-i ls-firm ls-lawyer"/.test(rowsOf(h1)[0]) && rowsOf(h1)[0].includes('/peacepenzi'), 'the lawyer is the first row, so Enter opens her page');
ok(/data-k="firm"/.test(rowsOf(h1)[0]), 'the row is a link (data-k firm), so a tap opens the page');
for (const q of ['Peace Penzi', 'PENZI', 'penzi peace', 'peace pen', 'peace  penzi', 'penzy', 'peace penzi lawyer']) {
  ok(/href="\/peacepenzi"/.test(await show(q)), `"${q}" finds Peace Penzi`);
}
ok(/href="\/amerali"/.test(await show('amer ali')) && /href="\/amerali"/.test(await show('ali amer')) && /href="\/aprilnutakor"/.test(await show('april nutakor')), 'the other lawyers are found by name too');
ok(/href="\/amerali"/.test(await show('pnz')) === false, 'a firm name alone does not bring up a lawyer of another firm');
const h2 = await show('pen');
ok(/href="\/peacepenzi"/.test(h2), 'three letters of a name already show the lawyer');
const h3 = await show('victoria smith');
ok(rowsOf(h3)[0] && rowsOf(h3)[0].includes('/victoriasmith'), 'a lawyer named after a city ("Victoria Smith") still comes first');
const h4 = await show('family lawyer in ottawa');
ok(!/ls-lawyer/.test(h4) && !/>Lawyers<\/div>/.test(h4), 'a normal search ("family lawyer in ottawa") shows no lawyer rows');
const h5 = await show('zzzzz');
ok(!/ls-lawyer/.test(h5) && /ls-empty/.test(h5), 'a name nobody has shows the usual message (no lawyer rows)');
const h6 = await show('xy');
ok(!/ls-lawyer/.test(h6), 'two letters do not search lawyers');
const h7 = await show('zed quill');
ok(h7.includes('Zed &lt;i&gt;Quill&lt;/i&gt;') && h7.includes('Odd &lt;b&gt;Law&lt;/b&gt;') && h7.includes('href="/zed&quot;quill"') && !/<i>Quill/.test(h7), 'names and addresses are escaped');
ok(rowsOf(await show('penzi')).length === 1, 'one match, one row');
ok(!/>Lawyers<\/div>/.test(await show('')), 'an empty box shows no Lawyers group');

// ---- the pages and the notes
ok(/suggest\.js\?v=10/.test(read('index.html')) && /suggest\.js\?v=10/.test(read('find-lawyers.html')), 'the home page and the Find page load the new search script');
ok(/\.ls-pic\{/.test(read('lawdb-search.css')) && /lawdb-search\.css\?v=3/.test(read('index.html')) && /lawdb-search\.css\?v=3/.test(read('find-lawyers.html')), 'the lawyer row has its style, and the pages load the new stylesheet');
ok(/lawyers by name|a lawyer's name finds the lawyer/i.test(read('docs/ARCHITECTURE.md')), 'the architecture notes describe lawyer search');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nlawyer search checks passed');
