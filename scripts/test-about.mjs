// The About page (about.html): what a reader, and Google's reviewers, need to see on a page about the person behind a site, and what must
// never be on it. Plain reads of the files; nothing is started.
//   node --no-warnings scripts/test-about.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';

let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failed++;
};

const page = readFileSync('about.html', 'utf8');
const text = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const main = page.slice(page.indexOf('<div class="wrap3">'), page.indexOf('<footer'));
const words = text(main);

// ---- head
const title = (page.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
const desc = (page.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
ok(/Acxel Turton/.test(title) && /LawDB\.ca$/.test(title) && title.length <= 70, 'the title names the founder and the site, and fits in a search result');
ok(desc.length >= 80 && desc.length <= 170, 'a description of the right length');
ok(/<link rel="canonical" href="https:\/\/lawdb\.ca\/about">/.test(page) && /<meta property="og:url" content="https:\/\/lawdb\.ca\/about">/.test(page), 'its own canonical and social address');
ok((page.match(/<h1\b/g) || []).length === 1, 'one main heading');

// ---- structured data: an About page about a person, at city level only
const ld = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
ok(ld['@type'] === 'AboutPage' && ld.mainEntity?.['@type'] === 'Person' && ld.mainEntity.name === 'Acxel Turton' && ld.mainEntity.jobTitle === 'Founder', 'structured data: an About page whose subject is its founder');
ok(ld.mainEntity.address?.addressLocality === 'Toronto' && !('telephone' in ld.mainEntity) && !ld.mainEntity.address.streetAddress, 'structured data gives the city only: no phone, no street address');

// ---- the photo
const IMG = 'images/acxel-turton-2.jpg';
ok(existsSync(IMG), 'the photo file is there');
const buf = existsSync(IMG) ? readFileSync(IMG) : Buffer.alloc(0);
ok(buf[0] === 0xff && buf[1] === 0xd8, 'it is a JPEG');
ok(buf.length > 5000 && buf.length <= 150 * 1024, 'it is a web size (under 150 KB)');
// A phone photo carries the time, the camera and often the GPS position. None of that may ship: look for the EXIF and XMP/ICC-less markers.
let hasExif = false, w = 0, h = 0;
for (let i = 2; i + 4 < buf.length;) {
  if (buf[i] !== 0xff) break;
  const marker = buf[i + 1], len = buf.readUInt16BE(i + 2);
  if (marker === 0xe1) hasExif = true;                       // APP1: EXIF or XMP
  if (marker >= 0xc0 && marker <= 0xc3) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; }
  i += 2 + len;
}
ok(!hasExif && !buf.includes(Buffer.from('http://ns.adobe.com/xap')), 'it carries no hidden camera, time or location data');
const tag = (page.match(/<img class="ab-photo"[^>]*>/) || [''])[0];
ok(/src="\/images\/acxel-turton-2\.jpg"/.test(tag) && new RegExp(`width="${w}" height="${h}"`).test(tag), "the page's size attributes match the file (no jump while it loads)");
ok(/alt="Acxel Turton[^"]{5,}"/.test(tag), 'it has a real description for screen readers');

// ---- what the page says
ok(/Acxel Turton/.test(words) && /Founder/.test(words) && /Toronto, Ontario/.test(words), 'the name, the role and the city are on the page');
ok(/not a law firm/.test(words) && /does not give legal advice/.test(words) && /not affiliated/.test(words), 'it says LawDB is not a law firm, gives no legal advice and is not affiliated with listed firms');
ok(/Featured/.test(words) && /Lead Marketplace/.test(words) && /Advertising/.test(words) && /Paid placement is always labelled/.test(words), 'it says how the site earns money, paid placement and ads included');
ok(/Google's public business listings/.test(words) && /law society/.test(words), 'it says where the firms come from and that they are checked');
ok(/Every verified lawyer is checked through the provincial law society, and I check the licence number/.test(words), 'it says every verified lawyer is checked through the law society, licence number included');
ok(!/\bAxel\b/.test(page) && (words.match(/Acxel/g) || []).length >= 2, "the owner's name is spelled Acxel everywhere");
ok(!/do not decide which firms/.test(words) && /LawDB may show ads, such as Google AdSense\./.test(words), 'it says LawDB may show ads and makes no promise about ads and the order of firms');
ok(/within 24 hours/.test(words) && /info@lawdb\.ca/.test(words), 'a way to reach the owner and when to expect a reply');
ok(/work in traffic control for Jackson Trademark Services, in Keswick, Ontario/.test(words) && !/based in Ontario/.test(words), "the owner's day job is named, with its town, in one short line");
// The owner tells the story in the first person ("I"): no he, she or his about the owner anywhere on the page.
ok((words.match(/\bI\b|\bI'm\b|\bI've\b/g) || []).length >= 15 && /\bI started LawDB\b/.test(words) && /\bI grew up in Belize\b/.test(words), 'the story is told in the first person');
ok(!/\b(he|him|his|himself|she|her|hers|herself)\b/i.test(words), 'and uses no he or she for the owner');

// ---- the owner's LinkedIn: the plain profile address, no share-tracking parts, named in the structured data too
ok(/<a href="https:\/\/www\.linkedin\.com\/in\/lawdb" target="_blank" rel="me noopener">LinkedIn<\/a>/.test(main) && !/utm_|\?trk=|share_via/.test(page), 'a link to the owner\'s LinkedIn, without the tracking parts a share link carries');
ok(/<a href="https:\/\/x\.com\/lawdbca" target="_blank" rel="me noopener">X<\/a>/.test(main), 'a link to the owner\'s X profile');
ok(JSON.stringify(ld.mainEntity.sameAs) === JSON.stringify(['https://www.linkedin.com/in/lawdb', 'https://x.com/lawdbca']), 'structured data names the same two profiles');

// ---- what must never be on it
ok(!/\b\d{3}[-. )]+\d{3}[-. ]\d{4}\b/.test(words) && !/tel:/.test(main), 'no phone number');
ok(!/\b\d{1,5}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:Lane|Road|Street|Avenue|Drive|Court|Crescent|Boulevard|Way|Place|Rd|St|Ave|Dr)\b/.test(words), 'no street address');
ok(!/<form\b/.test(main), 'no form on a page about a person');

