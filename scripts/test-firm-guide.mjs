// "Before you call about ...", made from what each firm says it does (src/lib/firm-guide.js, its place in src/render/firm-page.js):
//   node --no-warnings scripts/test-firm-guide.mjs
import { readFileSync } from 'node:fs';
import { OFFERINGS, offeringsFor, parseGeneric, guideHtml, GUIDE_CSS } from '../src/lib/firm-guide.js';
import { GUIDES } from '../src/render/firm-chunks.generated.js';
import { checkOwnerText } from '../src/lib/content-rules.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const title = (h) => ((h.match(/<h2>Before you call about ([^<]*)<\/h2>/) || [])[1] || '').replace(/&amp;/g, '&');
const INVITE = (n, c) => `If you need help, ${n} offers legal guidance in ${c} to help you understand your options and decide on next steps. Request a consultation on this page.`;

// ---------------------------------------------------------------- the library
const all = Object.entries(OFFERINGS).flatMap(([area, list]) => list.map((o) => ({ area, ...o })));
ok(all.length >= 60 && Object.keys(OFFERINGS).length === 10, `${all.length} offerings in ${Object.keys(OFFERINGS).length} kinds of work`);
ok(new Set(all.map((o) => `${o.area}:${o.id}`)).size === all.length, 'every offering has its own id');
let refused = 0;
for (const o of all) for (const t of [o.label, o.ask, o.ready]) { try { checkOwnerText('guide', t); } catch { refused++; console.log('  refused:', o.area, o.id, t); } }
ok(refused === 0, 'every question, label and "have ready" line passes the site\'s own text rules (no "best", "specialist", "guarantee", links or phone numbers)');
ok(all.every((o) => /\?$/.test(o.ask) && o.ask.length < 190 && o.ready.length < 190 && o.label.length < 60), 'every question ends with a question mark and is short enough to read');
const parsed = Object.fromEntries(Object.entries(GUIDES).map(([k, v]) => [k, parseGeneric(v)]));
ok(Object.keys(GUIDES).length === 10 && Object.values(parsed).every((g) => g && g.title && g.questions.length >= 4 && g.billed && g.ready), 'all ten general guides can be taken apart: title, questions, how it is billed, what to have ready');

// ---------------------------------------------------------------- what a firm says it does
const nutakor = { slug: 'nutakor-law-ottawa', name: 'Nutakor Law', city: 'Ottawa', website: 'https://www.nutakorlaw.ca/', featured: true, caseTypes: ['immigration'], tags: ['Immigration Law'], details: null,
  about: `Nutakor Law is a Canadian immigration and citizenship law firm based in Ottawa.\n\nWe help individuals, families and businesses with their Canadian immigration and citizenship matters, including permanent residence, Express Entry, corporate immigration, LMIAs, work and study permits, family sponsorship, visitor visas and citizenship by descent. We also assist clients with immigration refusals, appeals and judicial review.\n\nWe assist clients across Canada and abroad.` };
