import { audit } from './audit.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Transactional email through Brevo (sender info@lawdb.ca is verified there).
// Resend (https://resend.com): used for the Lead Marketplace alert emails when the RESEND_API_KEY secret is set and the sending domain is verified there (SPF, DKIM and DMARC
// in the DNS); until then those emails go through Brevo like every other email. ALERTS_FROM ("Name <address>") overrides the sender.
async function sendViaResend(env, { recipients, subject, text, html, replyTo }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${(env.RESEND_API_KEY || '').trim()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: (env.ALERTS_FROM || '').trim() || `${env.MAIL_FROM_NAME || 'LawDB'} <${env.MAIL_FROM_EMAIL || 'info@lawdb.ca'}>`, to: recipients, subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) {
    let why = '';
    try { const body = await res.json(); why = body.message || body.name || ''; } catch {}
    throw new Error(`Resend ${res.status}: ${String(why).slice(0, 200)}`);
  }
}

export async function sendMail(env, { to, subject, text, html, transport, replyTo }) {
  const recipients = [].concat(to).filter(Boolean);
  if (!recipients.length) return;
  // Local development: do not send, leave a trace the tests (and a developer) can read.
  if (env.DEV_ECHO_LINK === '1') return audit(env, null, 'mail.dev', 'email', recipients.join(','), { subject });
  if (transport === 'alerts' && (env.RESEND_API_KEY || '').trim()) return sendViaResend(env, { recipients, subject, text, html, replyTo });
  const apiKey = (env.BREVO_API_KEY || '').trim(); // tolerate a stray space or newline from pasting
  if (!apiKey) throw new Error('BREVO_API_KEY secret is missing or empty');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: env.MAIL_FROM_NAME || 'LawDB', email: env.MAIL_FROM_EMAIL || 'info@lawdb.ca' },
      to: recipients.map((email) => ({ email })),
      subject,
      htmlContent: html,
      textContent: text,
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
    }),
  });
  if (!res.ok) {
    // Brevo explains itself, e.g. {"code":"unauthorized","message":"Key not found"}. Never includes our key.
    let why = '';
    try {
      const body = await res.json();
      why = body.message || body.code || '';
    } catch {}
    throw new Error(`Brevo ${res.status}: ${String(why).slice(0, 200)}`);
  }
}

// For the scheduled jobs: sends now, and a failure is logged and swallowed (one bad address must not stop the others).
export const mailNow = (env, message) =>
  sendMail(env, message).catch((err) => {
    console.error('mail failed', err);
    return audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
  });

// Fire-and-forget: a mail problem is written to the audit log (Activity tab) and never blocks the action.
export const mailInBackground = (env, exec, message) =>
  exec(
    sendMail(env, message).catch((err) => {
      console.error('mail failed', err);
      return audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
    })
  );

export const button = (link, label) =>
  `<p><a href="${esc(link)}" style="background:#e2bd6a;color:#2a2a2a;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${esc(label)}</a></p>`;
export const small = (text) => `<p style="color:#5f5f5f;font-size:13px">${esc(text)}</p>`;

export function loginEmail(link) {
  return {
    subject: 'Your LawDB sign-in link',
    text: `Use this link to sign in to LawDB. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
    html: `<p>Use this button to sign in to LawDB. The link works once and expires in 15 minutes.</p>${button(link, 'Sign in to LawDB')}${small('If you did not ask for this, you can ignore this email.')}`,
  };
}

export const sendLoginEmail = (env, to, link) => sendMail(env, { to, ...loginEmail(link) });

// Sent when someone creates an account with a password, or chooses a new one. The password is saved only when this link is used. `existing`: the address already has an account.
export function confirmEmail(link, { existing = false } = {}) {
  const what = existing ? 'choose a new password for your LawDB account' : 'create your LawDB account';
  return {
    subject: existing ? 'Confirm your new password for LawDB' : 'Confirm your email to finish creating your LawDB account',
    text: `Use this link to ${what}. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, do not open the link. Nothing changes until it is opened, and you can ignore this email.`,
    html: `<p>Use this button to ${what}. The link works once and expires in 15 minutes.</p>${button(link, existing ? 'Confirm my new password' : 'Confirm my email')}${small('If you did not ask for this, do not open the link. Nothing changes until it is opened, and you can ignore this email.')}`,
  };
}
export const sendConfirmEmail = (env, to, link, opts) => sendMail(env, { to, ...confirmEmail(link, opts) });

export function inviteEmail(link, { firmName, days }) {
  return {
    subject: `Your ${firmName} profile on LawDB is ready`,
    text: `Hello,\n\nAs we discussed, your firm's profile on LawDB.ca is ready for you to manage. Use this link to sign in and edit ${firmName}: your description, practice areas, hours, photos and more.\n\n${link}\n\nThe link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address, or choose a password on the sign-in page.\n\nIf you were not expecting this, you can ignore this email.`,
    html: `<p>As we discussed, your firm's profile on LawDB.ca is ready for you to manage. Use the button below to sign in and edit <b>${esc(firmName)}</b>: your description, practice areas, hours, photos and more.</p>${button(link, 'Open my profile')}${small(`The link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address, or choose a password on the sign-in page. If you were not expecting this, you can ignore this email.`)}`,
  };
}

