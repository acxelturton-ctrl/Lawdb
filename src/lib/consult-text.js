// LawDB Concierge, layer 2: every sentence the person reads about their consultation, in English and French, and the calendar file. All fixed texts: no model writes any of it
// (the same rule as the quick questions, src/lib/intake.js). The firm's notices are English. Used by src/lib/consult.js.
import { esc, title, p, link, button, small, heading, bullets, bookCall, callLink, callText, frame } from './email-look.js';

// ---------------------------------------------------------------- what to have ready (a short fixed list per kind of lawyer; it is not advice, only what makes a first call useful)
export const BRING = {
  business: { en: ['Your company’s name and its incorporation papers', 'The contract or agreement in question', 'Emails or letters with the other side', 'Any deadlines you have been given'],
    fr: ['Le nom de votre entreprise et ses documents de constitution', 'Le contrat ou l’entente en cause', 'Les courriels ou lettres échangés avec l’autre partie', 'Les échéances qu’on vous a données'] },
  criminal: { en: ['Any charge papers, tickets or notices you received', 'Your court date and the court’s location', 'The name of the police service or officer, if you have it', 'A short written timeline of what happened'],
    fr: ['Les documents d’accusation, constats ou avis que vous avez reçus', 'Votre date d’audience et le lieu du tribunal', 'Le nom du service de police ou de l’agent, si vous l’avez', 'Un court résumé écrit de ce qui s’est passé'] },
  traffic: { en: ['Your ticket or summons', 'Your driver’s licence number', 'Your court date, if you have one', 'Photos or dashcam video, if any'],
    fr: ['Votre constat d’infraction ou assignation', 'Votre numéro de permis de conduire', 'Votre date d’audience, si vous en avez une', 'Des photos ou une vidéo de caméra embarquée, s’il y en a'] },
  injury: { en: ['Photos of your injuries and of the scene', 'The names of the doctors and clinics you have seen', 'Any insurance letters or claim numbers', 'A police or incident report number, if there is one'],
    fr: ['Des photos de vos blessures et des lieux', 'Les noms des médecins et cliniques que vous avez consultés', 'Les lettres d’assurance ou numéros de réclamation', 'Un numéro de rapport de police ou d’incident, s’il y en a un'] },
  employment: { en: ['Your employment contract or offer letter', 'Your termination letter, or recent emails from your employer', 'Your last few pay stubs', 'The dates: when you started and when things changed'],
    fr: ['Votre contrat de travail ou lettre d’offre', 'Votre lettre de fin d’emploi, ou les derniers courriels de votre employeur', 'Vos derniers talons de paie', 'Les dates : votre entrée en poste et le moment où les choses ont changé'] },
  family: { en: ['The names and birth dates of any children', 'Your date of marriage, or when you separated', 'Any agreement or court order you already have', 'A list of the main assets and debts, if you can'],
    fr: ['Les noms et dates de naissance des enfants, s’il y en a', 'Votre date de mariage, ou la date de votre séparation', 'Toute entente ou ordonnance de la cour que vous avez déjà', 'Une liste des principaux biens et dettes, si possible'] },
  litigation: { en: ['Any court papers you have received', 'The contract or documents at the centre of the dispute', 'Emails and letters with the other side', 'A short timeline of what happened'],
    fr: ['Tout document de la cour que vous avez reçu', 'Le contrat ou les documents au cœur du litige', 'Les courriels et lettres échangés avec l’autre partie', 'Un court résumé chronologique de ce qui s’est passé'] },
  wills: { en: ['A list of your assets (home, accounts, investments)', 'The names of the people you want to include', 'Any existing will or power of attorney', 'If someone has died: the death certificate and any will you have found'],
    fr: ['Une liste de vos biens (maison, comptes, placements)', 'Les noms des personnes que vous voulez inclure', 'Tout testament ou procuration existant', 'Si une personne est décédée : le certificat de décès et le testament, s’il a été trouvé'] },
  immigration: { en: ['Your passport and any permits or visas', 'Your application number, or any letters from the immigration authorities', 'Your history: when you arrived, studied or worked in Canada', 'Any refusal letters'],
    fr: ['Votre passeport et vos permis ou visas', 'Votre numéro de demande, ou les lettres des autorités de l’immigration', 'Votre parcours : arrivée, études ou travail au Canada', 'Toute lettre de refus'] },
  realestate: { en: ['The agreement of purchase and sale, or the listing', 'The names of the other parties and of their lawyers or agents', 'Any title or survey documents you have', 'The key dates: closing, financing, deadlines'],
    fr: ['La promesse d’achat-vente, ou l’annonce', 'Les noms des autres parties et de leurs avocats ou courtiers', 'Les documents de titre ou d’arpentage que vous avez', 'Les dates clés : clôture, financement, échéances'] },
};
export const bringList = (area, lang) => (BRING[area] || BRING.litigation)[lang === 'fr' ? 'fr' : 'en'];