const o1 = offeringsFor(nutakor).map((o) => o.label);
ok(['permanent residence', 'Express Entry', 'employer-sponsored work (LMIA)', 'work and study permits', 'family sponsorship', 'visitor visas', 'citizenship', 'refusals and appeals'].every((l) => o1.includes(l)), `an immigration firm that lists its services gets them by name (${o1.length} found)`);
const barbarian = { name: 'Barbarian Law', caseTypes: ['realestate', 'wills', 'business'], tags: ['Real Estate Closings'], about: 'Barbarian Law is an Aurora firm handling real estate closings, corporate and commercial work including purchase and sale of businesses, custom contracts and estate planning.\n\nIt handles residential and commercial closings, incorporations, shareholder agreements, mergers and acquisitions, and wills with powers of attorney.' };
const o2 = offeringsFor(barbarian).map((o) => o.label);
ok(o2.includes('real estate closings') && o2.includes('buying and selling a business') && !o2.includes('buying a home') && !o2.includes('selling a home'), '"purchase and sale of businesses" is a business sale, not a home purchase');
const tpl = { name: 'Plain Firm', city: 'Red Deer', caseTypes: ['realestate', 'wills'], tags: ['Real Estate', 'Wills & Estates'], about: `Plain Firm is a Red Deer real estate and wills and estates law firm. Its listed practice areas are real estate and wills & estates, and it serves clients in Red Deer, Alberta.\n\nIf you are buying, selling or refinancing a property, Plain Firm offers legal guidance in Red Deer to help you understand your options and decide on next steps. ${'Request a consultation on this page.'}` };
ok(offeringsFor(tpl).length === 0, 'a description LawDB generated (the practice areas Google lists, and the invitation to buy, sell or refinance) says nothing about what this firm offers');
ok(offeringsFor({ ...tpl, details: { areas: ['Residential closings', 'Condominium purchases and sales', 'Mortgage refinancing'] } }).map((o) => o.label).join('|') === 'real estate closings|condominiums|mortgages and refinancing', 'the services a firm lists on its own website do (in the order it lists them)');
ok(offeringsFor({ ...nutakor, caseTypes: ['family'] }).length === 0 && offeringsFor({ name: 'x', caseTypes: [], about: 'express entry' }).length === 0 && offeringsFor({}).length === 0, 'only the firm\'s own kinds of work are looked at, and nothing at all is fine');
const own = 'Our firm helps with wrongful dismissal and severance.\n\nWe also review employment contracts.\n\nThe first meeting is free. Ask us about harassment at work.';
ok(offeringsFor({ caseTypes: ['employment'], about: own }).map((o) => o.id).join() === 'employment:dismissal,employment:contract,employment:rights', 'a firm\'s own last paragraph is read; only LawDB\'s closing invitation is skipped');