export function newClaimEmail(origin, { email, contactName, jobTitle, firmName, city, isNew }) {
  const link = `${origin}/admin/#approvals`;
  const who = `${contactName}${jobTitle ? ` (${jobTitle})` : ''}, ${email}`;
  const what = isNew ? `wants to list a new firm: ${firmName}, ${city}` : `wants to manage: ${firmName}, ${city}`;
  return {
    subject: `Approval needed: ${firmName}`,
    text: `${who} ${what}.\n\nReview it (one tap to approve or reject): ${link}`,
    html: `<p><b>${esc(contactName)}</b>${jobTitle ? ` (${esc(jobTitle)})` : ''}, ${esc(email)} ${esc(what)}.</p>${button(link, 'Review in LawDB admin')}`,
  };
}

// offerCall: they have not booked a setup call yet, so the approval offers it once more
export function decisionEmail(origin, { firmName, approved, offerCall = false }) {
  const link = `${origin}/account/`, call = `${origin}/account/#setup`;
  return approved
    ? {
        subject: `You can now manage ${firmName} on LawDB`,
        text: `Your request was approved. You can now edit ${firmName} and see its enquiries here:\n\n${link}${offerCall ? `\n\nWant a hand with your page? Book a free 30-minute setup call:\n${call}` : ''}`,
        html: `<p>Your request was approved. You can now edit <b>${esc(firmName)}</b> and see its enquiries.</p>${button(link, 'Open my dashboard')}${offerCall ? `<p style="margin-top:24px">Want a hand with your page? <a href="${call}">Book a free 30-minute setup call</a> and we will go through it with you.</p>` : ''}`,
      }
    : {
        subject: `About your request for ${firmName} on LawDB`,
        text: `We could not approve your request for ${firmName}. If you think this is a mistake, reply to this email or write to info@lawdb.ca.`,
        html: `<p>We could not approve your request for <b>${esc(firmName)}</b>. If you think this is a mistake, reply to this email or write to info@lawdb.ca.</p>`,
      };
}

// Sent once, when an account is created (by email link, Google or LinkedIn).
export function welcomeEmail(origin, { name }) {
  const link = `${origin}/account/#profile`;
  const hi = name ? `Hi ${name.split(/\s+/)[0]},` : 'Hi,';
  const things = [
    'Follow law firms and see their latest stories in your own feed',
    'Save the stories you want to come back to',
    'Rate firms you have worked with, to help others choose',
    'Claim or manage your firm\'s listing, if you are a lawyer',
  ];
  return {
    subject: 'Welcome to LawDB: your member account is active',
    text: `${hi}\n\nYour LawDB member account is active. Continue setting up your profile here:\n${link}\n\nWhat you can do with LawDB:\n${things.map((t) => '- ' + t).join('\n')}\n\nHave questions? Just reply to this email.\n\nThe LawDB team`,
    html: `<p>${esc(hi)}</p><p>Your LawDB member account is active, and you can now use LawDB to follow law firms, save stories and build your profile.</p>` +
      `<div style="border-left:4px solid #c9a050;background:#f4ecd8;padding:12px 16px;margin:16px 0"><b>Continue setting up your profile</b><br>Add your name and tell us who you are, so firms and other members recognise you.</div>` +
      `${button(link, 'Continue setting up your profile')}<p style="margin-top:24px"><b>What you can do with LawDB</b></p><ul>${things.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` +
      `<p style="color:#5f5f5f">Have questions? Just reply to this email.</p>`,
  };
}