// ---------------------------------------------------------------- times
// "Thursday, December 10, 10:00 a.m. EST" in the firm's time zone (the person's page also shows it in their own).
export function whenText(start, tz, lang = 'en') {
  const d = typeof start === 'string' ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(start) ? start : start.replace(' ', 'T') + 'Z') : start;
  try { return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short' }).format(d); } catch { return d.toISOString(); }
}

// ---------------------------------------------------------------- how it will happen
export function howText(lang, how, { booked = false } = {}) {
  const fr = lang === 'fr', note = how.place && how.kind === 'phone' ? ` ${how.place}` : '';
  if (how.kind === 'video') return booked && how.link ? (fr ? `Appel vidéo. Joignez-vous ici : ${how.link}` : `Video call. Join here: ${how.link}`) : (fr ? 'Appel vidéo. Le lien sera dans votre confirmation.' : 'Video call. The link comes with your confirmation.');
  if (how.kind === 'office') return fr ? `En personne : ${how.place}` : `In person: ${how.place}`;
  return (how.phone ? (fr ? 'Appel téléphonique : le cabinet vous appellera au numéro que vous avez donné.' : 'Phone call: the firm will call you at the number you gave.')
    : (fr ? 'Appel téléphonique : le cabinet vous écrira par courriel pour confirmer comment vous joindre.' : 'Phone call: the firm will email you to confirm how to reach you.')) + note;
}
const kindWord = (lang, kind) => (lang === 'fr' ? { phone: 'appel téléphonique', video: 'appel vidéo', office: 'rencontre en personne' } : { phone: 'phone call', video: 'video call', office: 'in-person meeting' })[kind] || (lang === 'fr' ? 'rencontre' : 'meeting');

// ---------------------------------------------------------------- the person's emails
const links = (origin, token) => ({ page: `${origin}/your-consultation#${token}`, stop: `${origin}/your-consultation#${token}/stop`, calendar: `${origin}/api/marketplace/consult/${token}/calendar.ics` });

