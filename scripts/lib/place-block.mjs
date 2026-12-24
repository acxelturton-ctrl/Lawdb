// The top of every location page: province (/ontario), city (/ontario/toronto/) and a city's practice page (/ontario/toronto/family-lawyers). 24 December 2026, after MSPdatabase's
// location pages, which the owner sent as a picture: "redesign it to look like this so it doesn't take up much space and is easier for mobile users to scroll down to the news section".
// Title with the place in gold, how many firms, one browse button, a small map with a legend, firms to swipe, then the news. Everything the block shows is asked for by
// city-pages.js and place-map.js; what is written here is the frame, with its room kept so nothing jumps, and a link in the map's box that works when scripts are off.
import { esc, fmt, plural } from '../practice-pages-core.mjs';

const MAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4zM9 4v13M15 7v13"/></svg>', NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

// n firms; what: '' or 'personal injury'; place: 'Toronto, Ontario' (as HTML-safe text); browse: { href, text, n, one, many } or null; full: where the whole map is;
// app: the page has the whole search map on it (cities, Alberta, Manitoba), which a phone opens from "Full map"
export function placeBlock({ kind, code, city = '', type = '', n, what = '', place, browse, full, app = false }) {
  const kinds = `${what ? what + ' ' : ''}law`;
  return `<!--place--><div class="pl pl-${kind}${app ? ' pl-app' : ''} pl-wait" id="place"><div class="pl-top"><p class="pl-count">Listing <b>${fmt(n)} ${kinds} ${plural(n, 'firm', 'firms')}</b> in <strong>${place}</strong>.</p>` +
    (browse ? `<a class="pl-browse" href="${browse.href}">${MAP}<span>${browse.text}</span><b>${browse.n} ${plural(browse.n, browse.one, browse.many)}</b>${NEXT}</a>` : '') +
    `<div class="pl-map" id="plMap" data-prov="${code}"${city ? ` data-city="${esc(city)}"` : ''}${type ? ` data-type="${type}"` : ''}><a class="pl-open" href="${full}">Full map</a></div>` +
    `<p class="pl-legend"><i></i>${what ? what[0].toUpperCase() + what.slice(1) + ' firms' : 'Law firms'} in ${place}</p></div>` +
    '<section class="pl-cards"></section><section class="pl-news"></section>' + (kind === 'case' ? '' : '<section class="pl-rows" hidden></section>') + '</div><!--/place-->';
}
export const PLACE_RE = /\n?<!--place-->[\s\S]*?<!--\/place-->\n?/;
