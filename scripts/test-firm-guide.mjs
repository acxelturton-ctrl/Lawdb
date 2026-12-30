// What is left of "Before you call" on a firm's page (src/lib/firm-guide.js, its place in src/render/firm-page.js): only the questions and answers the firm publishes on its OWN website.
// The owner asked (7 December 2026) for "Questions worth asking", "How this work is usually billed", "What to have ready" and the general block per kind of lawyer to go from every page.
//   node --no-warnings scripts/test-firm-guide.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as guide from '../src/lib/firm-guide.js';
import { guideHtml, GUIDE_CSS } from '../src/lib/firm-guide.js';
import * as chunks from '../src/render/firm-chunks.generated.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const strip = (h) => h.replace(/<style>[\s\S]*?<\/style>/, '');

const faq = (q, a, url = 'https://www.nutakorlaw.ca/faq') => ({ q, a, url });
const nutakor = { slug: 'nutakor-law-ottawa', name: 'Nutakor Law', city: 'Ottawa', website: 'https://www.nutakorlaw.ca/', featured: true, caseTypes: ['immigration'], details: { areas: ['Express Entry', 'Citizenship'] },
  faqs: [faq('Can you help me if I am outside Canada?', 'Yes. Canadian immigration law often involves clients who are outside Canada and we can assist eligible clients regardless of where they live.'), faq('How long will an application take?', 'Processing times vary with the program and the circumstances of the case, and they change over time.')] };

