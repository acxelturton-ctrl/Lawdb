// Tagging a lawyer in a firm's description (src/lib/lawyer-tags.js): @bo-chan becomes the lawyer's name, linked to their page when they have one.
//   node --no-warnings scripts/test-lawyer-tags.mjs
import { readFileSync } from 'node:fs';
import { linkTags, TAG } from '../src/lib/lawyer-tags.js';
import { renderFirmPage } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- the resolver
const L = [{ slug: 'bo-chan', addr: 'bochan', name: 'Bo Chan', hasPage: true }, { slug: 'cy-diaz', addr: 'cydiaz', name: 'Cy Diaz', hasPage: false }];
ok(linkTags('Led by @bo-chan.', L, { html: true, esc }) === 'Led by <a href="/bochan">Bo Chan</a>.', 'a lawyer with a page: the name, linked to their address, and the full stop after it stays');
ok(linkTags('With @cy-diaz.', L, { html: true, esc }) === 'With Cy Diaz.', 'a lawyer with no page of their own: the name, as plain text');
ok(linkTags('And @pat-q-smith.', L, { html: true, esc }) === 'And Pat Q Smith.' && linkTags('And @pat-q-smith.', L) === 'And Pat Q Smith.', 'a tag that matches nobody: the words as plain text, never a stray @ or a link');
ok(linkTags('@bo-chan and @BoChan and @bochan', L) === 'Bo Chan and Bo Chan and Bo Chan', 'the tag is the slug, the page address or the slug without dashes, in any case');
ok(linkTags('Write to bo@firm.example or @ nobody, call @1 ', L) === 'Write to bo@firm.example or @ nobody, call @1 ', 'an e-mail address, a lone @ and a one-character tag are left alone');
ok(linkTags('(@bo-chan) "@cy-diaz"', L, { html: true, esc }) === '(<a href="/bochan">Bo Chan</a>) &quot;Cy Diaz&quot;', 'a tag may follow an opening bracket or quote');
ok(linkTags('<b>x</b> & @bo-chan', L, { html: true, esc }) === '&lt;b&gt;x&lt;/b&gt; &amp; <a href="/bochan">Bo Chan</a>', 'the rest of the text is escaped, so nothing typed in the box becomes markup');
ok(TAG.global && linkTags('', L) === '' && linkTags(null, L) === '', 'no text, no problem');

// ---- on the profile
const firm = (extra = {}) => ({ slug: 'firm-x', name: 'Firm X', city: 'Calgary', province: 'AB', website: 'https://firm.example', featured: true,
  lawyers: [{ name: 'Bo Chan', slug: 'bo-chan', title: 'Associate', languages: ['French'], featured: true, confirmed: true }, { name: 'Cy Diaz', slug: 'cy-diaz', title: 'Associate', confirmed: true }],
  about: 'Firm X acts for families in Calgary and the surrounding area. Led by @bo-chan, with @cy-diaz and @unknown-person. Write to bo@firm.example.\n\nSecond paragraph about @bo-chan.', ...extra });
const page = renderFirmPage({ firm: firm() });
const article = (page.match(/<div class="article">([\s\S]*?)<\/div>/) || [])[1] || '';
ok(article.includes('Led by <a href="/bochan">Bo Chan</a>, with Cy Diaz and Unknown Person. Write to bo@firm.example.') && (article.match(/<a href="\/bochan">Bo Chan<\/a>/g) || []).length === 2 && !/@(bo-chan|cy-diaz|unknown)/.test(article) && article.includes('<br><br>'), "the firm's description shows the lawyer's name as a link to their page (twice when tagged twice), the others as plain names, and no tag is left on the page");
ok(/<meta name="description" content="Firm X acts for families in Calgary and the surrounding area\.">/.test(page) && !/<meta name="description" content="[^"]*@/.test(page), 'the search description is plain text (the first sentence, no tag)');
ok(/"description": "Firm X acts for families in Calgary and the surrounding area\. Led by Bo Chan, with Cy Diaz and Unknown Person\./.test(page), "the structured data has the plain names, not the tags");
const off = renderFirmPage({ firm: firm({ lawyersOff: true }) });
ok(/Led by Bo Chan, with Cy Diaz and Unknown Person/.test(off) && !/<a href="\/bochan">/.test((off.match(/<div class="article">([\s\S]*?)<\/div>/) || [])[1] || ''), 'when the firm hides its lawyers, the names show as plain text and nothing links to a page that is not there');
const one = renderFirmPage({ firm: firm({ lawyers: [firm().lawyers[0]] }) });
ok(!/<a href="\/bochan">/.test((one.match(/<div class="article">([\s\S]*?)<\/div>/) || [])[1] || '') && /Led by Bo Chan/.test(one), 'a firm with one lawyer and no Lawyers page yet (not verified) shows the name without a link');

// ---- the editor
const editor = readFileSync('admin/profile-editor.js', 'utf8');
ok(/Tag a lawyer with @ and their name in lowercase with dashes, for example @peace-penzi/.test(editor) && /\$\{base\}\/lawyers/.test(editor) && /setRangeText\(`\$\{lead\}@\$\{l\.slug\}`/.test(editor), 'the profile editor explains the tag and puts the buttons for this firm\'s lawyers under the description box');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nlawyer tag checks passed');
