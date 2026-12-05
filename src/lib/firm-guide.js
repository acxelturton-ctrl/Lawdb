// "Before you call about ...": the short guide on a firm's page, made specific to THIS firm instead of the same words on every firm of a kind.
//
// Until now the guide was one fixed block per kind of lawyer ("Before you call about immigration"), shown only on Featured firms because identical text on hundreds of pages is
// not something to put on a directory. It is now built from what the firm itself says it does, so it is the firm's own:
//  - the title names the firm's OWN offerings ("Before you call about Express Entry, work and study permits and family sponsorship"), read from the services the firm lists on its
//    own website (`details.areas`), its tags and its description;
//  - for each offering we recognise there is one question worth asking about that kind of work, and one thing worth having ready (the library below);
//  - the firm's own FAQs (src/lib/faq-finder.js: read from its own website, with a link to the page they are on) come with it, as the firm answered them.
// Everything is general guidance, not advice about a person's situation, and says so. Nothing here claims anything about the firm: the questions are for the visitor to ask it.
// A firm that gives us nothing specific (no offering we recognise in its own words and no FAQs) keeps the generic block, and only if it is Featured, as before.
import { cleanFaqs } from './faq-finder.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// area -> [{ id, re (what the firm's text says), label (what we call it in the title), ask (a question worth asking), ready (something worth having ready) }]
export const OFFERINGS = {
  immigration: [
    { id: 'express-entry', re: /express entry/i, label: 'Express Entry', ask: 'Which Express Entry stream fits my profile, and does your fee cover the profile, the application and any follow-up documents?', ready: 'your language test results, education credential assessment and proof of work experience' },
    { id: 'permits', re: /(work|study)\s+(and|or|&)?\s*(work|study)?\s*permits?|work permits?|study permits?|permis (de travail|d.études)/i, label: 'work and study permits', ask: 'Do you handle new permits and extensions, and what is your fee for each?', ready: 'your passport, your job offer or letter of acceptance, and your current status documents' },
    { id: 'sponsorship', re: /sponsor|spous(e|al)|family class|common-law partner/i, label: 'family sponsorship', ask: 'How long does a sponsorship usually take, and who prepares the forms for the sponsor and for the person being sponsored?', ready: 'proof of your relationship (photos, messages, travel history) and the sponsor’s income documents' },
    { id: 'refusals', re: /refus|appeals?\b|judicial review/i, label: 'refusals and appeals', ask: 'I have been refused: which deadlines apply to me, and what are my options?', ready: 'the refusal letter and any notes on your file' },
    { id: 'citizenship', re: /citizenship/i, label: 'citizenship', ask: 'Am I eligible to apply now, and what do you need to check my time in Canada?', ready: 'records of your time in Canada, tax records and your language results' },
    { id: 'lmia', re: /\blmias?\b|labour market impact|corporate immigration|employer[- ]sponsored/i, label: 'employer-sponsored work (LMIA)', ask: 'Do you act for the employer, the worker or both, and who pays the fees?', ready: 'the job offer, the employer’s business documents and records of recruitment' },
    { id: 'visitor', re: /visitor|tourist|super visa|temporary resident/i, label: 'visitor visas', ask: 'What do you submit to support a visitor visa application, and what happens if it is refused?', ready: 'an invitation letter, proof of funds and proof of your ties to home' },
    { id: 'pr', re: /permanent residen|\bpnp\b|provincial nominee/i, label: 'permanent residence', ask: 'Which pathway fits my situation, and what does your fee cover from start to finish?', ready: 'passports, language results, and your education and work records' },
    { id: 'refugee', re: /refugee|asylum/i, label: 'refugee claims', ask: 'Do you represent claimants at the hearing, and what does your fee include?', ready: 'your identity documents and a written timeline of what happened' },
  ],
  criminal: [
    { id: 'impaired', re: /impaired|\bdui\b|drunk|over 80|dwi/i, label: 'impaired driving charges', ask: 'What outcomes are possible for a charge like mine, and will you attend court for me?', ready: 'the papers you were given, your release conditions and your court date' },
    { id: 'bail', re: /\bbail\b/i, label: 'bail hearings', ask: 'How quickly can you act on a bail hearing, and who would appear?', ready: 'the details of anyone who could act as a surety, and your address' },
    { id: 'assault', re: /assault|domestic|violence/i, label: 'assault charges', ask: 'What happens at each stage of a charge like mine, and what should I avoid doing in the meantime?', ready: 'your charge papers and any release conditions' },
    { id: 'drugs', re: /drug|possession|traffick|theft|fraud|shoplift/i, label: 'drug, theft and fraud charges', ask: 'Do you review the disclosure the Crown has, and when would I see your view of the case?', ready: 'the papers you were given and your court date' },
    { id: 'youth', re: /youth criminal|young offender/i, label: 'youth criminal justice', ask: 'Have you acted for young people before, and how do you involve a parent?', ready: 'the papers the young person was given and the contact details of a parent or guardian' },
    { id: 'record', re: /record suspension|pardon|criminal record/i, label: 'record suspensions', ask: 'Am I eligible, and what does your fee include besides the application?', ready: 'your court records and proof that you completed your sentence' },
    { id: 'appeal', re: /appeals?\b/i, label: 'criminal appeals', ask: 'What are the deadlines to appeal, and what would you need to review my case?', ready: 'the decision, the charge papers and any transcripts' },
  ],
  traffic: [
    { id: 'speeding', re: /speeding|stunt|careless|aggressive driving|racing/i, label: 'careless driving and speeding charges', ask: 'What are my options for a ticket like this, and what does your flat fee cover?', ready: 'your ticket, your licence and your driving record if you have it' },
    { id: 'suspension', re: /suspen|demerit|licen[cs]e/i, label: 'licence suspensions', ask: 'What would a conviction do to my licence and insurance, and can you appear for me?', ready: 'your licence number and any suspension notice' },
    { id: 'poa', re: /provincial offences?|highway traffic act|\bhta\b|traffic ticket/i, label: 'traffic tickets', ask: 'Will you attend the court date for me, and what is the deadline to respond to my ticket?', ready: 'the ticket and the court date on it' },
  ],
  injury: [
    { id: 'car', re: /car|motor vehicle|\bmva\b|auto(mobile)?|collision|accident benefits/i, label: 'car accident claims', ask: 'Do you handle accident benefits as well as the injury claim, and how are you paid?', ready: 'the collision report, photos, your medical records and any insurer letters' },
    { id: 'serious', re: /catastrophic|brain injur|spinal cord|serious injur|concussion/i, label: 'serious and catastrophic injuries', ask: 'Do you work with rehabilitation and medical experts, and how are the costs of building a serious injury case handled?', ready: 'your medical records, a list of your treatment providers and any income records' },
    { id: 'fall', re: /slip|fall|premises|trip/i, label: 'slip and fall injuries', ask: 'What do you need from me quickly after a fall, and who would investigate the scene?', ready: 'photos of the place, the names of any witnesses and your medical records' },
    { id: 'disability', re: /disability|\bltd\b|long[- ]term/i, label: 'disability claims', ask: 'My insurer has denied or stopped my benefits: which deadlines apply, and how do you start?', ready: 'the insurer’s letters, your policy and your doctors’ reports' },
    { id: 'malpractice', re: /malpractice|medical negligence|hospital/i, label: 'medical negligence', ask: 'How do you decide whether a case is worth pursuing, and what would it cost me to find out?', ready: 'your medical records and a timeline of your treatment' },
    { id: 'dog', re: /dog bite|animal/i, label: 'dog bite injuries', ask: 'What should I do now to keep the evidence, and how are you paid on a claim like this?', ready: 'photos of the injury, the owner’s details and any medical or animal control records' },
    { id: 'death', re: /wrongful death|fatal/i, label: 'wrongful death claims', ask: 'Who can bring a claim, and how soon do you need to hear about it?', ready: 'the death certificate, any police or coroner reports and the family’s details' },
  ],
  employment: [
    { id: 'dismissal', re: /wrongful dismissal|termination|severance|fired|let go|dismissal/i, label: 'wrongful dismissal and severance', ask: 'I was let go: what should I check before signing a severance offer?', ready: 'your termination letter, your contract and your last pay stubs' },
    { id: 'constructive', re: /constructive/i, label: 'constructive dismissal', ask: 'My job changed without my agreement: should I stay or leave while we talk?', ready: 'your contract and anything showing how your job or pay changed' },
    { id: 'rights', re: /harass|discriminat|human rights|accommodat/i, label: 'harassment and discrimination', ask: 'Which route fits my situation, a complaint or a claim, and what are the time limits?', ready: 'a dated list of what happened and any emails or messages' },
    { id: 'contract', re: /employment contract|non-?compet|restrictive covenant|agreements?/i, label: 'employment contracts', ask: 'Can you review a contract before I sign it, and how long does that take?', ready: 'the contract or offer letter you were given' },
    { id: 'wages', re: /overtime|unpaid wages|wage|vacation pay/i, label: 'unpaid wages and overtime', ask: 'How do you decide whether a wage claim is worth pursuing, and is there a cheaper route?', ready: 'your pay stubs, hours records and your contract' },
  ],
  family: [
    { id: 'divorce', re: /divorce/i, label: 'divorce', ask: 'What are the steps and the usual timeline for a divorce like mine, and what does each cost?', ready: 'the dates of marriage and separation and a rough list of assets and debts' },
    { id: 'parenting', re: /custody|parenting|access|decision-?making/i, label: 'parenting time and decision-making', ask: 'How do you approach parenting time if we cannot agree, and when do you go to court?', ready: 'your children’s ages and schedules and any order or agreement you already have' },
    { id: 'support', re: /child support|spousal support|alimony/i, label: 'child and spousal support', ask: 'How is support worked out in a case like mine, and what information do you need from me?', ready: 'recent pay information for both parties' },
    { id: 'agreement', re: /separation agreement|marriage contract|prenup|cohabitation agreement/i, label: 'separation and marriage agreements', ask: 'Do you act for one person only, and how is an agreement made binding?', ready: 'any draft agreement and a list of assets and debts' },
    { id: 'property', re: /property division|equalization|matrimonial home|asset/i, label: 'property division', ask: 'How is property divided in a case like mine, and how do you value a business or a pension?', ready: 'statements for accounts, pensions and the home, and documents about debts' },
    { id: 'cps', re: /children'?s aid|child protection|\bcas\b/i, label: 'child protection matters', ask: 'How quickly can you act when an agency is involved, and who do I speak with day to day?', ready: 'any letters or papers from the agency and the dates of each contact' },
    { id: 'adoption', re: /adoption/i, label: 'adoption', ask: 'What are the steps for the kind of adoption I have in mind, and how long do they usually take?', ready: 'identity documents and any papers about the child' },
    { id: 'mediation', re: /mediat|collaborative/i, label: 'mediation and collaborative law', ask: 'When is mediation or collaborative law a good fit, and what happens if it does not work?', ready: 'the main points you want to settle and your financial information' },
  ],
  litigation: [
    { id: 'contract', re: /contract|commercial (dispute|litigation)|breach/i, label: 'contract and commercial disputes', ask: 'How do you decide whether to sue, settle or negotiate, and what would each cost?', ready: 'the contract and the emails or letters about the dispute' },
    { id: 'small-claims', re: /small claims/i, label: 'small claims', ask: 'Is a small claim worth a lawyer for an amount like mine, and can you help for part of it only?', ready: 'invoices, receipts and any messages about the amount owing' },
    { id: 'construction', re: /construction|lien/i, label: 'construction and lien disputes', ask: 'Which deadlines apply to a lien in my situation, and who prepares the paperwork?', ready: 'the contract, invoices, change orders and the dates the work was done' },
    { id: 'estates', re: /estate litigation|will challenge|contested will/i, label: 'estate disputes', ask: 'What are the deadlines for challenging a will, and how are costs usually handled?', ready: 'the will, any earlier wills and a list of the people involved' },
    { id: 'class', re: /class action/i, label: 'class actions', ask: 'How do class actions work for people in my position, and what would I be asked to do?', ready: 'any documents showing how you were affected' },
    { id: 'defamation', re: /defamation|libel|slander/i, label: 'defamation', ask: 'How quickly should I act on something published about me, and what is a realistic outcome?', ready: 'copies or screenshots of what was said, with dates and where it appeared' },
  ],
  wills: [
    { id: 'wills', re: /\bwills?\b|testament/i, label: 'wills', ask: 'Is your wills work a flat fee, and does it include signing and storing the original?', ready: 'a list of what you own, who you want to include, and who you would choose to carry out the will' },
    { id: 'poa', re: /power of attorney|\bpoa\b|incapacity|mandate/i, label: 'powers of attorney', ask: 'Which powers of attorney do I need, and who should I consider choosing?', ready: 'the names and contact details of the people you may choose' },
    { id: 'probate', re: /probate|estate administration|estate trustee|certificate of appointment|executor/i, label: 'probate and estate administration', ask: 'What are the steps to administer an estate like this, and how is your fee set?', ready: 'the will, the death certificate and a list of the person’s assets and debts' },
    { id: 'trusts', re: /\btrusts?\b|estate planning/i, label: 'trusts and estate planning', ask: 'When does a trust make sense for a situation like mine, and what does it cost to set up and keep?', ready: 'a list of your assets, your family circumstances and any existing documents' },
    { id: 'guardian', re: /guardian|vulnerable|disabilit/i, label: 'guardianship and planning for a family member', ask: 'What are my options to plan for a family member who cannot manage alone?', ready: 'details of the person’s needs, benefits and any existing legal documents' },
  ],
  business: [
    { id: 'incorporation', re: /incorporat|corporate (law|structure|organization)|organi[sz]ation/i, label: 'incorporation', ask: 'What does your incorporation fee include, and what happens after the certificate is issued?', ready: 'the business name you want, who will own it and what it will do' },
    { id: 'shareholder', re: /shareholder|partnership|joint venture/i, label: 'shareholder and partnership agreements', ask: 'Do you act for the company or for me as an owner, and how do you handle a disagreement between owners?', ready: 'details of the owners, what each puts in and how decisions are made' },
    { id: 'lease', re: /commercial lease|lease/i, label: 'commercial leases', ask: 'Which parts of a commercial lease do you review first, and how long does a review take?', ready: 'the lease or offer to lease and any plan of the space' },
    { id: 'ma', re: /mergers?|acquisitions?|m&a|purchase (of|and sale of) (a )?business|sale of (a )?business|business (purchases?|sales?)|buying (or|and) selling (a )?business/i, label: 'buying and selling a business', ask: 'How do you price a deal like this, and who handles the due diligence?', ready: 'financial statements, the corporate records and a summary of the deal so far' },
    { id: 'contracts', re: /contracts?|agreements?|commercial law/i, label: 'business contracts', ask: 'Can you draft or review my standard contracts, and what do you charge for each?', ready: 'the contracts you use now and the situations they are meant to cover' },
    { id: 'ip', re: /intellectual property|trademark|copyright|patent/i, label: 'trademarks and intellectual property', ask: 'How do I check whether a name or logo is available, and what does registering one involve?', ready: 'the name or logo, where you use it and when you started' },
    { id: 'startup', re: /start-?ups?|venture|financing|investors?/i, label: 'start-ups and financing', ask: 'Have you worked with early-stage companies, and what do you charge for a financing round?', ready: 'your corporate records and any term sheet or investor documents' },
  ],
  realestate: [
    { id: 'closing', re: /closings?\b|residential (and commercial )?(real estate|transactions?)/i, label: 'real estate closings', ask: 'What does your fee include for a closing, and which costs come on top of it?', ready: 'the agreement of purchase and sale and your mortgage commitment' },
    { id: 'purchase', re: /buying (a |your )?(home|house|property|condo)|home buyers?|first[- ]time (home )?buyers?|purchas\w* (of )?(a |your )?(home|house|property|condo|residential)/i, label: 'buying a home', ask: 'What does your fee include for a purchase, and which costs come on top of it?', ready: 'the agreement of purchase and sale and your mortgage commitment' },
    { id: 'sale', re: /selling (a |your )?(home|house|property)|home sellers?|sale of (a |your )?(home|house|property)/i, label: 'selling a home', ask: 'What do you need from me before closing, and how do you handle paying out my mortgage?', ready: 'the agreement of purchase and sale and your mortgage details' },
    { id: 'refinance', re: /refinanc|mortgage|\bheloc\b/i, label: 'mortgages and refinancing', ask: 'What do you charge to register a mortgage or refinance, and how long does it take?', ready: 'your lender’s instructions and the property details' },
    { id: 'title', re: /title (insurance|search|issues?)|survey/i, label: 'title and closing', ask: 'What do you check on title before closing, and what do you do if you find a problem?', ready: 'the property’s address and any survey you have' },
    { id: 'condo', re: /condo/i, label: 'condominiums', ask: 'What do you review in a condominium purchase, such as the status certificate?', ready: 'the agreement and any condo documents you were given' },
    { id: 'commercial', re: /commercial real estate|commercial property/i, label: 'commercial real estate', ask: 'Do you handle environmental, zoning and lease questions for a commercial property, or refer those out?', ready: 'the offer or agreement and any property reports' },
    { id: 'landlord', re: /landlord|tenant|evict|residential tenanc/i, label: 'landlord and tenant matters', ask: 'Do you act at the tribunal, and what is your fee for a hearing?', ready: 'the lease, notices exchanged and a record of payments' },
  ],
};

// What the firm says it does, as one string: the services listed on its own website (details.areas) and its description without the closing paragraph (that one is the same invitation on every page, and only the closing paragraph that LawDB wrote is left out: a firm's own last paragraph is read) and without the opening paragraph LawDB builds from Google's practice-area categories (those are the firm's categories, not the firm's own words).
// The tags are left out on purpose: they are Google's categories, the same for every firm of a kind, so they would make every firm look specific.
const INVITATION = /to help you understand your options and decide on next steps\.\s*Request a consultation on this page\.?\s*$/;
const GENERATED_AREAS = /\bIts listed practice areas are /;   // the paragraph LawDB builds from Google's categories
const textOf = (f) => {
  const paras = typeof f.about === 'string' ? f.about.split(/\n{2,}/).filter((p) => !INVITATION.test(p) && !GENERATED_AREAS.test(p)).join('\n') : '';
  return [...(Array.isArray(f.details?.areas) ? f.details.areas : []), paras].filter((x) => typeof x === 'string' && x).join(' \n ');
};

// The offerings we recognise for this firm, in the order the firm's own text mentions them: [{ id, label, ask, ready, area }]. Only the firm's own kinds of work are looked at.
export function offeringsFor(f) {
  const text = textOf(f);
  if (!text) return [];
  const found = [];
  for (const area of (Array.isArray(f.caseTypes) ? f.caseTypes : []).filter((a) => OFFERINGS[a])) {
    for (const o of OFFERINGS[area]) {
      const m = o.re.exec(text);
      if (m && !found.some((x) => x.id === `${area}:${o.id}`)) found.push({ ...o, id: `${area}:${o.id}`, area, at: m.index });
    }
  }
  return found.sort((a, b) => a.at - b.at).map(({ at, re, ...rest }) => rest);
}

const joinList = (list) => (list.length <= 1 ? list.join('') : list.length === 2 ? `${list[0]} and ${list[1]}` : list.some((x) => / and /.test(x)) ? `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}` : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// The generic block the guide used to be (src/render/firm-chunks.generated.js GUIDES[area]), taken apart: { title, questions[], billed, ready } (HTML as stored), or null.
const GENERIC = /<h2>Before you call about ([^<]*)<\/h2><p class="g-sub">[^<]*<\/p><h3>Questions worth asking<\/h3><ul>([\s\S]*?)<\/ul><h3>How this work is usually billed<\/h3><p>([^<]*)<\/p><h3>What to have ready<\/h3><p>([^<]*)<\/p>/;
export function parseGeneric(html) {
  const m = GENERIC.exec(String(html || ''));
  return m ? { title: m[1], questions: [...m[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => x[1]), billed: m[3], ready: m[4] } : null;
}

export const GUIDE_CSS = '<style>.guide-p details{break-inside:avoid;margin:0 0 8px;padding:0 14px;border:1px solid #ece6d3;border-radius:10px;background:#fff}.guide-p summary{cursor:pointer;padding:12px 0;font-weight:600;font-size:15px;color:#2a2a2a}.guide-p details[open] summary{border-bottom:1px solid #ece6d3;margin-bottom:10px}.guide-p details p{margin:0 0 12px;font-size:14.5px;line-height:1.6}.guide-p .g-src{margin:10px 0 0;font-size:13px;line-height:1.55;color:#5f5f5f}.guide-p .g-src a{color:#2a2a2a;font-weight:600}.guide-p .g-ready{margin:8px 0 0;padding-left:20px;font-size:14.5px;line-height:1.55}.guide-p .g-ready li{margin-bottom:4px}</style>';

// The guide for one firm, as HTML, or '' when there is none. `generics` is the stored block of every kind of work ({ area: html }, GUIDES in src/render/firm-chunks.generated.js), or one block as a string.
// The general questions and the billing note come from the kind of work of the firm's first named offering (a firm of "family" and "injury" that names car accident claims gets the injury
// ones, not the divorce ones), else from its first kind of work.
// A firm with something specific (an offering it names itself, or FAQs of its own) gets the personal guide on every page; a firm with neither gets the general one only when it is Featured.
export function guideHtml(f, generics) {
  const offers = offeringsFor(f);
  const area = (offers[0] && offers[0].area) || (Array.isArray(f.caseTypes) ? f.caseTypes[0] : '');
  const generic = typeof generics === 'string' ? generics : (generics && generics[area]) || '';
  const g = parseGeneric(generic);
  const faqs = f.faqsOff ? [] : cleanFaqs(f.faqs, { website: f.website }) || [];
  if (!offers.length) {   // nothing specific about the work: the general guide for a Featured firm, the firm's own answers (if it has any) for every firm
    const general = f.featured ? String(generic || '') : '';
    return general + (faqs.length ? faqSection(f, faqs) : '');
  }
  const base = g || { title: 'this kind of matter', questions: [], billed: '', ready: '' };
  const named = offers.slice(0, 3).map((o) => o.label);
  const title = named.length ? joinList(named) : base.title;
  const own = offers.slice(0, 3).map((o) => `<li>${esc(o.ask)}</li>`);
  const rest = base.questions.filter((q) => !own.includes(`<li>${q}</li>`)).slice(0, Math.max(2, 6 - own.length)).map((q) => `<li>${q}</li>`);
  const ready = offers.filter((o) => o.ready).slice(0, 3).map((o) => `<li><b>${esc(o.label)}:</b> ${esc(o.ready)}.</li>`);
  return `<div class="guide guide-p">${GUIDE_CSS}<h2>Before you call about ${named.length ? esc(title) : base.title}</h2>` +
    `<p class="g-sub">General guidance for this kind of matter, not advice about your situation. ${named.length ? `The questions about these services are for you to ask ${esc(f.name)}, which lists them on its own website.` : 'It is not specific to this firm.'}</p>` +
    `<h3>Questions worth asking${named.length ? ` ${esc(f.name)}` : ''}</h3><ul>${own.concat(rest).join('')}</ul>` +
    (base.billed ? `<h3>How this work is usually billed</h3><p>${base.billed}</p>` : '') +
    (base.ready || ready.length ? `<h3>What to have ready</h3>${base.ready ? `<p>${base.ready}</p>` : ''}${ready.length ? `<ul class="g-ready">${ready.join('')}</ul>` : ''}` : '') +
    (faqs.length ? faqBlock(f, faqs) : '') + '</div>';
}

const FRENCH = /\b(quel(le)?s?|comment|pourquoi|combien|puis-je|dois-je|vos|votre|notre|nous|avocats?|est-ce)\b|[éèêàç]/i;   // a firm's own French answers are marked as French for readers and screen readers
function faqBlock(f, faqs) {
  const src = faqs[0].url;
  return `<h3>Answers from ${esc(f.name)}</h3>${faqs.map((x) => `<details${FRENCH.test(`${x.q} ${x.a}`) ? ' lang="fr"' : ''}><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p></details>`).join('')}` +
    `<p class="g-src">As ${esc(f.name)} published them on <a href="${esc(src)}" rel="noopener nofollow" target="_blank">its own website</a>. LawDB has not verified these answers. Firm owner? <a href="mailto:info@lawdb.ca?subject=${encodeURIComponent(`Change or remove the answers shown for ${f.name}`)}">Ask us to change or remove this</a>.</p>`;
}
function faqSection(f, faqs) { return `<div class="guide guide-p">${GUIDE_CSS}<h2>Questions people ask ${esc(f.name)}</h2><p class="g-sub">The firm’s own answers, general information and not advice about your situation.</p>${faqBlock(f, faqs)}</div>`; }