export function leadEmail(origin, firmName, lead) {
  const link = `${origin}/account/#leads`;
  const lines = [
    ['Name', lead.name], ['Email', lead.email], ['Phone', lead.phone], ['Message', lead.message],
  ].filter(([, v]) => v);
  return {
    subject: `New enquiry for ${firmName}`,
    text: `Someone contacted ${firmName} through LawDB.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nAll enquiries: ${link}`,
    html: `<p>Someone contacted <b>${esc(firmName)}</b> through LawDB.</p><table cellpadding="4" style="border-collapse:collapse">${lines
      .map(([k, v]) => `<tr><td style="color:#5f5f5f;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`)
      .join('')}</table>${button(link, 'Open my enquiries')}`,
  };
}

// A Basic firm is told that an enquiry arrived, and nothing about the person (BASIC_GETS_ENQUIRY_EMAILS in plans.js). The enquiry is saved and waits in the dashboard, where a Featured
// firm (a paid one, or one in its free week) reads it, so starting the free week is how this firm reads it.
export function leadTeaserEmail(origin, firmName, { days = 7 } = {}) {
  const link = `${origin}/account/#leads`;
  return {
    subject: `You have a new enquiry on LawDB for ${firmName}`,
    text: `Someone contacted ${firmName} through LawDB.\n\nOn a Basic listing we tell you an enquiry arrived, but the person's name, email, phone and message are for Featured firms. Start your free ${days} days and they are waiting for you, with every enquiry sent to your inbox from then on.\n\nRead the enquiry: ${link}`,
    html: `<p>Someone contacted <b>${esc(firmName)}</b> through LawDB.</p><p>On a Basic listing we tell you an enquiry arrived, but the person&rsquo;s name, email, phone and message are for Featured firms. Start your free ${esc(String(days))} days and they are waiting for you, with every enquiry sent to your inbox from then on.</p>${button(link, 'Read the enquiry')}`,
  };
}

// Nobody at the firm can be told (no approved owner, and no enquiry address on a Featured page), so the admin gets the whole message and the firm's phone number, to pass it on.
export function passOnEmail(origin, firmName, firmPhone, lead) {
  const link = `${origin}/admin/#leads`;
  const lines = [['Firm', firmName], ['Firm phone', firmPhone], ['Name', lead.name], ['Email', lead.email], ['Phone', lead.phone], ['Message', lead.message]].filter(([, v]) => v);
  const why = `Nobody at ${firmName} manages its LawDB page, so the firm has not been told. Please pass this on: ${firmPhone ? 'call the firm and ask' : 'ask the firm'} where to send it, then mark it Contacted in Leads.`;
  return {
    subject: `Please pass on: a message for ${firmName}`,
    text: `Someone wrote to ${firmName} through LawDB.\n\n${why}\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nOpen Leads: ${link}`,
    html: `<p>Someone wrote to <b>${esc(firmName)}</b> through LawDB.</p><p>${esc(why)}</p><table cellpadding="4" style="border-collapse:collapse">${lines
      .map(([k, v]) => `<tr><td style="color:#5f5f5f;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`)
      .join('')}</table>${button(link, 'Open Leads')}`,
  };
}

export function leadDigestEmail(origin, { firmName, week, fresh, featured }) {
  const link = `${origin}/account/#leads`;
  const n = (c, w) => `${c} ${c === 1 ? w : w + 's'}`;
  const pitch = featured
    ? `${fresh} ${fresh === 1 ? 'is' : 'are'} still marked new. Open your dashboard to reply, add notes or export them.`
    : `Featured firms are listed above Basic firms in their city and case type, and get every enquiry in full by email, then read and manage them in a dashboard, with notes, filters and a spreadsheet export. On a Basic listing you are told when an enquiry arrives, and Featured is how you read it.`;
  return {
    subject: `${firmName}: ${n(week, 'enquiry').replace('enquirys', 'enquiries')} on LawDB this week`,
    text: `${firmName} received ${n(week, 'enquiry').replace('enquirys', 'enquiries')} through LawDB in the last 7 days.\n\n${pitch}\n\n${featured ? 'Open your enquiries' : 'See your plan'}: ${link}`,
    html: `<p><b>${esc(firmName)}</b> received <b>${esc(n(week, 'enquiry').replace('enquirys', 'enquiries'))}</b> through LawDB in the last 7 days.</p><p>${esc(pitch)}</p>${button(link, featured ? 'Open my enquiries' : 'See my plan')}`,
  };
}

