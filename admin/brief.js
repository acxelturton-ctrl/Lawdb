// The Concierge's brief (src/lib/intake.js), shown to the firm that unlocked an inquiry and to the admin: flags first, then the one-page brief the assistant wrote from the person's
// own answers, then the answers themselves. It says plainly that an AI wrote it and that it can be wrong. SECURITY: every value is put in with text nodes, never innerHTML.
import { h } from './ui.js';

const list = (title, items) => (items && items.length ? h('div', { class: 'bf-sec' }, h('b', null, title), h('ul', null, items.map((t) => h('li', null, t)))) : null);

// What a firm sees on the board BEFORE it unlocks: that the inquiry was prepared, how many answers, and a date or urgency flag (nothing about who the person is).
export function preparedBadges(l) {
  if (!l.prepared) return null;
  return h('div', { class: 'bf-pre' }, h('span', { class: 'badge featured' }, 'Prepared by the assistant'), h('span', { class: 'muted small' }, `${l.answers} ${l.answers === 1 ? 'answer' : 'answers'} collected`), (l.flags || []).map((t) => h('span', { class: 'bf-chip' }, t)));
}

export function briefBlock(it) {
  if (!it) return null;
  const b = it.brief;
  const answered = (it.transcript || []).filter((t) => t.answer).length;
  return h('section', { class: 'bf', 'aria-label': 'Brief prepared by the assistant' },
    h('div', { class: 'bf-head' }, h('b', null, 'Brief'), h('span', { class: 'bf-tag' }, b ? (b.source === 'ai' ? 'Prepared by LawDB’s assistant from the person’s own answers' : 'The person’s own answers, laid out') : 'The person has not finished the questions')),
    (it.flags || []).length ? h('ul', { class: 'bf-flags' }, it.flags.map((f) => h('li', { class: `bf-flag ${f.level}` }, f.text))) : null,
    b ? h('div', { class: 'bf-body' },
      h('p', { class: 'bf-headline' }, b.headline), h('p', null, b.situation),
      b.timeline && b.timeline.length ? h('div', { class: 'bf-sec' }, h('b', null, 'Timeline'), h('ul', null, b.timeline.map((t) => h('li', null, t.when ? h('span', { class: 'bf-when' }, t.when + ' ') : null, t.what)))) : null,
      b.parties && b.parties.length ? h('div', { class: 'bf-sec' }, h('b', null, 'Other people and organisations'), h('ul', null, b.parties.map((p) => h('li', null, p.role ? `${p.role}: ` : '', p.name)))) : null,
      b.goal ? h('div', { class: 'bf-sec' }, h('b', null, 'What they want'), h('p', null, b.goal)) : null,
      list('Papers they have', b.documents), list('Their questions', b.questions), list('Not said yet (ask on the first call)', b.missing)) : null,
    (it.transcript || []).length ? h('details', { class: 'bf-qa' }, h('summary', null, `Their answers (${answered} of ${it.transcript.length})`),
      h('dl', null, it.transcript.map((t) => [h('dt', null, t.question), h('dd', null, t.answer || 'Skipped')]))) : null,
    b ? h('p', { class: 'muted small bf-note' }, 'Written by an AI from what the person said. It can be wrong or incomplete, it is not legal advice, and the facts are not checked. Confirm them with the person.') : null);
}
