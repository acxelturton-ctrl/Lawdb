// Firms the owner puts FIRST wherever Featured firms are listed (the owner's decision, 10 December 2026: Amer Ali Law, a commission partner).
// It only reorders placements the site already labels "Featured" (a paid partner placement, never a ranking): the home page's Featured strip, the Featured
// cards on the Find page and the city and province pages, the Featured rows of the baked city and province tables, and a profile's "nearby firms".
// It does NOT touch anything that presents itself as neutral: the LawDB AI matcher, "My network" suggestions, or a line that says "highest rated".
// A firm in this list must also be Featured, or it is not put first (see isFirst in the callers).
export const FIRST_HANDLES = ['ameralilaw'];

for (const h of FIRST_HANDLES) if (!/^[a-z0-9]+$/.test(h)) throw new Error(`partners.js: bad handle ${h}`);

// f: any firm record with a `handle`
export const isFirst = (f) => !!f && FIRST_HANDLES.includes(String(f.handle || '').toLowerCase());

// Firms put first in the Featured list for ONE kind of case in particular cities (the owner, 14 December 2026: Boland Romaine LLP, "#1 for personal injury lawyers Toronto and Aurora").
// The same rules as above: only while the firm is Featured, only in the lists the site already labels Featured (the Featured cards and the map list, in that order), never a ranking and never a
// neutral list. { handle: { caseTypeId: [city, ...] } }. A page applies it when its case filter is that case and its city is one of those cities; the Featured strip of a city page lists
// the Featured firms of the whole province, so a Toronto firm also leads the Featured list on the Aurora page.
export const FIRST_FOR = { bolandromainellp: { injury: ['Toronto', 'Aurora'] } };
const CASES = ['traffic', 'criminal', 'family', 'injury', 'realestate', 'wills', 'business', 'employment', 'immigration', 'litigation'];
for (const [h, by] of Object.entries(FIRST_FOR)) {
  if (!/^[a-z0-9]+$/.test(h)) throw new Error(`partners.js: bad handle ${h}`);
  for (const [c, cities] of Object.entries(by)) if (!CASES.includes(c) || !Array.isArray(cities) || !cities.length || cities.some((x) => !/^[A-Za-zÀ-ÿ' .-]+$/.test(x))) throw new Error(`partners.js: bad entry for ${h}`);
}
// f: any firm record with a `handle`: the { caseType: [cities] } it leads for, or null
export const firstFor = (f) => (f && FIRST_FOR[String(f.handle || '').toLowerCase()]) || null;

// "handle IN ('ameralilaw')" for an ORDER BY ... DESC in SQL (the handles are the constants above, never user input)
export const FIRST_SQL = `(handle IN (${FIRST_HANDLES.map((h) => `'${h}'`).join(',')}))`;