// kind: offer, reoffer, confirm, changed, remind24, remind2, nudge1, nudge2, rebook, cancelledByFirm
// ctx: { lang, origin, token, firm, first, minutes, when (text), how: { kind, place, link, phone }, area }
export function personEmail(kind, ctx) {
  const fr = ctx.lang === 'fr', L = links(ctx.origin, ctx.token), firm = ctx.firm;
  const hi = ctx.first ? (fr ? `Bonjour ${ctx.first},` : `Hi ${ctx.first},`) : (fr ? 'Bonjour,' : 'Hi,');
  const what = kindWord(ctx.lang, ctx.how.kind), mins = ctx.minutes;
  const length = fr ? `${what} de ${mins} minutes` : `${mins}-minute ${what}`;
  const bring = bringList(ctx.area, ctx.lang);
  const bringHead = fr ? 'Si possible, ayez ces documents à portée de main (ce n’est pas grave si vous ne les avez pas) :' : 'If you can, have these handy (it is fine if you don’t):';
  const foot = fr
    ? `Ce message automatique a été envoyé par l’assistant de LawDB au nom de ${firm}. LawDB est un répertoire, pas un cabinet d’avocats, et ceci n’est pas un avis juridique. Vous pouvez répondre à ce courriel pour joindre le cabinet.`
    : `This automated message was sent by LawDB’s assistant on behalf of ${firm}. LawDB is a directory, not a law firm, and this is not legal advice. You can reply to this email to reach the firm.`;
  const stopWord = fr ? 'Ne plus recevoir ces courriels' : 'Stop these emails';
  const T = {
    offer: { s: fr ? `${firm} : choisissez l’heure de votre consultation` : `${firm}: choose a time for your consultation`,
      p: fr ? [`${firm} a pris connaissance de votre demande et aimerait organiser un ${length} avec vous. Choisissez l’heure qui vous convient :`] : [`${firm} has seen your request and would like to set up a ${length} with you. Pick the time that suits you:`], b: fr ? 'Choisir une heure' : 'Choose a time', page: true },
    reoffer: { s: fr ? `${firm} doit déplacer votre consultation` : `${firm} needs to move your consultation`,
      p: fr ? [`${firm} doit déplacer votre consultation. Veuillez choisir une nouvelle heure :`] : [`${firm} needs to move your consultation. Please choose a new time:`], b: fr ? 'Choisir une nouvelle heure' : 'Choose a new time', page: true },
    confirm: { s: fr ? `Votre consultation est confirmée : ${ctx.when}` : `Your consultation is booked: ${ctx.when}`,
      p: fr ? [`C’est confirmé : ${length} avec ${firm}, le ${ctx.when}.`, howText('fr', ctx.how, { booked: true })] : [`You’re booked: a ${length} with ${firm} on ${ctx.when}.`, howText('en', ctx.how, { booked: true })], b: fr ? 'Ajouter à mon calendrier' : 'Add to my calendar', cal: true, bring: true, change: true },
    changed: { s: fr ? `Votre consultation a été déplacée : ${ctx.when}` : `Your consultation was moved: ${ctx.when}`,
      p: fr ? [`Nouvelle heure confirmée : ${length} avec ${firm}, le ${ctx.when}.`, howText('fr', ctx.how, { booked: true })] : [`New time confirmed: a ${length} with ${firm} on ${ctx.when}.`, howText('en', ctx.how, { booked: true })], b: fr ? 'Ajouter à mon calendrier' : 'Add to my calendar', cal: true, change: true },
    remind24: { s: fr ? `Rappel : votre consultation avec ${firm} approche (${ctx.when})` : `Reminder: your consultation with ${firm} is coming up (${ctx.when})`,
      p: fr ? [`Un petit rappel : vous avez un ${length} avec ${firm}, le ${ctx.when}.`, howText('fr', ctx.how, { booked: true })] : [`A quick reminder: you have a ${length} with ${firm} on ${ctx.when}.`, howText('en', ctx.how, { booked: true })], b: fr ? 'Voir ou changer l’heure' : 'See or change the time', page: true, bring: true },
    remind2: { s: fr ? `Votre consultation avec ${firm} commence bientôt (${ctx.when})` : `Your consultation with ${firm} starts soon (${ctx.when})`,
      p: fr ? [`Votre ${length} avec ${firm} commence bientôt : ${ctx.when}.`, howText('fr', ctx.how, { booked: true })] : [`Your ${length} with ${firm} starts soon: ${ctx.when}.`, howText('en', ctx.how, { booked: true })], b: fr ? 'Voir les détails' : 'See the details', page: true },
    nudge1: { s: fr ? `Vous cherchez toujours un avocat? ${firm} a des plages libres` : `Still looking for a lawyer? ${firm} has times open`,
      p: fr ? [`Il y a quelques jours, ${firm} vous a proposé un ${length}. Des plages sont toujours libres :`] : [`A few days ago ${firm} offered you a ${length}. There are still times open:`], b: fr ? 'Choisir une heure' : 'Choose a time', page: true },
    nudge2: { s: fr ? `Dernier rappel : ${firm} a des plages libres pour vous` : `Last reminder: ${firm} has times open for you`,
      p: fr ? [`Ceci est notre dernier rappel. Si vous voulez toujours discuter avec ${firm}, choisissez une heure. Sinon, vous n’avez rien à faire et nous ne vous écrirons plus.`] : [`This is our last reminder. If you still want to talk with ${firm}, choose a time. If not, you don’t need to do anything and we won’t write again.`], b: fr ? 'Choisir une heure' : 'Choose a time', page: true },
    rebook: { s: fr ? `On s’est manqué. Choisissez une autre heure avec ${firm}` : `We missed each other. Choose another time with ${firm}`,
      p: fr ? [`Il semble que votre consultation avec ${firm} n’ait pas eu lieu. Si vous voulez toujours en parler, choisissez une autre heure :`] : [`It looks like your consultation with ${firm} didn’t happen. If you still want to talk, choose another time:`], b: fr ? 'Choisir une autre heure' : 'Choose another time', page: true },
    cancelledByFirm: { s: fr ? `${firm} a annulé votre consultation` : `${firm} cancelled your consultation`,
      p: fr ? [`${firm} a annulé votre consultation du ${ctx.when}. Le cabinet pourrait communiquer avec vous.`] : [`${firm} cancelled your consultation on ${ctx.when}. The firm may be in touch.`], b: '' },
  }[kind];
  const lines = [hi, ...T.p];
  const text = [lines.join('\n\n'), T.page ? L.page : '', T.cal ? `${T.b}: ${L.calendar}` : '', T.change ? (fr ? `Pour changer ou annuler : ${L.page}` : `To change or cancel: ${L.page}`) : '',
    T.bring ? `${bringHead}\n${bring.map((x) => `- ${x}`).join('\n')}` : '', foot, `${stopWord}: ${L.stop}`].filter(Boolean).join('\n\n');
  // on behalf of the firm, to a person: no invitation to book a call with LawDB here, and a reply goes to the firm
  const head = { offer: ['Choose a time to talk', 'Choisissez une heure'], reoffer: ['Choose a new time', 'Choisissez une nouvelle heure'], confirm: ['You’re booked', 'C’est confirmé'], changed: ['Your new time', 'Votre nouvelle heure'], remind24: ['Your consultation is coming up', 'Votre consultation approche'],
    remind2: ['Starting soon', 'Ça commence bientôt'], nudge1: ['There are still times open', 'Il reste des plages libres'], nudge2: ['One last reminder', 'Un dernier rappel'], rebook: ['We missed each other', 'On s’est manqué'], cancelledByFirm: ['Your consultation was cancelled', 'Votre consultation est annulée'] }[kind][fr ? 1 : 0];
  const html = frame({
    lang: ctx.lang, preview: T.p[0], reply: false,
    body: title(esc(head)) + p(esc(hi)) + T.p.filter(Boolean).map((x) => p(esc(x))).join('') + (T.page ? button(L.page, T.b) : T.cal ? button(L.calendar, T.b) : '') + (T.change ? p(link(L.page, fr ? 'Changer ou annuler' : 'Change or cancel')) : '') +
      (T.bring ? heading(esc(bringHead)) + bullets(bring) : '') + small(foot),
    foot: `<p style="margin:0;font-size:13px"><a href="${esc(L.stop)}" style="color:#5f5f5f">${esc(stopWord)}</a></p>`,
  });
  return { subject: T.s, text, html };
}

