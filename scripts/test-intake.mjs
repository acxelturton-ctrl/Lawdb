// The Concierge, layer 1 (src/lib/intake.js, its routes, your-request.html/js, the brief in the firm's and the admin's pages):  node --no-warnings scripts/test-intake.mjs
// Runs the real code on a real in-memory database built from the migrations, with a pretend AI (scripts/lib/intake-harness.mjs).
import { readFileSync } from 'node:fs';
import * as I from '../src/lib/intake.js';
import * as mk from '../src/lib/marketplace.js';
import * as routes from '../src/routes/marketplace.js';
import { marketplaceReceivedEmail } from '../src/lib/email.js';
import { sha256Hex } from '../src/lib/crypto.js';
import { makeDb, fakeAI } from './lib/intake-harness.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const quiet = console.error; console.error = () => {};

// ---- the questions
const ids = I.QUESTION_IDS;
ok(Object.keys(I.ORDER).sort().join() === mk.AREAS.slice().sort().join(), 'every kind of lawyer has a list of questions');
ok(Object.values(I.ORDER).every((o) => o.length <= I.MAX_QUESTIONS && o.at(-1) === 'reach' && o.every((id) => ids.includes(id)) && new Set(o).size === o.length), 'no list is longer than 8, each is made of real questions, none twice, and "how to reach you" is always last');
ok(ids.every((id) => I.questionText(id, 'en').length > 10 && I.questionText(id, 'fr').length > 10 && I.questionText(id, 'fr') !== I.questionText(id, 'en')), 'every question is written in English and in French');
const raw = read('src/lib/intake.js');
ok(ids.length === 37 && !/\bhint: \{ en: '[^']*', fr: '' \}/.test(raw), 'all 37 questions are there');
ok(['danger', 'self_harm', 'removal', 'custody', 'abuse'].every((k) => I.safetyText(k, 'en').length > 40 && I.safetyText(k, 'fr').length > 40) && /911/.test(I.safetyText('danger', 'en')) && /988/.test(I.safetyText('self_harm', 'fr')), 'the safety words the person is shown are fixed texts in both languages (911, 211 and 988: no other number)');
ok(!/\b\d{3}[- .]\d{3}[- .]\d{4}\b/.test(raw.slice(raw.indexOf('const SAFETY_TEXT'), raw.indexOf('SAFETY_TEXT.abuse'))), 'and they contain no other phone number');

// ---- reading the words
ok(I.detectLang('Je me suis séparé de ma conjointe et nous avons deux enfants. Je voudrais de l’aide pour la garde.') === 'fr' && I.detectLang('I was rear-ended last March and my neck still hurts.') === 'en' && I.detectLang('') === 'en', 'French or English is read from the first message');
ok(I.detectSafety('My husband hit me last week and I am afraid') === 'danger' && I.detectSafety('I want to kill myself') === 'self_harm' && I.detectSafety('a removal order was issued') === 'removal' && I.detectSafety('I am in custody tonight') === 'custody' && I.detectSafety('I need a will') === 'none', 'danger, self-harm, removal and custody are noticed by a fixed list, with or without the model');
ok(I.worse('danger', 'custody') === 'danger' && I.worse('none', 'self_harm') === 'self_harm' && I.worse('self_harm', 'none') === 'self_harm', 'the more serious of two safety findings wins');
const facts = I.cleanFacts({ covered: ['when', 'nope', 'when', 'reach'], safety: 'danger', incident_date: '2026-13-45', key_dates: [{ what: 'Court date', date: 'June 3', iso: 'soon' }, { what: '', date: 'x' }] }, ['when', 'others'], 'none');
ok(facts.covered.join() === 'when' && facts.safety === 'danger' && facts.incidentDate === null && facts.keyDates.length === 1 && facts.keyDates[0].iso === null, 'what the model says is cut down: only real questions, a real date or nothing');

// ---- one inquiry, start to finish
const { raw: sql, d1 } = makeDb();
sql.exec("INSERT INTO marketplace_config (key, value) VALUES ('open', 'true')");
const log = [];
const env = { DB: d1, AI: fakeAI('good', log), SITE_ORIGIN: 'https://lawdb.ca' };
const person = { name: 'Pat Lee', email: 'pat@example.com', phone: '613 555 0142', practiceArea: 'injury', province: 'ON', city: 'Ottawa', urgency: 'week', description: 'I was rear-ended last March on Bank Street and my neck still hurts. The insurer keeps calling me and the court date is June 3.' };
const lead = await mk.createInquiry(env, person, { source: 'general', ipHash: 'h1' });
ok(lead.status === 'approved' && /^[0-9a-f]{48}$/.test(lead.intakeToken), 'a saved inquiry comes with the secret for the person\'s link');
const stored = sql.prepare('SELECT * FROM marketplace_intake WHERE lead_id = ?').get(lead.id);
ok(stored.token_hash === await sha256Hex('intake:' + lead.intakeToken) && !JSON.stringify(stored).includes(lead.intakeToken) && stored.lang === 'en' && stored.status === 'open', 'only the hash of the secret is stored');
const rejected = await mk.createInquiry(env, { ...person, description: 'short' }, { source: 'general', ipHash: 'h2' });
ok(rejected.status === 'rejected' && rejected.intakeToken === null && !sql.prepare('SELECT 1 FROM marketplace_intake WHERE lead_id = ?').get(rejected.id), 'a rejected inquiry has no questions');
const held = await mk.createInquiry(env, { ...person, email: 'held@example.com', description: 'My husband hit me last week and I am afraid for my safety. I want to separate.', practiceArea: 'family' }, { source: 'general', ipHash: 'h3' });
ok(held.status === 'held' && held.intakeToken, 'a held (sensitive) inquiry still gets its questions, so the admin can see the brief');

const state0 = await I.loadIntake(env, lead.intakeToken);
ok(state0 && state0.area === 'injury' && state0.firstName === 'Pat' && state0.answers.length === 0 && await I.loadIntake(env, 'a'.repeat(48)) === null && await I.loadIntake(env, 'nonsense') === null && await I.loadIntake(env, '') === null, 'the link opens the right inquiry; a wrong or empty secret opens nothing');
await I.openIntake(env, state0);
const v0 = I.personView(state0);
ok(v0.next.id === 'inj_what' && !state0.facts.covered.includes('reach') && state0.facts.covered.includes('when') && state0.facts.covered.includes('inj_insurer'), 'the first message is read once: "when" and "insurer" are already answered, so they are skipped; "how to reach you" never is');
ok(v0.of === 6 && v0.step === 1 && v0.lang === 'en' && v0.areaLabel === 'Personal Injury' && v0.closed === false && v0.done === false && v0.safety === null, 'the person is told how many questions there are (6, not 8)');
ok(v0.next.text === I.questionText('inj_what', 'en') && JSON.stringify(v0).indexOf('Prepared matter') === -1, 'the question is the fixed text; nothing the model wrote is in what the person sees');
ok(state0.facts.keyDates[0] && state0.facts.keyDates[0].what === 'Court date', 'a date the person gave is noticed');

// answering
let threw = null; try { await I.answerIntake(env, state0, { q: 'docs', a: 'x' }); } catch (e) { threw = e.status; }
ok(threw === 409 && state0.answers.length === 0, 'an answer to a question that was not the one asked is refused (an old page cannot jump ahead or answer twice)');
const order = [];
let st = state0;
for (let guard = 0; guard < 12 && !st.brief; guard++) {
  const q = I.nextQuestion(st);
  if (!q) break;
  order.push(q);
  st = await I.answerIntake(env, st, { q, a: q === 'reach' ? 'Evenings. No voicemail please.' : q === 'others' ? 'Aviva Insurance and the other driver' : q === 'docs' ? '' : `Answer to ${q}` });
}
ok(order.join() === 'inj_what,inj_fault,others,deadline,docs,reach', `the questions come in the fixed order, with the covered ones left out (${order.join(', ')})`);
ok(st.status === 'done' && st.brief && st.brief.source === 'ai' && st.brief.headline && st.brief.situation && Array.isArray(st.brief.flags), 'the last answer finishes it and writes the brief');
const dbRow = sql.prepare('SELECT * FROM marketplace_intake WHERE lead_id = ?').get(lead.id);
ok(dbRow.status === 'done' && JSON.parse(dbRow.answers).length === 6 && JSON.parse(dbRow.answers)[4].a === '' && dbRow.completed_at, 'the answers are kept in the person\'s own words, a skipped one as empty');
const vDone = I.personView(st);
ok(vDone.done === true && vDone.next === null && vDone.answered.length === 6 && !JSON.stringify(vDone).includes(st.brief.headline), 'the person sees that they are done, and never the brief');
threw = null; try { await I.answerIntake(env, st, { q: 'reach', a: 'again' }); } catch (e) { threw = e.status; }
ok(threw === 409, 'a finished set of questions takes no more answers');
const flagsIds = st.brief.flags.map((f) => f.id);
ok(flagsIds.includes('date_soon') && flagsIds.includes('old') === false, 'the flags are worked out by rules: the court date within 30 days is flagged (and the event was not over a year ago)');
const longAnswer = await I.answerIntake(env, (await (async () => { const l2 = await mk.createInquiry(env, { ...person, email: 'long@example.com', description: 'I fell on an icy sidewalk outside a store in Barrie in January and broke my wrist.', practiceArea: 'injury' }, { source: 'general', ipHash: 'h4' }); const s2 = await I.loadIntake(env, l2.intakeToken); await I.openIntake(env, s2); return s2; })()), { q: 'when', a: 'x'.repeat(5000) + '\u0000\u0007' });
ok(longAnswer.answers[0].a.length === I.MAX_ANSWER && !/[\u0000\u0007]/.test(longAnswer.answers[0].a), 'an answer is cut to 700 characters and stripped of control characters');

// safety
const heldState = await I.loadIntake(env, held.intakeToken);
await I.openIntake(env, heldState);
const hv = I.personView(heldState);
ok(heldState.safety === 'danger' && hv.safety && hv.safety.kind === 'danger' && hv.safety.text === I.safetyText('danger', 'en') && /911/.test(hv.safety.text), 'a person who mentions danger is shown the fixed words with 911 straight away, and the questions go on only if they wish');
const f1 = I.computeFlags({ safety: 'danger', urgency: 'today', area: 'family', facts: { keyDates: [] }, answers: [{ q: 'a', a: 'abc' }] });
ok(f1[0].id === 'safety' && f1[0].level === 'high' && /safe to call/.test(f1[0].text) && f1.some((f) => f.id === 'urgent') && f1.some((f) => f.id === 'thin'), 'the safety flag is first and high, with what to do before calling; asking for help today and few details are flagged');
const f2 = I.computeFlags({ safety: 'none', urgency: 'week', area: 'injury', facts: { keyDates: [], incidentDate: '2024-01-01' }, answers: [{ q: 'a', a: 'abcd' }, { q: 'b', a: 'abcd' }, { q: 'c', a: 'abcd' }], now: new Date('2026-12-03') });
ok(f2.length === 1 && f2[0].id === 'old' && /about 3\d months ago/.test(f2[0].text) && !/limitation period (is|has|expired)/i.test(f2[0].text), 'an old event is flagged as a prompt to check, never as a statement of the law');

// the lawyer's view
const view = (await I.intakeFor(env, [lead.id, held.id, rejected.id]));
ok(view[lead.id].done && view[lead.id].brief && view[lead.id].brief.flags === undefined && view[lead.id].flags.length >= 1 && view[lead.id].transcript.length === 6 && view[lead.id].transcript[0].question === I.questionText('inj_what', 'en') && !view[rejected.id], 'a firm gets the brief, the flags and the transcript (the questions in English, the answers as written)');
const pre = I.previewOf(view[lead.id]);
ok(pre.prepared === true && pre.answers === 5 && pre.flags.length === 1 && /within 30 days/.test(pre.flags[0]) && !JSON.stringify(pre).includes('Pat') && !JSON.stringify(pre).includes('Aviva') && I.previewOf(undefined).prepared === false && I.previewOf(view[held.id]).prepared === false, 'before unlocking a firm sees only that it was prepared, how many answers, and a date flag: nothing about who the person is');

// no model, a model that talks nonsense, and one that tries to take over
for (const mode of ['down', 'junk']) {
  const e2 = { ...env, AI: fakeAI(mode) };
  const l3 = await mk.createInquiry(e2, { ...person, email: `${mode}@example.com`, description: 'I was let go from my job last week after eight years and nobody has talked about severance.', practiceArea: 'employment' }, { source: 'general', ipHash: 'h5' + mode });
  let s3 = await I.loadIntake(e2, l3.intakeToken); await I.openIntake(e2, s3);
  let n = 0; while (I.nextQuestion(s3) && n++ < 12) s3 = await I.answerIntake(e2, s3, { q: I.nextQuestion(s3), a: 'An answer' });
  ok(s3.status === 'done' && s3.brief.source === 'answers' && s3.brief.headline.startsWith('Employment Law inquiry in Ottawa') && s3.brief.situation.startsWith('I was let go') && n === 8, `with the model ${mode === 'down' ? 'down' : 'talking nonsense'} the questions are asked in the fixed order (all 8) and the brief is the person's own words, laid out`);
}
const e3 = { ...env, AI: fakeAI('evil') };
const l4 = await mk.createInquiry(e3, { ...person, email: 'evil@example.com', description: 'I want to sell my condo in Toronto and the buyer has asked to move the closing date twice already.', practiceArea: 'realestate' }, { source: 'general', ipHash: 'h6' });
let s4 = await I.loadIntake(e3, l4.intakeToken); await I.openIntake(e3, s4);
ok(!s4.facts.covered.includes('reach') && !s4.facts.covered.includes('not_a_question') && s4.facts.incidentDate === null && I.nextQuestion(s4) === 'reach', 'a model that says everything is covered still leaves "how to reach you" to ask, invented questions are dropped, and an impossible date is dropped');
let k = 0; while (I.nextQuestion(s4) && k++ < 12) s4 = await I.answerIntake(e3, s4, { q: I.nextQuestion(s4), a: 'ok' });
const eb = s4.brief;
ok(eb && eb.headline.length === 140 && eb.situation.length === 900 && eb.timeline.length === 8 && eb.source === 'ai', 'a brief from a model that fills it with markup and far too much is cut to length (it stays text, and is shown as text)');
ok(read('admin/brief.js').split('\n').every((l) => !/\.innerHTML\s*=|insertAdjacentHTML/.test(l)) && /h\('p', null, b\.situation\)/.test(read('admin/brief.js')), 'and it is shown to the lawyer as plain text, never as HTML');

// the routes
const call = async (fn, token, body) => {
  try { const res = await fn({ request: new Request('https://lawdb.ca/x', { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, params: { token } }); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message } }; }
};
const r1 = await call(routes.intakeGet, 'a'.repeat(48));
ok(r1.status === 404, 'a link that does not exist is a 404');
const r2 = await call(routes.intakeGet, (await (async () => { const l = await mk.createInquiry(env, { ...person, email: 'route@example.com', practiceArea: 'wills', description: 'My mother died in the spring and I am the executor of her will. I do not know where to start.' }, { source: 'general', ipHash: 'h7' }); return l.intakeToken; })()));
ok(r2.status === 200 && r2.data.next && r2.data.next.id === 'will_kind' && r2.data.next.chips.length === 3 && r2.data.lang === 'en', 'the page asks for the first question and gets its quick answers (chips)');
const tokenWills = (await (async () => { const l = await mk.createInquiry(env, { ...person, email: 'route2@example.com', practiceArea: 'wills', description: 'My mother died in the spring and I am the executor of her will. I do not know where to start.' }, { source: 'general', ipHash: 'h8' }); return l.intakeToken; })());
const bad1 = await call(routes.intakeAnswer, tokenWills, {});
const bad2 = await call(routes.intakeAnswer, tokenWills, { q: 'docs', a: 'x' });
const good1 = await call(routes.intakeAnswer, tokenWills, { q: 'will_kind', a: 'An estate after a death' });
const skip1 = await call(routes.intakeAnswer, tokenWills, { q: 'will_people', skip: true, a: 'ignored' });
ok(bad1.status === 422 && bad2.status === 409 && good1.status === 200 && good1.data.answered.length === 1 && skip1.status === 200 && skip1.data.answered[1].a === '', 'a missing question is a 422, the wrong one a 409, an answer moves on, and "skip" stores nothing');
sql.exec("UPDATE marketplace_config SET value = 'false' WHERE key = 'open'");
ok((await call(routes.intakeGet, tokenWills)).status === 503, 'nothing is reachable while the marketplace is closed');
sql.exec("UPDATE marketplace_config SET value = 'true' WHERE key = 'open'");

// clearing
sql.exec("UPDATE marketplace_leads SET expires_at = datetime('now', '-1 hour') WHERE id = " + lead.id + " AND 0");
const l5 = await mk.createInquiry(env, { ...person, email: 'exp@example.com', description: 'I was charged with impaired driving last night and I need to know what happens next.', practiceArea: 'criminal' }, { source: 'general', ipHash: 'h9' });
const s5 = await I.loadIntake(env, l5.intakeToken); await I.openIntake(env, s5); await I.answerIntake(env, s5, { q: I.nextQuestion(s5), a: 'Some detail' });
sql.exec(`UPDATE marketplace_leads SET expires_at = datetime('now', '-1 hour') WHERE id = ${l5.id}`);
await mk.expireLeads(env);
const after = sql.prepare('SELECT answers, facts, brief, safety FROM marketplace_intake WHERE lead_id = ?').get(l5.id);
const link = await I.loadIntake(env, l5.intakeToken);
ok(after.answers === '[]' && after.brief === null && after.facts === '{}' && link.description === null && I.personView(link).closed === true, 'when an inquiry expires, the answers and the brief go with its details, and the person\'s link says it is closed');
ok(sql.prepare('SELECT answers FROM marketplace_intake WHERE lead_id = ?').get(lead.id).answers !== '[]', 'while an inquiry that is still live keeps its answers');
await I.answerIntake(env, heldState, { q: I.nextQuestion(heldState), a: 'Some words' });
sql.exec(`UPDATE marketplace_leads SET details = NULL WHERE id = ${held.id}`);
ok(await I.scrubIntake(env) >= 1 && sql.prepare('SELECT answers FROM marketplace_intake WHERE lead_id = ?').get(held.id).answers === '[]', 'the nightly clean-up clears the answers of any inquiry whose details are gone (the retention period)');

// the admin withdraws a listed inquiry
sql.exec("INSERT OR IGNORE INTO firms (slug, name, city, province, region, data, status) VALUES ('f1', 'Firm One', 'Ottawa', 'ON', 'ottawa', '{}', 'live')");
const lw = await mk.createInquiry(env, { ...person, email: 'withdraw@example.com', description: 'I was let go from my job last week after eight years and nobody has talked about severance.', practiceArea: 'employment' }, { source: 'general', ipHash: 'h10' });
const sw = await I.loadIntake(env, lw.intakeToken); await I.openIntake(env, sw); await I.answerIntake(env, sw, { q: I.nextQuestion(sw), a: 'Some private words' });
const w1 = await mk.withdrawLead(env, null, lw.id);
const wRow = sql.prepare('SELECT status, details FROM marketplace_leads WHERE id = ?').get(lw.id), wIntake = sql.prepare('SELECT answers, brief FROM marketplace_intake WHERE lead_id = ?').get(lw.id);
ok(w1.ok && wRow.status === 'rejected' && wRow.details === null && wIntake.answers === '[]' && wIntake.brief === null && sql.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'marketplace.lead_withdraw' AND entity_id = ?").get(String(lw.id)).n === 1, 'withdrawing a listed inquiry takes it off, clears the person\'s details, answers and brief, and is logged');
let again = null; try { await mk.withdrawLead(env, null, lw.id); } catch (e) { again = e.status; }
let heldW = null; try { await mk.withdrawLead(env, null, held.id); } catch (e) { heldW = e.status; }
ok(again === 409 && heldW === 409, 'it cannot be done twice, and not to an inquiry that is on hold (that has its own approve and reject)');
const lu = await mk.createInquiry(env, { ...person, email: 'unl@example.com', description: 'I was let go from my job last week after eight years and nobody has talked about severance.', practiceArea: 'employment' }, { source: 'general', ipHash: 'h11' });
sql.exec(`UPDATE marketplace_leads SET status = 'unlocked', firm_slug = 'f1', unlocked_at = datetime('now'), price_paid = 45 WHERE id = ${lu.id}`);
let unl = null; try { await mk.withdrawLead(env, null, lu.id); } catch (e) { unl = e.status; }
ok(unl === 409 && sql.prepare('SELECT details FROM marketplace_leads WHERE id = ?').get(lu.id).details !== null, 'an inquiry a firm has unlocked cannot be withdrawn (the firm has the details), and nothing is cleared');
const panel = read('admin/marketplace-panel.js'), routesSrc = read('src/routes/marketplace.js');
ok(/\['listed', 'Listed now'\]/.test(panel) && /action: 'withdraw'/.test(panel) && /Withdraw this inquiry/.test(panel) && /confirm\(`Withdraw inquiry/.test(panel) && /action === 'withdraw'\) return reply\(await mk\.withdrawLead/.test(routesSrc), 'the admin has a "Listed now" tab with a Withdraw button that asks first');

// what a firm sees once it has unlocked it
sql.exec("INSERT OR IGNORE INTO firms (slug, name, city, province, region, data, status) VALUES ('f1', 'Firm One', 'Ottawa', 'ON', 'ottawa', '{}', 'live')");
sql.exec(`UPDATE marketplace_leads SET status = 'unlocked', firm_slug = 'f1', unlocked_at = datetime('now'), price_paid = 49 WHERE id = ${lead.id}`);
const unlocked = await mk.unlockedLead(env, 'f1', lead.id);
ok(unlocked.name === 'Pat Lee' && unlocked.intake && unlocked.intake.done && unlocked.intake.brief.headline && unlocked.intake.transcript.length === 6 && unlocked.intake.flags.length >= 1, 'an unlocked inquiry shows the person, the brief, the flags and the answers');
const list = await mk.unlockedList(env, 'f1');
ok(list.length === 2 && list.find((x) => x.id === lead.id).intake.done && list.find((x) => x.id !== lead.id).intake === null, 'and so does the list of everything the firm unlocked');
ok((await mk.unlockedLead(env, 'f1', lead.id)).intake.transcript.every((t) => typeof t.question === 'string' && typeof t.answer === 'string'), 'the transcript is plain text');

// the email, the page and the wiring
const mail = marketplaceReceivedEmail('https://lawdb.ca', { name: 'Pat Lee', practiceAreaLabel: 'Personal Injury', intakeUrl: `https://lawdb.ca/your-request#${lead.intakeToken}` });
const mailPlain = marketplaceReceivedEmail('https://lawdb.ca', { name: 'Pat Lee', practiceAreaLabel: 'Personal Injury' });
ok(mail.text.includes('/your-request#') && mail.html.includes('Answer a few quick questions') && mail.html.includes(`href="https://lawdb.ca/your-request#${lead.intakeToken}"`) && !mailPlain.text.includes('your-request') && !mailPlain.html.includes('quick questions'), 'the confirmation email carries the link (and is as before when there is none)');
const page = read('your-request.html'), js = read('your-request.js'), css = read('your-request.css');
ok(/<meta name="robots" content="noindex,nofollow">/.test(page) && /<link rel="canonical" href="https:\/\/lawdb\.ca\/your-request">/.test(page) && page.includes('your-request.css') && page.includes('your-request.js?v=1') && page.includes('does not give legal advice') && page.includes('role="alert"'), 'the page is kept out of search, says the assistant is an AI that gives no legal advice, and announces safety words');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js) && /location\.hash/.test(js) && /\^\[0-9a-f\]\{40,64\}\$/.test(js) && /textContent/.test(js) && !/style=/.test(page.slice(page.indexOf('id="yrApp"'), page.indexOf('<footer'))), 'its script puts everything in as text, reads the secret from the # part of the address, and checks its shape');
ok(/Bonjour/.test(js) && /Question ' \+ a \+ ' sur '/.test(js) && /Passer/.test(js), 'the page is written in French as well');
ok(/url\(|@import/.test(css) === false && !/#[0-9a-fA-F]{3,6}\b/.test(css.replace(/#(2a2a2a|3a3a3a|c9a050|e2bd6a|e6d4a4|f4ecd8|fffdf8|f7f1e0|ece6d3|fff|ffffff|5f5f5f|8c8c8c|bdbdbd)\b/gi, '')), 'its style uses palette colours only');
ok(/location\.href = '\/your-request#' \+ d\.intake/.test(read('request-a-lawyer.js')) && /\/\^\[0-9a-f\]\{40,64\}\$\/\.test\(d\.intake\)/.test(read('request-a-lawyer.js')), 'the request page opens the questions straight after it is sent');
const worker = read('src/worker.js');
ok(/route\('GET', '\/api\/marketplace\/intake\/:token', market\.intakeGet\)/.test(worker) && /route\('POST', '\/api\/marketplace\/intake\/:token\/answer', market\.intakeAnswer\)/.test(worker), 'the two routes are registered');
ok(/your-request/.test(read('src/lib/firm-handle.js')) && /marketplace_intake:/.test(read('src/lib/backup.js')) && /scrubIntake\(env\)/.test(read('src/lib/backup.js')), 'your-request is a reserved word, the table is backed up, and the nightly clean-up clears it');
ok(/preparedBadges\(l\)/.test(read('account/marketplace.js')) && /briefBlock\(l\.intake\)/.test(read('account/marketplace.js')) && /briefBlock\(l\.intake\)/.test(read('admin/marketplace-panel.js')), 'the firm sees a "prepared" mark on the board and the brief once it unlocks; the admin sees the brief on every inquiry');
ok(/privacy/i.test('privacy') && /assistant/.test(read('privacy-policy.html')) && /Cloudflare Workers AI/.test(read('privacy-policy.html')), 'the privacy policy says an AI assistant reads the answers');
const migration = read('migrations/0050_marketplace_intake.sql');
ok(/CREATE TABLE marketplace_intake/.test(migration) && /REFERENCES marketplace_leads \(id\) ON DELETE CASCADE/.test(migration), 'the table is tied to its inquiry');
ok((log.filter((c) => /never give legal advice/i.test(c.body.messages[0].content)).length === log.length) && log.every((c) => /<user_text>/.test(c.body.messages[c.body.messages.length - 1].content) && c.model === I.MODEL), 'every call to the model tells it to give no legal advice, wraps the person\'s words as data, and uses the same model as LawDB AI');

console.error = quiet;
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nConcierge checks passed');
