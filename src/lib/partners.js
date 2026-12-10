// Firms the owner puts FIRST wherever Featured firms are listed (the owner's decision, 10 December 2026: Amer Ali Law, a commission partner).
// It only reorders placements the site already labels "Featured" (a paid partner placement, never a ranking): the home page's Featured strip, the Featured
// cards on the Find page and the city and province pages, the Featured rows of the baked city and province tables, and a profile's "nearby firms".
// It does NOT touch anything that presents itself as neutral: the LawDB AI matcher, "My network" suggestions, or a line that says "highest rated".
// A firm in this list must also be Featured, or it is not put first (see isFirst in the callers).
export const FIRST_HANDLES = ['ameralilaw'];

for (const h of FIRST_HANDLES) if (!/^[a-z0-9]+$/.test(h)) throw new Error(`partners.js: bad handle ${h}`);

// f: any firm record with a `handle`
export const isFirst = (f) => !!f && FIRST_HANDLES.includes(String(f.handle || '').toLowerCase());

// "handle IN ('ameralilaw')" for an ORDER BY ... DESC in SQL (the handles are the constants above, never user input)
export const FIRST_SQL = `(handle IN (${FIRST_HANDLES.map((h) => `'${h}'`).join(',')}))`;