// ---------------------------------------------------------------- the firm's notices (English)
// kind: booked, changed, declined, cancelled. ctx: { origin, slug, name, when, area }
export function firmEmail(kind, ctx) {
  const url = `${ctx.origin}/account/#market/${ctx.slug}`;
  const line = { booked: `${ctx.name} booked a consultation: ${ctx.when}.`, changed: `${ctx.name} moved their consultation to ${ctx.when}.`,
    declined: `${ctx.name} said they do not need the consultation times you offered.`, cancelled: `${ctx.name} cancelled the consultation that was booked for ${ctx.when}.` }[kind];
  const subject = { booked: `Consultation booked: ${ctx.name}, ${ctx.when}`, changed: `Consultation moved: ${ctx.name}, ${ctx.when}`, declined: `${ctx.name} is not taking up the times offered`, cancelled: `Consultation cancelled: ${ctx.name}` }[kind];
  const tail = kind === 'booked' || kind === 'changed' ? 'The details are under Unlocked in your Lead Marketplace.' : 'You can offer new times from Unlocked in your Lead Marketplace.';
  const call = callLink(ctx.origin, 'consultation'), head = { booked: 'You have a consultation', changed: 'A consultation moved', declined: 'They passed on the times', cancelled: 'A consultation was cancelled' }[kind];
  return { subject, text: `${line}\n\n${tail}\n\n${url}\n\n${callText(call)}`, html: frame({ preview: line, body: title(head) + p(esc(line)) + p(esc(tail)) + button(url, 'Open the Lead Marketplace') + bookCall('line', call), why: 'You got this because you manage a firm on LawDB.' }) };
}

// ---------------------------------------------------------------- the calendar file (RFC 5545): one event, in UTC, so every calendar shows it at the right hour
const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) { // lines are cut at 75 bytes, never in the middle of a character
  const enc = new TextEncoder(); const out = []; let cur = '', bytes = 0, limit = 75;
  for (const ch of line) { const n = enc.encode(ch).length; if (bytes + n > limit) { out.push(cur); cur = ' '; bytes = 1; limit = 75; } cur += ch; bytes += n; }
  out.push(cur); return out.join('\r\n');
}
const icsTime = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function calendarFile({ id, start, end, summary, description = '', location = '', url = '', now = new Date() }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LawDB//Consultation//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:consult-${id}@lawdb.ca`, `DTSTAMP:${icsTime(now.getTime())}`,
    `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`, `SUMMARY:${icsText(summary)}`, ...(description ? [`DESCRIPTION:${icsText(description)}`] : []), ...(location ? [`LOCATION:${icsText(location)}`] : []), ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Consultation', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