// ---------------------------------------------------------------- what the page shows
const g = guideHtml(nutakor);
ok(/^<div class="guide guide-p">/.test(g) && /<h2>Questions people ask Nutakor Law<\/h2>/.test(g) && g.includes('<h3>Answers from Nutakor Law</h3>') && (g.match(/<details>/g) || []).length === 2, 'a firm with answers of its own shows them, under a heading with its name');
ok(g.includes('href="https://www.nutakorlaw.ca/faq"') && /has not verified these answers/.test(g) && /mailto:info@lawdb\.ca/.test(g), 'the answers come with a link to the page they are on, say LawDB has not checked them, and tell the firm how to change them');
ok(!/Before you call|Questions worth asking|How this work is usually billed|What to have ready|General guidance for this kind of matter/.test(g), 'nothing that is the same on every firm is added: no questions worth asking, no billing note, no "what to have ready"');
ok(guideHtml({ ...nutakor, faqs: undefined }) === '' && guideHtml({ ...nutakor, faqs: [] }) === '' && guideHtml({ name: 'Plain Firm', featured: true, caseTypes: ['family'], details: { areas: ['Divorce', 'Child support'] } }) === '', 'a firm with no answers of its own has no such block at all, whatever it offers and even when it is Featured');
ok(guideHtml({ ...nutakor, faqsOff: true }) === '', 'a firm that switched its answers off shows none');
ok(guideHtml({ ...nutakor, website: 'https://someone-else.example' }) === '', 'an answer whose page is not on the firm\'s own site is not shown');
const fr = guideHtml({ name: 'Cabinet Test', website: 'https://p.ca', caseTypes: ['family'], faqs: [faq('Comment facturez-vous vos services?', 'Notre structure tarifaire varie selon la nature et la complexité du dossier, et nous la précisons toujours avant de commencer.', 'https://p.ca/faq'), faq('How is support worked out?', 'It depends on income and on the time each parent spends with the children, and the guidelines set the amount of support.', 'https://p.ca/faq')] });
ok(fr.includes('<details lang="fr"><summary>Comment facturez-vous') && fr.includes('<details><summary>How is support worked out'), 'an answer a firm wrote in French is marked as French, so it is read out correctly');
const evil = guideHtml({ name: '<script>alert(1)</script> Law', website: 'https://p.ca', caseTypes: ['family'], faqs: [faq('Is <b>this</b> escaped?', 'Yes, every character from a website is written as text, never as markup, and that is checked here with a long enough sentence.', 'https://p.ca/faq?a="><script>')] });
ok(!/<script>/i.test(strip(evil)) && !/<b>this/.test(evil), 'a firm name or a website\'s text cannot add markup to the page');
ok(/\.guide-p details/.test(GUIDE_CSS) && !/@import|url\(/.test(GUIDE_CSS) && !/g-ready/.test(GUIDE_CSS), 'the few styles it adds are plain (no fonts or pictures to load), and none is left for the removed lists');

// ---------------------------------------------------------------- what is gone
ok(Object.keys(guide).sort().join() === 'GUIDE_CSS,guideHtml', 'the library of offerings and the general guides are gone from the code: only guideHtml and its styles remain');
ok(!('GUIDES' in chunks), 'the stored general block per kind of lawyer is gone from the generated template chunks');
const pages = readdirSync('firms').filter((f) => f.endsWith('.html'));
const withGuide = pages.filter((f) => /<div class="guide">|Before you call about|Questions worth asking|How this work is usually billed|What to have ready/.test(read(`firms/${f}`)));
ok(pages.length >= 300 && withGuide.length === 0, `none of the ${pages.length} firm pages carries the general guide (${withGuide.length} do)`);

// ---------------------------------------------------------------- a "Further reading" link under an answer
{
  const withMore = (more) => guideHtml({ ...nutakor, faqs: [{ ...nutakor.faqs[0], more }, nutakor.faqs[1]] });
  const h = withMore({ url: 'https://www.nutakorlaw.ca/work-permits/', label: 'Work permits at Nutakor Law & Co' });
  ok(h.includes('<p class="g-more">Further reading: <a href="https://www.nutakorlaw.ca/work-permits/" rel="noopener nofollow" target="_blank">Work permits at Nutakor Law &amp; Co</a></p></details>') && (h.match(/class="g-more"/g) || []).length === 1, 'an answer can carry one further-reading link to the firm\'s own website');
  ok([null, 'x', {}, { url: 'https://elsewhere.example/', label: 'Work permits' }, { url: 'http://www.nutakorlaw.ca/a', label: 'Work permits' }, { url: 'https://www.nutakorlaw.ca/a', label: '<b>Work</b>' }, { url: 'https://www.nutakorlaw.ca/a', label: '' }].every((m) => !withMore(m).includes('class="g-more"') && withMore(m).includes('Can you help me')), 'a link to another website, or with an odd label, is dropped and the answer stays');
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE firms (slug TEXT, data TEXT, updated_at TEXT)');
  const a = 'Personal injury refers to physical or psychological harm suffered by an individual due to the negligence or intentional actions of another party.';
  const rec = (q) => JSON.stringify({ name: 'Moustarah & Company', website: 'https://www.moustarah.com', faqs: [{ q, a, url: 'https://www.moustarah.com/' }] });
  const run = (slug, q) => { db.exec('DELETE FROM firms'); db.prepare('INSERT INTO firms VALUES (?, ?, ?)').run(slug, rec(q), 'before'); db.exec(read('migrations/0077_moustarah_further_reading.sql')); db.exec(read('migrations/0077_moustarah_further_reading.sql')); return db.prepare('SELECT * FROM firms').get(); };
  const m = run('moustarah-and-company-edmonton', 'What is Personal Injury in Canada?');
  ok(guideHtml(JSON.parse(m.data)).includes('Further reading: <a href="https://www.moustarah.com/personal-injury-law/" rel="noopener nofollow" target="_blank">Personal injury law at Moustarah &amp; Company</a>'), 'Moustarah & Company\'s first answer links to its personal injury page');
  ok(run('moustarah-and-company-edmonton', 'What is a retainer in Canada?').updated_at === 'before' && run('someone-else', 'What is Personal Injury in Canada?').updated_at === 'before', 'an answer that changed since, or another firm, is left alone');
}

// ---------------------------------------------------------------- where it is wired in
const page = read('src/render/firm-page.js');
ok(/import \{ guideHtml \} from '\.\.\/lib\/firm-guide\.js';/.test(page) && /const guide = guideHtml\(f\);/.test(page) && !/C\.GUIDES/.test(page), 'the firm page builds the block from the firm\'s own answers only');
ok(/Look on the firm's own website[\s\S]{0,400}questions it answers itself/.test(read('admin/ui.js')), 'the admin screen says the website look-up also reads the questions the firm answers');
const pkg = read('package.json');
ok(/test-firm-guide\.mjs/.test(pkg) && /test-faq-finder\.mjs/.test(pkg) && /apply-firm-faqs\.mjs --check/.test(pkg), 'both tests and the FAQ update check are part of npm run check');
const docs = read('docs/ARCHITECTURE.md');
ok(/Firm pages keep only the firm's own FAQs \(7 December 2026\)/.test(docs) && /faq-finder\.js/.test(docs), 'the docs say what was removed and where the FAQs come from');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
