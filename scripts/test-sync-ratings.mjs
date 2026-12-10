// The rating sync (scripts/sync-ratings.mjs): it edits the baked firm data with targeted text edits, never wipes a rating, and leaves the formatting alone.
//   node --no-warnings scripts/test-sync-ratings.mjs
import { objectSpans, updatedRecord } from './sync-ratings.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

const file = '[{"name": "A Law", "rating": 5.0, "count": 413, "blurb": "Real Estate in Ottawa. Rated 5.0 from 413 Google reviews.", "tags": ["x", "{y}"]},\n  {"name": "B \\"Law\\"", "rating": 4.7, "count": 10, "slug": "b"}]\n';
const spans = objectSpans(file);
ok(spans.length === 2 && JSON.parse(file.slice(...spans[0])).name === 'A Law' && JSON.parse(file.slice(...spans[1])).name === 'B "Law"', 'it finds each record in the file, even with braces and quotes inside the text');
const a = file.slice(...spans[0]);
const next = updatedRecord(a, { rating: 5, count: 418 }, true);
ok(next && next.includes('"rating": 5.0, "count": 418,') && next.includes('Rated 5.0 from 418 Google reviews.') && next.replace('418', '413').replace('418', '413') === a, 'a new count changes only the rating, the count and the sentence in the blurb, and keeps the formatting (5.0 stays 5.0)');
ok(updatedRecord(a, { rating: 5, count: 413 }, true) === null && updatedRecord(a.replace('5.0, "count"', '5, "count"'), { rating: 5, count: 418 }).includes('"rating": 5, "count": 418'), 'the same numbers change nothing, and a file that writes 5 (not 5.0) keeps writing 5');
ok(updatedRecord(a, { rating: 0, count: 0 }) === null && updatedRecord(a, { rating: 5, count: 0 }) === null, 'a lookup that came back empty never wipes a rating');
const b = updatedRecord(file.slice(...spans[1]), { rating: 4.8, count: 11 });
ok(b && b.includes('"rating": 4.8, "count": 11') && !/Rated/.test(b), 'a record with no blurb sentence only gets the rating and the count');
ok(updatedRecord('{"rating": 5.0, "count": 1, "blurb": "Rated 5.0 from 1 Google review."}', { rating: 4.5, count: 2 }).includes('Rated 4.5 from 2 Google reviews.') && updatedRecord('{"rating": 5.0, "count": 2, "blurb": "Rated 5.0 from 2 Google reviews."}', { rating: 5, count: 1 }).includes('from 1 Google review.'), 'the blurb says "review" for one and "reviews" for more');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nrating sync checks passed');
