// Best-effort address lookup for owner-submitted listings (OpenStreetMap Nominatim, free, no key).
// Returns { lat, lng } inside Canada, or null. Never throws: when it fails the admin enters the
// coordinates while approving. Skipped in local development so tests never depend on the internet.
const HEADERS = { 'user-agent': 'LawDB.ca listing verification (info@lawdb.ca)', accept: 'application/json' };
const inCanadaBox = (lat, lng) => lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52;

// The street line of an address, the way a map knows it: no suite, unit or floor, no building name, no postal code or province after it.
//   "280 Metcalfe St Ste 200"                                   -> "280 Metcalfe St"
//   "370 King Street West, Suite #805"                          -> "370 King Street West"
//   "Mississauga Law Chambers, 201 City Centre Drive, Suite 200" -> "201 City Centre Drive"
//   "11-1155 North Service Road West, Oakville, ON L6M 3E3"     -> "1155 North Service Road West"
// A map cannot find "Ste 200", so a listing with a suite number used to get no pin of its own (only the middle of its city, which hides the map). '' when there is no street number.
export function streetOf(address) {
  let a = String(address || '').replace(/,?\s*Canada\s*$/i, '').trim();
  a = a.replace(/,\s*(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|NT|NU|YT)\b.*$/i, '');
  const unit = /[,\s]+(?:ste|suite|unit|bureau|floor|fl|apt)\.?\s*#?\s*[\w-]+\s*$/i;
  const parts = a.split(',').map((x) => x.trim()).filter(Boolean);
  const street = parts.find((x) => /^\d/.test(x));
  if (!street) return '';
  return street.replace(unit, '').replace(/^\d+\s*-\s*(?=\d)/, '').replace(/\s*#\s*[\w-]+$/, '').replace(unit, '').replace(/[.\s]+$/, '').trim();
}

async function ask(params) {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ca&addressdetails=1&${params}`, { headers: HEADERS, signal: AbortSignal.timeout(4000) });
  if (!res.ok) return null;
  return (await res.json())[0] || null;
}

export async function geocode(env, { address, city, province }) {
  if (env.DEV_ECHO_LINK === '1') return null;
  try {
    // 1. the street line on its own, with the city and province as separate fields: this finds the building. Only a hit with a house number counts as the exact address
    //    (a hit that is just the street would put the pin somewhere along it).
    const street = streetOf(address);
    if (street && city) {
      const hit = await ask(new URLSearchParams({ street, city, state: province || '', country: 'Canada' }).toString()).catch(() => null);
      const lat = Number(hit?.lat), lng = Number(hit?.lon);
      if (hit?.address?.house_number && inCanadaBox(lat, lng)) return { lat, lng };
    }
    // 2. the whole address as one line, as before (also used for a postal code or a town on its own)
    const q = [address, city, province, 'Canada'].filter(Boolean).join(', ');
    const hit = await ask(`q=${encodeURIComponent(q)}`);
    const lat = Number(hit?.lat), lng = Number(hit?.lon);
    return inCanadaBox(lat, lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}

// Rough middle of each province or territory: the last resort for a pin.
const PROVINCE_CENTRES = { AB: [53.55, -113.49], BC: [49.28, -123.12], MB: [49.9, -97.14], NB: [45.96, -66.64], NL: [47.56, -52.71], NS: [44.65, -63.58], NT: [62.45, -114.37], NU: [63.75, -68.52], ON: [43.65, -79.38], PE: [46.24, -63.13], QC: [46.81, -71.21], SK: [50.45, -104.62], YT: [60.72, -135.05] };
const inCanada = (lat, lng) => lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52;

// A map position for a listing, so nobody has to look up coordinates by hand: the exact address when it can be found, otherwise the middle of
// the city (the average of the firms already listed there, or a city lookup, or the province). `approx` says the pin is not the exact address.
// The postal code written in an address, if any: { full: 'M5C 2G3', area: 'M5C' }. Canadian codes look like A1A 1A1.
export function postalOf(text) {
  const m = String(text || '').toUpperCase().match(/\b([ABCEGHJ-NPRSTVXY]\d[A-Z])\s?(\d[A-Z]\d)\b/);
  return m ? { full: `${m[1]} ${m[2]}`, area: m[1] } : null;
}

export async function placeFor(env, { address, city, province }) {
  const exact = address ? await geocode(env, { address, city, province }) : null;
  if (exact) return { ...exact, approx: false };
  // The postal code alone: a full code is about one block (good enough for the map), the first three characters are a neighbourhood.
  const pc = postalOf(address);
  if (pc) {
    const block = await geocode(env, { address: pc.full, province });
    if (block) return { ...block, approx: false };
    const area = await geocode(env, { address: pc.area, province });
    if (area) return { ...area, approx: true };
  }
  try {
    const near = await env.DB.prepare("SELECT AVG(lat) AS lat, AVG(lng) AS lng, COUNT(*) AS n FROM firms WHERE status = 'live' AND city = ? AND province = ? AND lat IS NOT NULL AND lng IS NOT NULL").bind(city, province).first();
    if (near && near.n > 0 && inCanada(near.lat, near.lng)) return { lat: near.lat, lng: near.lng, approx: true };
  } catch { /* fall through */ }
  const town = await geocode(env, { city, province });
  if (town) return { ...town, approx: true };
  const c = PROVINCE_CENTRES[String(province).toUpperCase()];
  return c ? { lat: c[0], lng: c[1], approx: true } : null;
}