export function reportEmail(origin, { slug, reason, name, email, message }) {
  const link = `${origin}/admin/#leads`;
  const firm = slug ? `${origin}/firms/${slug}` : '(no firm given)';
  const lines = [['Listing', firm], ['Reason', reason], ['From', `${name} <${email}>`], ['Details', message]].filter(([, v]) => v);
  return {
    subject: `Listing reported${slug ? ': ' + slug : ''}`,
    text: `A visitor reported a listing.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReview it in the admin: ${link}`,
    html: `<p>A visitor reported a listing.</p><table cellpadding="4">${lines.map(([k, v]) => `<tr><td style="color:#5f5f5f;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>${button(link, 'Open the admin')}`,
  };
}

// A lawyer asked to claim their listing on a firm's Lawyers page (form "lawyer-claim"). It goes to the admin, never to the firm: the admin checks the person against the law
// society's listing and, if they want a page of their own, makes them a payment link in the Lawyers panel (the individual plan, src/lib/lawyer-billing.js).
export function lawyerClaimEmail(origin, { firm, firmName, firmFeatured, lawyer, name, email, phone, message }) {
  const link = `${origin}/admin/#leads`;
  const lines = [
    ['Firm', firm ? `${firmName || firm} (${origin}/firms/${firm}/lawyers)${firmFeatured ? ', Featured' : ', not Featured yet'}` : '(a firm that is not listed yet)'],
    ['Lawyer', lawyer || '(not on the list)'], ['From', `${name} <${email}>`], ['Phone', phone], ['Message', message],
  ].filter(([, v]) => v);
  return {
    subject: `Lawyer listing claim: ${name}${firmName ? ' at ' + firmName : ''}`,
    text: `A lawyer asked to claim their listing.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${!firm ? '' : firmFeatured ? 'The firm is Featured, so it can give this lawyer one of its included pages from its dashboard. Or they can have their own page on the individual plan.\n\n' : 'The firm is not Featured, so this lawyer can have their own page on the individual plan.\n\n'}Check them against their law society. If they want a page of their own, open the firm in the admin (Lawyers) and use Payment link on their row, then send them the link. Admin: ${link}`,
    html: `<p>A lawyer asked to claim their listing.</p><table cellpadding="4">${lines.map(([k, v]) => `<tr><td style="color:#5f5f5f;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>${!firm ? '' : firmFeatured ? '<p>The firm is Featured, so it can give this lawyer one of its included pages from its dashboard. Or they can have their own page on the individual plan.</p>' : '<p>The firm is not Featured, so this lawyer can have their own page on the individual plan.</p>'}<p>Check them against their law society. If they want a page of their own, open the firm in the admin (Lawyers) and use <b>Payment link</b> on their row, then send them the link.</p>${button(link, 'Open the admin')}`,
  };
}

// ---------------------------------------------------------------- Lead Marketplace
const where = (l) => [l.city, l.province].filter(Boolean).join(', ');

// To a firm: one new inquiry, or a daily digest of several. Only the preview (no name, email or phone: those are for the firm that unlocks it).
export function marketplaceAlertEmail(origin, { firmName, slug, leads, headStart = false, digest = false }) {
  const link = `${origin}/account/#market/${slug}`;
  const one = leads[0];
  const line = (l) => `${l.practiceAreaLabel}, ${where(l)} (${l.urgencyLabel}), ${l.price} credits to unlock\n${l.summary}`;
  return {
    subject: digest ? `${leads.length} new inquiries on the Lead Marketplace` : `New inquiry: ${one.practiceAreaLabel} in ${where(one)}`,
    text: `${digest ? 'Inquiries from the last day that match your practice areas and provinces:' : 'A new inquiry matches your practice areas and provinces:'}\n\n${leads.map(line).join('\n\n')}\n\n${headStart ? `You see it first because ${firmName} is Featured.\n\n` : ''}Each inquiry goes to one firm: the first to unlock it. The person's name and contact details are shown after you unlock it.\n\nOpen the Lead Marketplace: ${link}\n\nYou get these emails because ${firmName} is on the Lead Marketplace. To get a daily digest instead, or none, change the alerts setting on that page.`,
    html: `<p>${digest ? 'Inquiries from the last day that match your practice areas and provinces:' : 'A new inquiry matches your practice areas and provinces:'}</p>` +
      leads.map((l) => `<div style="border-left:4px solid #c9a050;background:#f4ecd8;padding:12px 16px;margin:12px 0"><b>${esc(l.practiceAreaLabel)}</b> &middot; ${esc(where(l))} &middot; ${esc(l.urgencyLabel)}<br>${esc(l.summary)}<br><span style="color:#5f5f5f">${esc(String(l.price))} credits to unlock</span></div>`).join('') +
      `${headStart ? small(`You see it first because ${firmName} is Featured.`) : ''}<p>Each inquiry goes to one firm: the first to unlock it. The person's name and contact details are shown after you unlock it.</p>${button(link, 'Open the Lead Marketplace')}` +
      small(`You get these emails because ${firmName} is on the Lead Marketplace. To get a daily digest instead, or none, change the alerts setting on that page.`),
  };
}