// ---- links
const links = [...main.matchAll(/href="([^"#?]+)/g)].map((m) => m[1]).filter((l) => !/^https?:/.test(l)); // on-site pages and the email address; LinkedIn is checked above
const exists = (href) => href.startsWith('mailto:') || (href === '/' ? existsSync('index.html') : existsSync(href.slice(1) + '.html') || existsSync(href.slice(1)));
ok(links.length >= 5 && links.every(exists), `every link on the page leads somewhere (${links.length} checked)`);
ok(['/contact', '/privacy-policy', '/terms', '/how-it-works'].every((l) => links.includes(l)), 'it links to Contact, Privacy, Terms and How LawDB works');

// ---- the rest of the site
ok(/<loc>https:\/\/lawdb\.ca\/about<\/loc>/.test(readFileSync('sitemap.xml', 'utf8')), 'it is in the sitemap');
ok(/<li><a href="\/about">About Us<\/a><\/li><li><a href="\/contact">Contact Us<\/a><\/li>/.test(readFileSync('index.html', 'utf8')) && /<li><a href="\/about">About Us<\/a>/.test(readFileSync('src/render/firm-chunks.generated.js', 'utf8').replace(/\\"/g, '"')), "the footer links to it from the home page and from the pages the Worker builds");
const { RESERVED } = await import('../src/lib/firm-handle.js');
ok(RESERVED.has('about'), 'no firm can take the address /about');
// the hamburger menu: About Us is in it, on the home page, in the template of the case pages and in the pages the Worker builds
const inDrawer = (html) => (html.match(/<nav class="menu-drawer"[\s\S]*?<\/nav>/) || [''])[0];
const menuHasAbout = (html) => /<a href="\/about">About Us<\/a>/.test(inDrawer(html));
ok(menuHasAbout(readFileSync('index.html', 'utf8')) && menuHasAbout(readFileSync('scripts/case-page.shell.html', 'utf8')) && menuHasAbout(readFileSync('src/render/firm-chunks.generated.js', 'utf8').replace(/\\n/g, '\n').replace(/\\"/g, '"')), 'the hamburger menu links to it, on the home page and on the pages the Worker builds');

if (failed) { console.error(`\n${failed} FAILED`); process.exit(1); }
console.log('\nAbout page: all checks passed');
