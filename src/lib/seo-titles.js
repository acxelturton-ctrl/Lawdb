// What a page is called in a search result. A result shows about 60 characters of the title, so a long one is cut off mid-word, and a title that
// leaves out what the firm does ("Personal Injury Lawyers") gives the searcher less reason to click. Pure functions, so they can be tested.
//   firmTitle(firm)             "Goodman Halioua LLP | Personal Injury Lawyers in North York, ON | LawDB" when it fits, else something shorter
//   storyTitle(headline, firm)  the article's headline with the firm and LawDB News after it, as much as fits

export const TITLE_FIT = 65;

// The first practice-area label a firm gives, as the phrase searchers use. Only labels we know; anything else (General Practice, a missing label,
// "Energy") leaves the title as it was.
const AREA = new Map([
  ['family law', 'Family Lawyers'], ['family', 'Family Lawyers'],
  ['criminal defence', 'Criminal Defence Lawyers'], ['criminal law', 'Criminal Defence Lawyers'],
  ['personal injury', 'Personal Injury Lawyers'], ['personal injury law', 'Personal Injury Lawyers'],
  ['real estate', 'Real Estate Lawyers'], ['real estate closings', 'Real Estate Lawyers'],
  ['immigration', 'Immigration Lawyers'], ['immigration law', 'Immigration Lawyers'],
  ['wills & estates', 'Wills & Estates Lawyers'], ['probate & estates', 'Wills & Estates Lawyers'], ['probate', 'Wills & Estates Lawyers'], ['estates', 'Wills & Estates Lawyers'],
  ['employment law', 'Employment Lawyers'], ['employment', 'Employment Lawyers'], ['employment and labour law', 'Employment Lawyers'],
  ['civil litigation', 'Litigation Lawyers'], ['litigation', 'Litigation Lawyers'],
  ['business law', 'Business Lawyers'], ['business', 'Business Lawyers'], ['corporate', 'Business Lawyers'], ['corporate & commercial', 'Business Lawyers'],
  ['traffic tickets', 'Traffic Ticket Lawyers'],
]);

export const practicePhrase = (tag) => AREA.get(String(tag || '').trim().toLowerCase()) || '';

export function firmTitle(f) {
  const name = String(f.name || '').replace(/\s+/g, ' ').trim();
  const where = `${f.city}, ${f.province}`;
  let area = practicePhrase((f.tags || [])[0]);
  // a name that already says it ("Adept Family Lawyers") needs no "Family Lawyers" after it
  if (area && name.toLowerCase().includes(area.toLowerCase().replace(/ lawyers$/, ''))) area = '';
  const tries = area ? [`${name} | ${area} in ${where} | LawDB`, `${name} | ${area} in ${where}`] : [];
  const fit = tries.find((t) => t.length <= TITLE_FIT);
  if (fit) return fit;
  // what the page said before: no practice area, and shorter when the name is long
  return [`${name} | ${where} Lawyers | LawDB`, `${name} | ${where} Lawyers`, name].find((t) => t.length <= 70) || name;
}

export function storyTitle(headline, firmName) {
  const h = String(headline || '').replace(/\s+/g, ' ').trim();
  const firm = String(firmName || '').replace(/\s+/g, ' ').trim();
  if (!h) return firm ? `${firm} | LawDB News` : 'LawDB News';
  const fits = [...(firm ? [`${h} | ${firm} | LawDB News`, `${h} | ${firm}`] : []), h].find((t) => t.length <= 65);
  if (fits) return fits;
  // a headline too long even on its own: cut it at a word
  return `${h.slice(0, 62).replace(/\s+\S*$/, '').replace(/[,:;\-–—\s]+$/, '')}…`;
}