// To the person who sent a general "find me a lawyer" request or ticked the box on a firm's form. Says only what is true: it may be offered to one paying firm.
export function marketplaceReceivedEmail(origin, { name, practiceAreaLabel, intakeUrl = '' }) {
  const hi = name ? `Hi ${name.split(/\s+/)[0]},` : 'Hi,';
  return {
    subject: 'We have your request',
    text: `${hi}\n\nWe received your ${practiceAreaLabel.toLowerCase()} request. As you agreed, LawDB may offer it to one law firm that pays to receive it. If a firm takes it, that firm will contact you using the details you gave. We cannot promise that a firm will, or by when.${intakeUrl ? `\n\nA few quick questions help a lawyer help you faster (about 2 minutes, you can skip any, and you can stop any time): ${intakeUrl}` : ''}\n\nLawDB is a directory, not a law firm, and this is not legal advice. If you no longer want your request shared, reply to this email and we will remove it.\n\nThe LawDB team\n${origin}`,
    html: `<p>${esc(hi)}</p><p>We received your ${esc(practiceAreaLabel.toLowerCase())} request. As you agreed, LawDB may offer it to one law firm that pays to receive it. If a firm takes it, that firm will contact you using the details you gave. We cannot promise that a firm will, or by when.</p>` +
      (intakeUrl ? `<p>A few quick questions help a lawyer help you faster. It takes about 2 minutes, you can skip any, and you can stop any time.</p>${button(intakeUrl, 'Answer a few quick questions')}` : '') +
      small('LawDB is a directory, not a law firm, and this is not legal advice. If you no longer want your request shared, reply to this email and we will remove it.'),
  };
}

// To the admin: an inquiry is waiting for review, or a firm reported one as junk.
export function marketplaceHeldEmail(origin, { id, reason, practiceAreaLabel, province }) {
  const link = `${origin}/admin/#marketplace`;
  return {
    subject: `Inquiry waiting for review: ${practiceAreaLabel}, ${province}`,
    text: `Inquiry #${id} (${practiceAreaLabel}, ${province}) is on hold: ${reason}.\n\nNothing is listed until you approve it.\n\nReview it: ${link}`,
    html: `<p>Inquiry #${id} (${esc(practiceAreaLabel)}, ${esc(province)}) is on hold: ${esc(reason)}.</p><p>Nothing is listed until you approve it.</p>${button(link, 'Review it')}`,
  };
}
export function marketplaceReportEmail(origin, { firmName, leadId, reason, note }) {
  const link = `${origin}/admin/#marketplace`;
  return {
    subject: `Bad inquiry reported: ${firmName}`,
    text: `${firmName} reported inquiry #${leadId} as junk (${reason}).${note ? `\n\nTheir note: ${note}` : ''}\n\nA refund is credit only, only for clear junk, and never because the person did not hire the firm.\n\nDecide: ${link}`,
    html: `<p>${esc(firmName)} reported inquiry #${leadId} as junk (${esc(reason)}).</p>${note ? `<p>Their note: ${esc(note)}</p>` : ''}${small('A refund is credit only, only for clear junk, and never because the person did not hire the firm.')}${button(link, 'Decide')}`,
  };
}
// To the firm: what the admin decided about its report.
export function marketplaceReportDecisionEmail(origin, { firmName, slug, leadId, approved, credits, note }) {
  const link = `${origin}/account/#market/${slug}`;
  return {
    subject: approved ? (credits > 0 ? `Credits returned for inquiry #${leadId}` : `Your report about inquiry #${leadId}`) : `Your report about inquiry #${leadId}`,
    text: approved && credits === 0 ? `We checked your report about inquiry #${leadId} and agree it was junk. It was included with your Featured plan, so there are no credits to return.${note ? `\n\n${note}` : ''}\n\n${link}` : approved ? `We checked your report about inquiry #${leadId} and returned ${credits} credits to ${firmName}.${note ? `\n\n${note}` : ''}\n\n${link}` : `We checked your report about inquiry #${leadId} and did not refund it.${note ? `\n\n${note}` : ''}\n\nA refund is only for clear junk, such as a disconnected number, spam or a fake request.\n\n${link}`,
    html: approved && credits === 0 ? `<p>We checked your report about inquiry #${leadId} and agree it was junk. It was included with your Featured plan, so there are no credits to return.</p>${note ? `<p>${esc(note)}</p>` : ''}${button(link, 'Open the Lead Marketplace')}`
      : approved ? `<p>We checked your report about inquiry #${leadId} and returned <b>${credits} credits</b> to ${esc(firmName)}.</p>${note ? `<p>${esc(note)}</p>` : ''}${button(link, 'Open the Lead Marketplace')}`
      : `<p>We checked your report about inquiry #${leadId} and did not refund it.</p>${note ? `<p>${esc(note)}</p>` : ''}${small('A refund is only for clear junk, such as a disconnected number, spam or a fake request.')}${button(link, 'Open the Lead Marketplace')}`,
  };
}

