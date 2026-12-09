// A firm's public address and username are its handle (lawdb.ca/<handle>), not its slug: the editor, the owner's screens, the emails and the welcome post must show the handle.
// The slug stays the page's internal id (the admin's address bar, the API). Old /firms/<slug> addresses keep working by redirect.
//   node --no-warnings scripts/test-firm-address.mjs
import { readFileSync } from 'node:fs';
import { verifiedEmail } from '../src/lib/email.js';
import { welcomePost } from '../src/lib/outreach.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
const editor = read('admin/profile-editor.js');

ok(/const handle = data\.handle \|\| slug;/.test(editor) && /text\('@' \+ handle, \{ readonly: true, 'aria-label': 'Username' \}\)/.test(editor) && /'The address of the page: lawdb\.ca\/' \+ handle/.test(editor), 'the Username field shows @handle and the address lawdb.ca/<handle>');
ok(/'@' \+ handle\)/.test(editor) && !/'@' \+ slug/.test(editor.replace(/'@' \+ handle/g, '')), 'the title of the editor shows @handle, and nothing in it shows @slug');
ok(!/lawdb\.ca\/firms\//.test(editor) && !/href: `\/firms\/\$\{slug\}`/.test(editor), 'no text or link in the editor builds the old lawdb.ca/firms/<slug> address');
ok(/Public address after the change: lawdb\.ca\/' \+ input\.value\.trim\(\)\.toLowerCase\(\)\.replace\(\/-\/g, ''\)/.test(editor), 'the address box says what the public address will be (the page id without its dashes) as you type');
for (const [file, re, what] of [['src/routes/admin.js', /SELECT rowid AS id, handle, data, hours, about, status, updated_at, enquiry_email FROM firms/, 'one firm for the admin'], ['src/routes/account.js', /SELECT rowid AS id, handle, data, hours, about, status, updated_at, enquiry_email FROM firms/, 'one firm for its owner'], ['src/routes/account.js', /f\.handle AS handle, m\.status/, 'the owner\'s list of firms'], ['src/routes/admin.js', /SELECT rowid AS id, slug, handle, name, city/, 'the admin\'s list of firms'], ['src/routes/social.js', /const cardOf = .*handle: r\.handle/, 'the firm cards in My network']]) ok(re.test(read(file)), `the ${what} carries the handle`);
ok(/href: `\/\$\{m\.handle \|\| m\.slug\}`/.test(read('account/account.js')) && /href: `\/\$\{m\.handle \|\| m\.slug\}`/.test(read('account/dashboard.js')) && /href: `\/\$\{f\.handle \|\| f\.slug\}`/.test(read('admin/admin.js')), 'View public page links on the owner\'s dashboard and the admin\'s list go to the handle address');

const v = verifiedEmail('https://lawdb.ca', { firmName: 'Hammerco Lawyers LLP', slug: 'hammerco-lawyers-llp-vancouver', handle: 'hammercolawyersllp' });
ok(v.text.includes('https://lawdb.ca/hammercolawyersllp') && !v.text.includes('/firms/') && v.html.includes('https://lawdb.ca/hammercolawyersllp'), 'the Verified email links the handle address');
ok(verifiedEmail('https://lawdb.ca', { firmName: 'A', slug: 'a-law' }).text.includes('https://lawdb.ca/a-law'), 'and a firm that has no handle yet keeps its slug address');
const post = welcomePost({ name: 'A Law', city: 'Surrey', province: 'BC', tags: [], slug: 'a-law-surrey', handle: 'alaw', origin: 'https://lawdb.ca' });
ok(post.endsWith('https://lawdb.ca/alaw') && welcomePost({ name: 'B Law', city: 'Surrey', province: 'BC', tags: [], slug: 'b-law-surrey', origin: 'https://lawdb.ca' }).endsWith('https://lawdb.ca/b-law-surrey'), 'the welcome post links the handle address (the slug when there is no handle)');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
