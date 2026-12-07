// Turns the candidates of scripts/maps-candidates.mjs into a batch file with the same record shape as data/firms-batch-14.json, ready for the picture steps
// (scripts/enrich-firm-batch.mjs, scripts/find-firm-photos.mjs --batch=N, scripts/find-firm-covers.mjs --batch=N).
//   node scripts/make-batch-from-candidates.mjs data/reserve/candidates-batch-15.json 15
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const [candFile, num] = process.argv.slice(2);
if (!candFile || !num) { console.error('usage: node scripts/make-batch-from-candidates.mjs <candidates.json> <batch number>'); process.exit(1); }
const target = `data/firms-batch-${num}.json`;
const existing = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : [];   // run again after more candidates are found: what is there (with its logo) is kept
const have = new Set(existing.map((f) => f.slug));

// the Find page's regions: a city goes to the region of the big city next to it (or the one on data/new-city-hubs.json)
const REGION = {
  AB: { Calgary: 'ab-calgary', Airdrie: 'ab-calgary', Cochrane: 'ab-calgary', Okotoks: 'ab-calgary', Strathmore: 'ab-calgary', 'High River': 'ab-calgary', Canmore: 'ab-calgary', Banff: 'ab-calgary', Chestermere: 'ab-calgary',
    Edmonton: 'ab-edmonton', 'Sherwood Park': 'ab-edmonton', 'St. Albert': 'ab-edmonton', 'Spruce Grove': 'ab-edmonton', 'Stony Plain': 'ab-edmonton', Leduc: 'ab-edmonton', 'Fort Saskatchewan': 'ab-edmonton', Beaumont: 'ab-edmonton', Camrose: 'ab-central',
    'Red Deer': 'ab-central', Lacombe: 'ab-central', 'Sylvan Lake': 'ab-central', Lloydminster: 'ab-central', Wetaskiwin: 'ab-central', 'Drayton Valley': 'ab-central',
    Lethbridge: 'ab-south', 'Medicine Hat': 'ab-south', Taber: 'ab-south', Brooks: 'ab-south', 'Grande Prairie': 'ab-peace', 'Peace River': 'ab-peace' },
  BC: { Vancouver: 'bc-vancouver', Burnaby: 'bc-burnaby', Coquitlam: 'bc-burnaby', 'Port Coquitlam': 'bc-burnaby', 'Port Moody': 'bc-burnaby', 'New Westminster': 'bc-burnaby', Richmond: 'bc-richmond', Delta: 'bc-fraser',
    Surrey: 'bc-fraser', 'White Rock': 'bc-fraser', Langley: 'bc-fraser', Abbotsford: 'bc-fraser', Chilliwack: 'bc-fraser', Mission: 'bc-fraser', 'Maple Ridge': 'bc-fraser', 'North Vancouver': 'bc-northshore', 'West Vancouver': 'bc-northshore',
    Squamish: 'bc-northshore', Kelowna: 'bc-okanagan', 'West Kelowna': 'bc-okanagan', Vernon: 'bc-okanagan', Penticton: 'bc-okanagan', Summerland: 'bc-okanagan', Kamloops: 'bc-thompson', 'Salmon Arm': 'bc-thompson', 'Prince George': 'bc-north',
    Victoria: 'bc-victoria', Langford: 'bc-victoria', Colwood: 'bc-victoria', Saanich: 'bc-victoria', 'Oak Bay': 'bc-victoria', Sidney: 'bc-victoria', Sooke: 'bc-victoria', Nanaimo: 'bc-island', Courtenay: 'bc-island', Comox: 'bc-island',
    'Campbell River': 'bc-island', Duncan: 'bc-island', Parksville: 'bc-island', 'Qualicum Beach': 'bc-island', 'Port Alberni': 'bc-island' },
  MB: { Winnipeg: 'mb-winnipeg', 'Oak Bluff': 'mb-winnipeg', Headingley: 'mb-winnipeg', Niverville: 'mb-winnipeg', Brandon: 'mb-brandon' },
};
const provName = { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba' };
const cands = JSON.parse(readFileSync(candFile, 'utf8'));
const batch = [...existing], skipped = [];
for (const c of cands) {
  if (have.has(c.slug)) continue;
  const region = (REGION[c.province] || {})[c.city];
  if (!region) { skipped.push(`${c.name} (${c.city}, ${c.province}): no region for this city yet`); continue; }
  const q = encodeURIComponent;
  batch.push({
    name: c.name, city: c.city, featured: false, tags: [], caseTypes: [], region, province: c.province, lat: c.lat, lng: c.lng, address: c.address, phone: c.phone, rating: c.rating, count: c.count, slug: c.slug,
    mapsUrl: `https://www.google.com/maps/search/${q(`${c.name} ${c.city} ${provName[c.province]}`).replace(/%20/g, '+')}`,
    dirUrl: `https://www.google.com/maps/dir/?api=1&destination=${q(c.address)}`, website: c.website,
    blurb: `Law firm in ${c.city}. Rated ${Number(c.rating).toFixed(1)} from ${c.count} Google reviews.`,
    about: `${c.name} is a law firm based in ${c.city}, ${provName[c.province]}. The firm serves clients in ${c.city}, ${provName[c.province]}.\n\nIf you need legal advice, you can contact ${c.name} in ${c.city} to talk through your situation and what to do next. You can send a consultation request from this page.`,
  });
}
writeFileSync(target, JSON.stringify(batch, null, 1) + '\n');
console.log(`${batch.length} firms in ${target} (${batch.length - existing.length} new)`);
for (const s of skipped) console.log('  skipped:', s);