// A member's rating comment is waiting for the admin to approve it (comments are checked before they appear).
export function commentEmail(origin, { slug, firmName, stars, comment }) {
  const link = `${origin}/admin/#reviews`;
  return {
    subject: `Rating comment to review: ${firmName || slug}`,
    text: `A LawDB member left a ${stars}-star rating with a comment for ${firmName || slug}. It stays hidden until you approve it.\n\n"${comment}"\n\nApprove or reject it in the admin: ${link}`,
    html: `<p>A LawDB member left a <b>${stars}-star</b> rating with a comment for <a href="${esc(origin)}/firms/${esc(slug)}">${esc(firmName || slug)}</a>. It stays hidden until you approve it.</p><blockquote style="border-left:3px solid #c9a050;margin:12px 0;padding:4px 12px;color:#2a2a2a">${esc(comment)}</blockquote><p><a href="${esc(link)}">Approve or reject it in the admin</a></p>`,
  };
}

// What a Featured firm gets, as the site does it today (the same list the owner's plan card shows).
const FEATURED_GETS = [
  'A page that is yours to customize: a book-a-call button with your own booking link, and your logo, cover and photos',
  'Listed above Basic firms in search results for your city and case type, with a Featured Partner card at the top of the Find results',
  'First in the live search box, with a gold Featured badge',
  'A gold pin on the map, and a gold tick and Featured badge on your profile',
  'Listed first among nearby firms on other firms\' profiles and story pages',
  'A page for every office: each office gets its own page, in its own city and on the map, and the one plan covers them all',
  'An analytics dashboard: page views, visitors, which buttons were clicked, where visitors came from, their devices and regions, with trends and a spreadsheet export',
  'Every enquiry emailed to you in full (name, email, phone and message), and an enquiries dashboard with filters, private notes, one-tap reply and a spreadsheet export',
  'A Featured badge on your stories in LawDB News, a LawDB page search engines can find for each article, an Articles page on your profile that search engines can find too (once you have three articles), and higher placement in the home page news strip',
];

// To the admins when a firm asks to be verified. When the firm pasted the address of its lawyer's page on the society's website, it is here to click.
export function verificationRequestEmail(origin, { firmName, slug, society, registrant, email, profileUrl }) {
  const link = `${origin}/admin/#firms/edit/${slug}`;
  return {
    subject: `Verification requested: ${firmName}`,
    text: `${email} asked LawDB to verify ${firmName}.\n\nThey named ${registrant} as registered with the ${society}.${profileUrl ? ` They gave this page for the lawyer: ${profileUrl}` : ''} Look the lawyer up in the society's public directory, then record what you checked: ${link}`,
    html: `<p><b>${esc(email)}</b> asked LawDB to verify <b>${esc(firmName)}</b>.</p><p>They named <b>${esc(registrant)}</b> as registered with the ${esc(society)}.${profileUrl ? ` They gave <a href="${esc(profileUrl)}">this page for the lawyer</a>.` : ''} Look the lawyer up in the society's public directory, then record what you checked.</p>${button(link, 'Open the firm')}`,
  };
}

// To the firm's owners when the admin has verified it.
export function verifiedEmail(origin, { firmName, slug, handle }) {
  const link = `${origin}/${handle || slug}`; // the public address is the handle (src/lib/firm-handle.js)
  return {
    subject: `${firmName} is now Verified by LawDB`,
    text: `We checked ${firmName} and it is now Verified by LawDB. Your page shows a Verified badge, the date, what we checked and a link to the law society's own directory. It is not an endorsement, and it does not say anything about your work.\n\nSee your page (it can take a few hours to update): ${link}`,
    html: `<p>We checked <b>${esc(firmName)}</b> and it is now <b>Verified by LawDB</b>. Your page shows a Verified badge, the date, what we checked and a link to the law society's own directory. It is not an endorsement, and it does not say anything about your work.</p>${button(link, 'See my page')}${small('It can take a few hours for the badge to appear on your page.')}`,
  };
}

