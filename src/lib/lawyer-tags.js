// Tagging a lawyer in a firm's description (the owner's order, 12 December 2026): write @peace-penzi (the lawyer's name in lowercase with dashes, the address the editor shows) in the
// firm's "About the firm" text, and the profile shows the lawyer's name as a link to their own page. The stored text keeps the tag; only the page changes it.
//   - a lawyer with a page of their own: the name, linked to /<their address>;
//   - a lawyer who is listed but has no page (or whose Lawyers page is not shown): the name, as plain text;
//   - a tag that matches nobody: the words, as plain text (never a stray "@" or a link to a guess).
// A tag starts at the beginning of the text or after a space or an opening bracket or quote, so an e-mail address (name@firm.ca) is never read as one.
export const TAG = /(^|[\s("“])@([a-z0-9][a-z0-9-]{1,60})(?![a-z0-9@-])/gi;

const humanize = (tag) => tag.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

// raw: the stored text. lawyers: [{ slug, addr, name, hasPage }]. With { html: true, esc } the result is HTML (the plain parts escaped, links added); without, plain text.
export function linkTags(raw, lawyers = [], { html = false, esc = (s) => s } = {}) {
  const text = String(raw || '');
  const find = (tag) => lawyers.find((l) => [l.slug, l.addr, String(l.slug || '').replace(/-/g, '')].some((k) => k && k.toLowerCase() === tag));
  let out = '', last = 0;
  for (const m of text.matchAll(TAG)) {
    const start = m.index + m[1].length;
    const tag = m[2].toLowerCase();
    const l = find(tag);
    const name = l ? l.name : humanize(tag);
    out += (html ? esc(text.slice(last, start)) : text.slice(last, start));
    out += html ? (l && l.hasPage && l.addr ? `<a href="/${esc(l.addr)}">${esc(name)}</a>` : esc(name)) : name;
    last = start + 1 + m[2].length;
  }
  return out + (html ? esc(text.slice(last)) : text.slice(last));
}
