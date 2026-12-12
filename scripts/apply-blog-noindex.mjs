// Keeps the thinnest older blog posts out of search results until they are rewritten as guides (data/blog-noindex.json): each listed page gets
// <meta name="robots" content="noindex,follow"> (and loses the AdSense lines, as every noindex page does), and its address is taken out of sitemap.xml. The pages still open, stay on /blog, and pass their links on.
//   node scripts/apply-blog-noindex.mjs          writes the pages and the sitemap
//   node scripts/apply-blog-noindex.mjs --check  fails if a listed page is still indexable or still in the sitemap (part of npm run check)
import { readFileSync, writeFileSync } from 'node:fs';
import { ADSENSE_HEAD } from '../src/lib/adsense.js';

const CHECK = process.argv.includes('--check');
const LIST = JSON.parse(readFileSync('data/blog-noindex.json', 'utf8')).posts;
const TAG = '<meta name="robots" content="noindex,follow">';

// a page that asks search engines to stay away does not carry the AdSense lines either (scripts/apply-adsense.mjs)
export function noindexed(html) {
  const bare = html.replace(ADSENSE_HEAD + '\n', '');
  if (/<meta name="robots" content="[^"]*">/.test(bare)) return bare.replace(/<meta name="robots" content="[^"]*">/, TAG);
  return bare.replace(/(<meta name="description" content="[^"]*">)/, `$1\n${TAG}`);
}

let sitemap = readFileSync('sitemap.xml', 'utf8');
const stale = [];
for (const { path } of LIST) {
  const file = `${path}.html`, html = readFileSync(file, 'utf8'), out = noindexed(html);
  if (out !== html) { stale.push(file); if (!CHECK) writeFileSync(file, out); }
  const block = new RegExp(`  <url>\\n    <loc>https://lawdb\\.ca/${path}</loc>[\\s\\S]*?</url>\\n`);
  if (block.test(sitemap)) { stale.push('sitemap.xml (' + path + ')'); sitemap = sitemap.replace(block, ''); }
}
if (!CHECK) writeFileSync('sitemap.xml', sitemap);
if (CHECK) {
  if (stale.length) { console.error('still indexable or in the sitemap: ' + stale.join(', ') + '\nrun: node scripts/apply-blog-noindex.mjs'); process.exit(1); }
  console.log(`blog noindex: ${LIST.length} thin posts are out of search results and out of the sitemap`);
} else console.log(stale.length ? `changed ${stale.length} thing(s)` : 'nothing to change');