// ---------------------------------------------------------------- the guide
const gN = guideHtml(nutakor, GUIDES.immigration);
ok(/^<div class="guide guide-p">/.test(gN) && title(gN) === 'citizenship, permanent residence and Express Entry', 'the title names what the firm itself offers, not the kind of lawyer');
ok((gN.match(/<li>/g) || []).length >= 8 && gN.includes('Which Express Entry stream fits my profile') && gN.includes('What to have ready') && gN.includes('<b>Express Entry:</b>') && gN.includes('How this work is usually billed'), 'the questions are about those services, with what to have ready for each and how the work is billed');
ok(/for you to ask Nutakor Law, which lists them on its own website/.test(gN) && /not advice about your situation/.test(gN), 'it says who the questions are for, and that this is not advice');
ok(!/best|leading|experienced|expert|guarantee/i.test(gN.replace(/<style>[\s\S]*?<\/style>/, '')), 'it claims nothing about the firm');
const withFaqs = { ...nutakor, faqs: [{ q: 'Can you help me if I am outside Canada?', a: 'Yes. Canadian immigration law often involves clients who are outside Canada and we can assist eligible clients regardless of where they live.', url: 'https://www.nutakorlaw.ca/faq' }, { q: 'How long will an application take?', a: 'Processing times vary with the program and the circumstances of the case, and they change over time.', url: 'https://www.nutakorlaw.ca/faq' }] };
const gF = guideHtml(withFaqs, GUIDES.immigration);
ok(gF.includes('<h3>Answers from Nutakor Law</h3>') && (gF.match(/<details>/g) || []).length === 2 && gF.includes('href="https://www.nutakorlaw.ca/faq"') && /has not verified these answers/.test(gF) && /mailto:info@lawdb\.ca/.test(gF), 'the firm\'s own answers come with a link to the page they are on, say LawDB has not checked them, and tell the firm how to change them');
ok(guideHtml({ ...withFaqs, faqsOff: true }, GUIDES.immigration).includes('Answers from') === false, 'a firm that switched its FAQs off shows none');
ok(guideHtml({ ...withFaqs, website: 'https://someone-else.example' }, GUIDES.immigration).includes('Answers from') === false, 'an answer whose page is not on the firm\'s own site is not shown');
const faqOnly = guideHtml({ name: 'Plain Firm', website: 'https://p.ca', caseTypes: ['family'], faqs: [{ q: 'How is child support worked out?', a: 'It depends on the paying parent\'s income and on how much time the children spend with each parent, and the guidelines set the amounts.', url: 'https://p.ca/faq' }] }, GUIDES.family);
ok(/<h2>Questions people ask Plain Firm<\/h2>/.test(faqOnly) && faqOnly.includes('Answers from Plain Firm') && !/Questions worth asking/.test(faqOnly), 'a firm with answers of its own but no recognised services gets just its answers');
const fr = guideHtml({ name: 'Cabinet Test', website: 'https://p.ca', caseTypes: ['family'], faqs: [{ q: 'Comment facturez-vous vos services?', a: 'Notre structure tarifaire varie selon la nature et la complexité du dossier, et nous la précisons toujours avant de commencer.', url: 'https://p.ca/faq' }, { q: 'How is support worked out?', a: 'It depends on income and on the time each parent spends with the children, and the guidelines set the amount of support.', url: 'https://p.ca/faq' }] }, GUIDES.family);
ok(fr.includes('<details lang="fr"><summary>Comment facturez-vous') && fr.includes('<details><summary>How is support worked out'), 'an answer a firm wrote in French is marked as French, so it is read out correctly');
ok(guideHtml({ name: 'Plain Firm', caseTypes: ['family'], about: tpl.about }, GUIDES.family) === '', 'a firm with nothing specific and not Featured gets no guide: the same words on every page are not worth a page');
ok(guideHtml({ name: 'Plain Firm', caseTypes: ['family'], featured: true, about: tpl.about }, GUIDES.family) === GUIDES.family, 'a Featured firm with nothing specific keeps the general guide, as before');
ok(guideHtml({ name: 'Plain', caseTypes: ['family'], details: { areas: ['Divorce', 'Child support'] } }, undefined).includes('Before you call about divorce and child and spousal support'), 'it still works with no general guide to build on');
const evil = guideHtml({ name: '<script>alert(1)</script> Law', website: 'https://p.ca', caseTypes: ['family'], details: { areas: ['Divorce'] }, faqs: [{ q: 'Is <b>this</b> escaped?', a: 'Yes, every character from a website is written as text, never as markup, and that is checked here with a long enough sentence.', url: 'https://p.ca/faq?a="><script>' }] }, GUIDES.family);
ok(!/<script>/i.test(evil.replace(/<style>[\s\S]*?<\/style>/, '')) && !/<b>this/.test(evil), 'a firm name or a website\'s text cannot add markup to the page');
ok(/\.guide-p details/.test(GUIDE_CSS) && !/@import|url\(/.test(GUIDE_CSS), 'the few styles it adds are plain (no fonts or pictures to load)');

// ---------------------------------------------------------------- the four Featured firms, as they are in the database
const featured = JSON.parse(read('scripts/fixtures/featured-firms.json'));
const titles = Object.fromEntries(featured.map((f) => [f.slug, title(guideHtml({ ...f, featured: true }, GUIDES))]));
const goodman = guideHtml({ ...featured.find((f) => f.slug === 'goodmanhalioua'), featured: true }, GUIDES);
ok(/Do you handle accident benefits/.test(goodman) && !/decisions about the children|Dates of marriage/.test(goodman) && /contingency/.test(goodman.slice(goodman.indexOf('How this work is usually billed'), goodman.indexOf('What to have ready'))), 'a firm of two kinds of work (family and injury) that names its injury services gets the injury questions and billing note, not the divorce ones');
ok(titles['nutakor-law-ottawa'].includes('Express Entry') && titles['goodmanhalioua'].includes('car accident claims') && titles['barbarian-law'].includes('real estate closings') && titles['blottman-legal-services'].includes('traffic tickets'), `each Featured firm's guide names its own work: ${JSON.stringify(titles)}`);

// ---------------------------------------------------------------- where it is wired in
const page = read('src/render/firm-page.js');
ok(/import \{ guideHtml \} from '\.\.\/lib\/firm-guide\.js';/.test(page) && /const guide = guideHtml\(f, C\.GUIDES\);/.test(page) && !/const guide = f\.featured/.test(page), 'the firm page builds the guide from the firm, not from the kind of lawyer alone');
ok(/Look on the firm's own website[\s\S]{0,400}questions it answers itself/.test(read('admin/ui.js')), 'the admin screen says the website look-up also reads the questions the firm answers');
const pkg = read('package.json');
ok(/test-firm-guide\.mjs/.test(pkg) && /test-faq-finder\.mjs/.test(pkg) && /apply-firm-faqs\.mjs --check/.test(pkg), 'both tests and the FAQ update check are part of npm run check');
ok(/Before you call/.test(read('docs/ARCHITECTURE.md')) && /faq-finder\.js/.test(read('docs/ARCHITECTURE.md')), 'the docs describe the guide and where the FAQs come from');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
