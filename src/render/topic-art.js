// The drawings on the case topic pages, one per topic that has one (`parts.art` in data/topics/<id>.json). Plain line drawings in the site's colours; the numbered buttons over them are
// placed by topic-page.js from each part's x and y (percent of the drawing).
const wheel = (x, r = 27) => `<circle cx="${x}" cy="209" r="${r}" fill="#3a3a3a"/><circle cx="${x}" cy="209" r="${r - 11}" fill="#ffffff"/><circle cx="${x}" cy="209" r="${r - 20}" fill="#c9a050"/>`;
const crate = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#f7f1e0" stroke="#e2bd6a" stroke-width="2"/><path d="M${x + 6} ${y + h / 2}h${w - 12}" stroke="#e2bd6a" stroke-width="2"/>`;
export const ART = {
  truck: '<svg viewBox="0 0 640 260" role="img" aria-label="Drawing of a transport truck: a cab pulling a loaded trailer"><path d="M8 238h624" stroke="#e6d4a4" stroke-width="3" stroke-linecap="round"/>' +
    '<rect x="16" y="34" width="404" height="150" rx="8" fill="#ffffff" stroke="#2a2a2a" stroke-width="3.5"/>' +
    '<rect x="132" y="56" width="226" height="114" rx="6" fill="#fffdf8" stroke="#c9a050" stroke-width="2" stroke-dasharray="6 6"/>' +
    crate(146, 122, 56, 42) + crate(208, 122, 66, 42) + crate(280, 122, 64, 42) + crate(160, 78, 52, 38) + crate(290, 84, 48, 32) +
    '<path d="M16 184h404v10H16z" fill="#2a2a2a"/><path d="M322 194v30M336 194v30M314 226h30" stroke="#8c8c8c" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M396 190h206v14H396z" fill="#3a3a3a"/>' +
    '<path d="M438 190V60q0-16 16-16h62q13 0 19 12l25 54 42 9q16 4 16 20v51z" fill="#c9a050" stroke="#2a2a2a" stroke-width="3.5" stroke-linejoin="round"/>' +
    '<path d="M508 64h14q5 0 7 5l18 41h-39z" fill="#ffffff" stroke="#2a2a2a" stroke-width="3"/>' +
    '<path d="M500 60v118" stroke="#2a2a2a" stroke-width="2.5"/><path d="M510 130h12" stroke="#2a2a2a" stroke-width="3.5" stroke-linecap="round"/>' +
    '<rect x="427" y="30" width="7" height="150" rx="3.5" fill="#bdbdbd"/><rect x="606" y="146" width="12" height="18" rx="4" fill="#ffffff" stroke="#2a2a2a" stroke-width="2.5"/>' +
    wheel(82) + wheel(142) + wheel(440) + wheel(498) + wheel(580) + '</svg>',
};