export function featuredOnEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `${firmName} is now Featured on LawDB`,
    text: `Thank you. Your payment went through and ${firmName} is now a Featured listing. Here is what it includes:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nManage your listing: ${link}`,
    html: `<p>Thank you. Your payment went through and <b>${esc(firmName)}</b> is now a <b>Featured</b> listing. Here is what it includes:</p><ul>${FEATURED_GETS.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>${button(link, 'Open my dashboard')}`,
  };
}

export function featuredOffEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `${firmName}: Featured listing ended`,
    text: `The Featured subscription for ${firmName} has ended, so the listing is back to Basic. You can upgrade again any time from your dashboard: ${link}`,
    html: `<p>The Featured subscription for <b>${esc(firmName)}</b> has ended, so the listing is back to Basic. You can upgrade again any time.</p>${button(link, 'Open my dashboard')}`,
  };
}

// ---- the free week and the weekly report
const longDate = (d) => new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('en-CA', { dateStyle: 'long', timeZone: 'America/Toronto' });
const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function trialStartedEmail(origin, { firmName, slug, endsAt }) {
  const link = `${origin}/account/#stats/${slug}`;
  return {
    subject: `${firmName}: your free week of Featured has started`,
    text: `${firmName} is Featured on LawDB until ${longDate(endsAt)}. No card was needed and nothing will be charged. When the week is over the listing goes back to Basic unless you choose to subscribe.\n\nHere is what you have now:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nAnd your own analytics: page views, visitors, which buttons were clicked and where visitors came from.\n\nSee your analytics: ${link}`,
    html: `<p><b>${esc(firmName)}</b> is <b>Featured</b> on LawDB until <b>${esc(longDate(endsAt))}</b>. No card was needed and nothing will be charged. When the week is over the listing goes back to Basic unless you choose to subscribe.</p><p>Here is what you have now:</p><ul>${FEATURED_GETS.map((g) => `<li>${esc(g)}</li>`).join('')}</ul><p>And your own <b>analytics</b>: page views, visitors, which buttons were clicked and where visitors came from.</p>${button(link, 'See my analytics')}`,
  };
}

// numbers: { views, clicks, enquiries } during the trial so far; price: "$199 / month" (src/lib/plans.js)
export function trialEndingEmail(origin, { firmName, slug, endsAt, daysLeft, price, numbers }) {
  const link = `${origin}/account/#edit/${slug}`;
  const line = `So far: ${times(numbers.views, 'page view', 'page views')}, ${times(numbers.clicks, 'button click', 'button clicks')} and ${times(numbers.enquiries, 'enquiry', 'enquiries')}.`;
  return {
    subject: `${firmName}: your free week ends in ${times(daysLeft, 'day', 'days')}`,
    text: `Your free week of Featured for ${firmName} ends on ${longDate(endsAt)}.\n\n${line}\n\nTo keep the Featured listing and your analytics, subscribe from your dashboard (${price}, cancel any time). If you do nothing, the listing simply goes back to Basic. Nothing is charged.\n\nKeep Featured: ${link}`,
    html: `<p>Your free week of Featured for <b>${esc(firmName)}</b> ends on <b>${esc(longDate(endsAt))}</b>.</p><p>${esc(line)}</p><p>To keep the Featured listing and your analytics, subscribe from your dashboard (${esc(price)}, cancel any time). If you do nothing, the listing simply goes back to Basic. Nothing is charged.</p>${button(link, 'Keep Featured')}`,
  };
}

export function trialEndedEmail(origin, { firmName, slug, price, numbers }) {
  const link = `${origin}/account/#edit/${slug}`;
  const line = `During your free week: ${times(numbers.views, 'page view', 'page views')}, ${times(numbers.clicks, 'button click', 'button clicks')} and ${times(numbers.enquiries, 'enquiry', 'enquiries')}.`;
  return {
    subject: `${firmName}: your free week has ended`,
    text: `Your free week of Featured for ${firmName} has ended, so the listing is back to Basic. Your page carries on as before. From now on you are told when an enquiry arrives, and Featured is how you read it.\n\n${line}\n\nYou can come back to Featured, with the full analytics and enquiries dashboard, any time (${price}, cancel any time): ${link}`,
    html: `<p>Your free week of Featured for <b>${esc(firmName)}</b> has ended, so the listing is back to Basic. Your page carries on as before. From now on you are told when an enquiry arrives, and Featured is how you read it.</p><p>${esc(line)}</p><p>You can come back to Featured, with the full analytics and enquiries dashboard, any time (${esc(price)}, cancel any time).</p>${button(link, 'See my plan')}`,
  };
}

