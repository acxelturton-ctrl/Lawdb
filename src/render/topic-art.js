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

// small parts the other drawings share
const G = '#c9a050', K = '#2a2a2a', L = '#e6d4a4', C = '#f7f1e0', W = '#ffffff', M = '#8c8c8c';
const box = (x, y, w, h, r = 4, fill = W, st = K, sw = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${st}" stroke-width="${sw}"/>`;
const line = (d, st = K, sw = 3) => `<path d="${d}" fill="none" stroke="${st}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
const text = (x, y, n, w = 70, gap = 16) => Array.from({ length: n }, (_, i) => line(`M${x} ${y + i * gap}h${i === n - 1 ? Math.round(w * 0.6) : w}`, L, 5)).join('');
const svg = (h, label, body) => `<svg viewBox="0 0 640 ${h}" role="img" aria-label="${label}">${body}</svg>`;
// a car from above, nose to the right, centred on 0,0
const carTop = (x, y, turn, fill) => `<g transform="translate(${x} ${y}) rotate(${turn})">${box(-82, -37, 164, 74, 22, fill, K, 3.5)}<path d="M26 -28q17 28 0 56l-20 -6v-44z" fill="${W}" stroke="${K}" stroke-width="2.5"/><path d="M-50 -26l16 6v40l-16 6q-7 -26 0 -52z" fill="${W}" stroke="${K}" stroke-width="2.5"/>${line('M-28 -31h28M-28 31h28', K, 2.5)}<path d="M74 -27h6M74 27h6" stroke="${W}" stroke-width="7" stroke-linecap="round"/></g>`;

ART.crash = svg(360, 'Drawing of a crash at an intersection, seen from above', `<path d="M0 118h640v144H0z" fill="${C}"/><path d="M372 0h136v360H372z" fill="${C}"/>` +
  line('M0 118h372V0M508 0v118h132M0 262h372v98M508 360v-98h132', L) + `<path d="M8 190h330M542 190h90" stroke="${G}" stroke-width="3" stroke-dasharray="18 14"/><path d="M440 6v70M440 300v54" stroke="${G}" stroke-width="3" stroke-dasharray="18 14"/>` +
  `<path d="M30 168q-10 -26 20 -32 26 -12 50 2 26 6 18 30 -6 18 -40 14 -34 6 -48 -14z" fill="#bdbdbd" stroke="${M}" stroke-width="2.5"/>` +
  line('M478 92q-4 -34 8 -84M456 96q-6 -40 4 -88', '#3a3a3a', 5) + carTop(208, 226, 0, G) + carTop(424, 236, -68, '#5f5f5f') +
  `<g transform="translate(560 154)">${box(-62, -33, 126, 66, 8, W, K, 3.5)}<path d="M-62 -33h30v66h-30q-10 0 -10 -12v-42q0 -12 10 -12z" fill="${G}" stroke="${K}" stroke-width="3.5"/><path d="M-54 -22h9v44h-9z" fill="${W}" stroke="${K}" stroke-width="2"/></g>` +
  line('M316 206l-14 -18M322 196v-20M334 204l14 -16', G, 5));

ART.street = svg(310, 'Drawing of a winter street: an apartment building, a house, a store and a snow plow', line('M6 252h628', L) + `<path d="M0 254h640v24H0z" fill="${C}"/>` + line('M6 279h628', L) +
  box(18, 34, 138, 218, 4) + [56, 94, 132].map((y) => [36, 74, 112].map((x) => box(x, y, 24, 22, 2, '#fffdf8', G, 2)).join('')).join('') + box(62, 186, 50, 66, 2, C) + line('M87 186v66', K, 2.5) +
  `<path d="M170 148l56 -50 56 50" fill="${W}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` + box(180, 148, 92, 104, 2) + box(194, 200, 26, 52, 2, G) + box(234, 168, 24, 24, 2, '#fffdf8', G, 2) +
  box(300, 84, 186, 168, 4) + `<path d="M292 84h202l8 34H284z" fill="${G}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` + line('M333 86l-6 30M373 86l-2 30M413 86l2 30M453 86l6 30', K, 2.5) + box(312, 142, 54, 110, 2, C) + line('M355 196v12', K) + box(382, 142, 92, 70, 2, '#fffdf8', G, 2) +
  line('M396 212v-26h14v26M444 212v-34h14v34', G, 2.5) +
  box(556, 168, 70, 62, 6, G) + `<path d="M566 178h32v24h-32z" fill="${W}" stroke="${K}" stroke-width="2.5"/>` + box(538, 204, 92, 34, 4, '#5f5f5f') + `<path d="M530 190q-22 24 -6 62l12 -2q-10 -32 6 -56z" fill="${W}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` +
  [558, 608].map((x) => `<circle cx="${x}" cy="242" r="15" fill="#3a3a3a"/><circle cx="${x}" cy="242" r="6" fill="${W}"/>`).join('') +
  `<g transform="translate(-62 0)"><path d="M168 270q24 -14 62 -10 44 -10 74 6 22 10 -10 16 -60 8 -108 2 -34 -4 -18 -14z" fill="${W}" stroke="#bdbdbd" stroke-width="3"/>` + line('M204 272h26M252 266h22', '#bdbdbd') + '</g>' +
  [[40, 18], [196, 50], [270, 26], [356, 44], [520, 62], [600, 30], [548, 118], [160, 16]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${L}"/>`).join(''));

const stop = (x, y) => `<circle cx="${x}" cy="${y}" r="9" fill="${W}" stroke="${G}" stroke-width="4"/>`;
ART.fork = svg(330, 'Drawing of a road that splits in two: one way is your licence, the other is the criminal charge', `<path d="M0 165h120q50 0 80 -40t76 -40h364M120 165q50 0 80 40t76 40h364" fill="none" stroke="${C}" stroke-width="66"/>` +
  `<path d="M8 165h112q50 0 80 -40t76 -40h356M120 165q50 0 80 40t76 40h356" fill="none" stroke="${G}" stroke-width="3" stroke-dasharray="16 13"/>` +
  `<text x="274" y="36" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="700" fill="${K}">Your licence</text><text x="274" y="316" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="700" fill="${K}">The criminal charge</text>` +
  stop(300, 85) + stop(480, 85) + stop(300, 245) + stop(440, 245) + stop(580, 245) + `<g transform="translate(70 165) scale(.72)">${carTop(0, 0, 0, G)}</g>` +
  line('M606 62v46M606 62h26l-7 9 7 9h-26', K, 3));

ART.house = svg(372, 'Drawing of a house cut open to show its rooms', `<path d="M320 12L44 138h552z" fill="${W}" stroke="${K}" stroke-width="4" stroke-linejoin="round"/>` + box(82, 138, 476, 216, 2, W, K, 4) + line('M82 246h476M320 138v216', K, 3) + line('M10 356h620', L) +
  // attic: a box of statements and a filing drawer
  box(232, 106, 62, 30, 2, C, G, 2.5) + line('M232 116h62', G, 2.5) + box(408, 84, 54, 52, 3, C, G, 2.5) + line('M408 110h54M428 97h14M428 123h14', G, 2.5) +
  // the kids' room: a bunk bed
  line('M100 160v82M196 160v82M100 184h96M100 222h96', G, 4) + box(106, 172, 30, 12, 5, C, G, 2) + box(106, 210, 30, 12, 5, C, G, 2) + `<circle cx="292" cy="230" r="11" fill="${G}"/>` +
  // the spare room: a sofa bed and a suitcase
  `<path d="M334 242v-30q0 -10 10 -10h86q10 0 10 10v30z" fill="${C}" stroke="${G}" stroke-width="3"/>` + line('M334 222h106', G) + box(504, 206, 38, 36, 4, G) + line('M515 206v-9h16v9', K, 3) +
  // the front room: door, lamp, sofa
  box(98, 278, 46, 76, 2, G) + `<circle cx="134" cy="318" r="3.5" fill="${K}"/>` + `<path d="M232 352v-26q0 -10 10 -10h58q10 0 10 10v26z" fill="${C}" stroke="${G}" stroke-width="3"/>` +
  // the kitchen: a table with bills on it
  line('M344 316h118M356 316v36M450 316v36', K, 4) + `<path d="M356 314l8 -18 30 6 -4 12zM404 314v-16h32v16z" fill="${W}" stroke="${G}" stroke-width="2.5"/>` + box(506, 268, 40, 84, 3, C, G, 3) + line('M506 300h40M514 284v8M514 310v10', G, 2.5) +
  box(450, 30, 26, 52, 1, W, K, 3.5));

const page = (x, y, w, h, turn, head) => `<g transform="rotate(${turn} ${x + w / 2} ${y + h / 2})">${box(x, y, w, h, 4, W, K, 3.5)}${head}${text(x + 16, y + h - 62, 3, w - 32)}</g>`;
ART.desk = svg(340, 'Drawing of a desk from above: a letter, a release, a contract, a benefits card, a pay envelope and a laptop', `<rect x="4" y="4" width="632" height="332" rx="22" fill="${C}" stroke="${L}" stroke-width="3"/>` +
  page(28, 26, 140, 178, -4, line('M44 52h64', G, 7)) + page(196, 34, 140, 178, 3, line('M212 60h80', G, 7) + line('M214 150q10 -16 18 0t18 0 18 0', K, 3)) +
  `<path d="M364 44h46l10 14h72v140H364z" fill="${G}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` + text(380, 160, 2, 90) +
  box(512, 34, 108, 74, 6, '#3a3a3a') + box(520, 42, 92, 58, 2, W, K, 2) + `<path d="M500 110h130l-7 16H507z" fill="#bdbdbd" stroke="${K}" stroke-width="3"/>` + box(584, 150, 36, 66, 7, W) + line('M598 206h8', K, 3) +
  box(40, 232, 146, 82, 4, W) + line('M42 236l71 44 71 -44', G, 3) + box(372, 226, 130, 82, 9, W) + `<path d="M373 243h128v14H373z" fill="${G}"/>` + line('M388 280h54M388 293h32', L, 5) +
  `<circle cx="276" cy="276" r="32" fill="${W}" stroke="${K}" stroke-width="3.5"/><circle cx="276" cy="276" r="21" fill="${G}"/><path d="M307 266q20 -2 18 12 -2 12 -20 10" fill="none" stroke="${K}" stroke-width="3.5"/>` +
  `<path d="M566 306l-14 -58h56l-14 58z" fill="${W}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` + line('M580 248q-4 -26 -22 -30M580 248q0 -24 20 -26', G, 5));

ART.letter = svg(420, 'Drawing of a refusal letter with its notes, a passport and a copy of the application', `<g transform="rotate(4 420 210)">${box(290, 34, 236, 340, 4, C, G, 3)}${text(446, 240, 6, 62)}</g>` + box(168, 14, 274, 386, 5, W, K, 3.5) +
  `<path d="M192 42h26v18h-26z" fill="${G}"/>` + line('M230 46h44M230 58h28', M, 4) + line('M356 92h62', K, 5) + text(192, 124, 3, 226, 18) +
  [186, 218, 250].map((y, i) => box(192, y, 20, 20, 3, W, K, 2.5) + text(226, y + 10, 1, 250)).join('') + line('M196 228l5 6 10 -13', G, 5) + text(192, 300, 3, 226, 18) + line('M192 372q12 -22 22 0t22 -2 24 0', K, 3) +
  box(482, 268, 138, 108, 8, G, K, 3.5) + `<circle cx="551" cy="312" r="20" fill="none" stroke="${W}" stroke-width="3.5"/>` + line('M531 312h40M551 292q-14 20 0 40M551 292q14 20 0 40M522 354h58', W, 3) +
  `<path d="M14 262h44l9 13h74v112H14z" fill="${C}" stroke="${K}" stroke-width="3.5" stroke-linejoin="round"/>` + text(32, 346, 2, 84));
