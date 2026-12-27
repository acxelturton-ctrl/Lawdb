// The Book a call page (/book-a-call, 24 December 2026; the owner sent a recording of MSPdatabase's sign-up page: "I want this for people that want to get on board
// with me and book a meeting ... progress bar and everything, our own branding"):  node scripts/test-book-a-call.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let bad = 0; const ok = (v, what) => { console.log((v ? 'ok   ' : 'FAIL ') + what); if (!v) bad++; };
const page = readFileSync('book-a-call.html', 'utf8'), main = page.slice(page.indexOf('<main class="bk">'), page.indexOf('</main>'));

const steps = [...main.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);
ok(steps.join() === 'start,benefits,setup,schedule,booked', 'the progress bar has its five steps, in order');
ok(steps.every((s) => main.includes(`id="${s}"`)), 'every step has its card');
ok(/id="bkCal"/.test(main) && page.includes('<script src="book-call.js" defer></script>') && !/<script[^>]*calendly/.test(page), 'the calendar is our own, and nothing of Calendly\'s is loaded with the page');
ok(/id="calendlyWidget" hidden data-url="https:\/\/calendly\.com\/lawdb-info\/30min\?hide_event_type_details=1/.test(main) && /<p class="bk-small" id="bkAlt" hidden>.*href="https:\/\/calendly\.com\/lawdb-info\/30min" target="_blank" rel="noopener"/.test(main) && /<noscript>.*calendly\.com\/lawdb-info\/30min/.test(main), 'the owner\'s Calendly waits hidden, for when ours cannot be used');
for (const id of [...readFileSync('book-call.js', 'utf8').matchAll(/\$\('(\w+)'\)/g)].map((m) => m[1])) if (!main.includes(`id="${id}"`)) ok(false, `book-call.js needs #${id} on the page`);
ok(/<section class="bk-card" id="booked"[^>]* hidden>/.test(main), 'the "You\'re booked" card is hidden until a time is booked');
ok(main.includes('href="/request-a-lawyer"'), 'someone looking for a lawyer is sent to the right page');
ok(!/lwa--dark|--dark\)/.test(main) && !/gradient\(/.test(page.slice(page.indexOf('.bk{'), page.indexOf('.site-footer{'))) && /body\.pg-book\{ background:#ffffff; \}/.test(page), 'the page is plain white and gold: no dark panel, no gradients');
ok(!/guarantee/i.test(main) && /Can you promise we’ll be first on Google\?<\/summary><p>No,/.test(main), 'no promise of clients or of a place on Google');
ok(/<h1>Get Your Law Firm Found on Google<\/h1>/.test(main) && /Is this about SEO\?<\/summary><p>Yes\./.test(main) && main.includes('We’ll tell you the price on the call'), 'the page is about being found on Google, and is straight about SEO being a paid service');
for (const p of ['for-firms.html', 'list-your-firm.html']) ok(!/no pitch/i.test(readFileSync(p, 'utf8')), `${p} does not say the call has no pitch`);
for (const p of ['for-firms.html', 'list-your-firm.html']) ok(/<a[^>]*href="\/book-a-call">Book a free call<\/a>/.test(readFileSync(p, 'utf8')), `${p} links to it as "Book a free call"`);

// the page's own script, run against a small stand-in page
const src = page.slice(page.indexOf('// The progress bar:'), page.indexOf('</script>', page.indexOf('// The progress bar:')));
const tops = { start: 500, benefits: 900, setup: 1300, schedule: 1700 };
const cls = () => { const s = new Set(); return { toggle: (c, v) => (v ? s.add(c) : s.delete(c)), has: (c) => s.has(c) }; };
const link = () => ({ setAttribute() { this.cur = true; }, removeAttribute() { this.cur = false; } });
const dots = steps.map((s, i) => ({ classList: cls(), a: i < 4 ? link() : null, querySelector() { return this.a; } }));
const on = {}, fill = { style: { setProperty: (k, v) => { fill.p = v; } } }, done = { hidden: true, scrollIntoView() { this.seen = true; }, focus() {} }, cal = { style: {} };
let y = 0;
const el = (id) => (id === 'bkFill' ? fill : id === 'booked' ? done : id === 'calendlyWidget' ? cal : { getBoundingClientRect: () => ({ top: tops[id] - y }) });
const win = { innerHeight: 800 };
vm.runInNewContext(src, { document: { getElementById: el, querySelectorAll: () => dots }, window: win, addEventListener: (t, f) => { on[t] = f; }, requestAnimationFrame: (f) => f(), matchMedia: () => ({ matches: true }), Math, parseInt });
const lit = () => dots.filter((d) => d.classList.has('on')).length;
const first = [lit(), fill.p]; y = 700; on.scroll(); const second = [lit(), fill.p]; y = 2000; on.scroll(); const last = [lit(), fill.p];
ok(first[0] === 1 && second[0] === 2 && last[0] === 4 && first[1] < second[1] && second[1] < last[1] && last[1] < 1, 'the bar fills as the reader scrolls, and stops before Booked');
on.message({ origin: 'https://evil.example', data: { event: 'calendly.event_scheduled' } }); on.message({ origin: 'https://calendly.com', data: 'x' });
ok(lit() === 4 && done.hidden, 'a message from any other site does nothing');
on.message({ origin: 'https://calendly.com', data: { event: 'calendly.page_height', payload: { height: '980px' } } });
ok(cal.style.height === '980px', 'the calendar grows to fit, so it does not scroll inside the page');
on.message({ origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled', payload: {} } });
ok(lit() === 5 && fill.p === 1 && !done.hidden && done.seen && typeof on['lawdb:booked'] === 'function' && /new CustomEvent\('lawdb:booked'\)/.test(readFileSync('book-call.js', 'utf8')), 'once our calendar or Calendly says a time is booked, the last step lights up and the "You\'re booked" card shows');
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); } console.log('\nbook a call checks passed');