// The weekly "your week on LawDB". n: { views, previousViews, visitors, clicks, enquiries }; top: the most used button, or null.
export function weeklyReportEmail(origin, { firmName, slug, n, top, featured, trialDaysLeft, price }) {
  const link = `${origin}/account/#stats/${slug}`;
  const change = n.previousViews > 0 ? Math.round(((n.views - n.previousViews) / n.previousViews) * 100) : null;
  const trend = change === null ? '' : change === 0 ? ' (the same as the week before)' : ` (${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on the week before)`;
  const lines = [
    `${times(n.views, 'page view', 'page views')}${trend}`,
    `${times(n.visitors, 'visitor', 'visitors')}`,
    `${times(n.clicks, 'button click', 'button clicks')}${top ? `, most often: ${top.label.toLowerCase()} (${top.n})` : ''}`,
    `${times(n.enquiries, 'enquiry', 'enquiries')} through your page`,
  ];
  const pitch = featured
    ? (trialDaysLeft != null ? `Your free week of Featured has ${times(trialDaysLeft, 'day', 'days')} left. Subscribe from your dashboard (${price}) to keep the analytics and the Featured listing.` : '')
    : `On Basic you see the totals. Featured shows every button, where visitors came from, their devices and regions, and trends. Start a free week from your dashboard, no card needed.`;
  return {
    subject: `${firmName}: ${times(n.views, 'view', 'views')} on LawDB this week`,
    text: `Your week on LawDB, ${firmName} (last 7 days):\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n${pitch ? pitch + '\n\n' : ''}Open your dashboard: ${link}\n\nYou can turn this email off on the Analytics page of your dashboard.`,
    html: `<p>Your week on LawDB, <b>${esc(firmName)}</b> (last 7 days):</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${pitch ? `<p>${esc(pitch)}</p>` : ''}${button(link, featured ? 'Open my analytics' : 'Open my dashboard')}${small('You can turn this email off on the Analytics page of your dashboard.')}`,
  };
}

export function paymentReviewEmail(origin, { email, firmName }) {
  const link = `${origin}/admin/#payments`;
  return {
    subject: 'A Featured payment needs your review',
    text: `${email} paid for Featured (${firmName}), but we could not match the payment to an approved owner of that firm. Nothing was changed.\n\nReview it: ${link}`,
    html: `<p><b>${esc(email)}</b> paid for Featured (${esc(firmName)}), but we could not match the payment to an approved owner of that firm. Nothing was changed.</p>${button(link, 'Review the payment')}`,
  };
}

// To the admin: a lawyer's individual plan started, ended, or was paid for but the lawyer is no longer on the list.
export function lawyerPlanEmail(origin, { result, lawyerName, firmName, firm }) {
  const link = `${origin}/admin/#firms`;
  const what = result === 'on' ? `${lawyerName} (${firmName}) paid for an individual Featured lawyer plan. Their page is on.`
    : result === 'off' ? `${lawyerName} (${firmName})'s individual Featured lawyer plan ended. Their page is off.`
    : `Someone paid for an individual Featured lawyer plan for ${lawyerName} at ${firmName}, but that lawyer is not on the firm's list any more, so nothing was switched on. Add them back (the same name gives the same page address) or refund the payment in Stripe.`;
  return {
    subject: result === 'on' ? `Featured lawyer: ${lawyerName} is on` : result === 'off' ? `Featured lawyer: ${lawyerName}'s plan ended` : `A lawyer plan needs your attention: ${lawyerName}`,
    text: `${what}\n\nFirm: ${firm}\nOpen the admin: ${link}`,
    html: `<p>${esc(what)}</p><p class="muted">Firm: ${esc(firm)}</p>${button(link, 'Open the admin')}`,
  };
}

export function paymentFailedEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `Payment problem for ${firmName}`,
    text: `The latest Featured payment for ${firmName} did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard: ${link}`,
    html: `<p>The latest Featured payment for <b>${esc(firmName)}</b> did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard.</p>${button(link, 'Open my dashboard')}`,
  };
}
