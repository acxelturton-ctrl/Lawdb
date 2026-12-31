import { audit } from './audit.js';
import { esc, title, heading, p, strong, small, link, button, rows, facts, messageCard, inquiryCard, numbers, firmCard, sign, bookCall, callLink, callText, footCall, frame, cardOf } from './email-look.js';

export { esc, button, small };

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

// For the scheduled jobs: sends now, and a failure is logged and swallowed (one bad address must not stop the others). Answers whether it went, for a caller that tries again.
export const mailNow = (env, message) =>
  sendMail(env, message).then(() => true, async (err) => {
    console.error('mail failed', err);
    await audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
    return false;
  });

// Fire-and-forget: a mail problem is written to the audit log (Activity tab) and never blocks the action.
export const mailInBackground = (env, exec, message) =>
  exec(
    sendMail(env, message).catch((err) => {
      console.error('mail failed', err);
      return audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
    })
  );

// The same, for an email that shows the firm's own card (its logo, name, city and cover): build(card) returns the message. `to`: one address or several.
export const mailWithCard = (env, exec, slug, to, build) =>
  exec(cardOf(env, slug).then((card) => mailNow(env, { to, ...build(card) })));

// ---- the words of every email. How they look is in email-look.js. Each returns { subject, text, html }: the text version says the same as the picture version.
const lines2text = (lines) => lines.map(([k, v]) => `${k}: ${v}`).join('\n');
const forFirm = (firmName) => `You got this because you manage ${firmName} on LawDB.`;
const ADMIN = { why: 'Sent to you as the LawDB admin.', reply: false };
const first = (name) => String(name || '').trim().split(/\s+/)[0];
// ("Owner" is what an office page added by a firm is saved under when we have no name: not a name to greet)
const hello = (name) => (first(name) && first(name) !== 'Owner' ? `Hi ${first(name)},` : 'Hi,');
// The invitation to book a call, under an email to a firm: [text version, picture version]. `from` names the email in the visit count (Traffic, "Tagged links").
const callLine = (origin, from, opts) => { const l = callLink(origin, from); return [`\n\n${callText(l)}`, bookCall('line', l, opts)]; };

export function loginEmail(url) {
  const call = callLink(new URL(url).origin, 'account');
  return {
    subject: 'Your LawDB sign-in link',
    text: `Use this link to sign in to LawDB. It works once and expires in 15 minutes.\n\n${url}\n\nIf you did not ask for this, you can ignore this email.`,
    html: frame({ preview: 'It works once and expires in 15 minutes.', body: title('Sign in to LawDB') + p('Tap the button and you are in.') + button(url, 'Sign in to LawDB') + small('This link works once and expires in 15 minutes. If you did not ask for this, you can ignore this email.'), why: 'You got this because someone asked to sign in with this address.', foot: footCall(call) }),
  };
}

export const sendLoginEmail = (env, to, url) => sendMail(env, { to, ...loginEmail(url) });

// Sent when someone creates an account with a password, or chooses a new one. The password is saved only when this link is used. `existing`: the address already has an account.
export function confirmEmail(url, { existing = false } = {}) {
  const what = existing ? 'choose a new password for your LawDB account' : 'create your LawDB account';
  return {
    subject: existing ? 'Confirm your new password for LawDB' : 'Confirm your email to finish creating your LawDB account',
    text: `Use this link to ${what}. It works once and expires in 15 minutes.\n\n${url}\n\nIf you did not ask for this, do not open the link. Nothing changes until it is opened, and you can ignore this email.`,
    html: frame({
      preview: 'It works once and expires in 15 minutes.',
      body: title(existing ? 'Confirm your new password' : 'Confirm your email') + p(existing ? 'Tap the button to start using the new password you chose.' : 'One tap and your LawDB account is ready.') + button(url, existing ? 'Confirm my new password' : 'Confirm my email') +
        small('This link works once and expires in 15 minutes. If you did not ask for this, do not open the link. Nothing changes until it is opened, and you can ignore this email.'),
      why: existing ? 'You got this because someone asked for a new password with this address.' : 'You got this because someone used this address to sign up.', foot: footCall(callLink(new URL(url).origin, 'account')),
    }),
  };
}
export const sendConfirmEmail = (env, to, url, opts) => sendMail(env, { to, ...confirmEmail(url, opts) });

export function inviteEmail(url, { firmName, days }) {
  const [ct, ch] = callLine(new URL(url).origin, 'invite', { head: 'Want a hand with it?' });
  return {
    subject: `Your ${firmName} profile on LawDB is ready`,
    text: `Hello,\n\nAs we discussed, your firm's profile on LawDB.ca is ready for you to manage. Use this link to sign in and edit ${firmName}: your description, practice areas, hours, photos and more.\n\n${url}\n\nThe link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address, or choose a password on the sign-in page.${ct}\n\nIf you were not expecting this, you can ignore this email.`,
    html: frame({
      preview: `Sign in and make ${firmName}'s page yours.`,
      body: title('Your profile is ready') + p(`As we discussed, your firm's page on LawDB is ready for you to manage. Sign in and edit ${strong(firmName)}: your description, practice areas, hours, photos and more.`) + button(url, 'Open my profile') +
        small(`The link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address, or choose a password on the sign-in page. If you were not expecting this, you can ignore this email.`) + ch,
      why: `You got this because you were invited to manage ${firmName} on LawDB.`,
    }),
  };
}

export function newClaimEmail(origin, { email, contactName, jobTitle, firmName, city, isNew }) {
  const url = `${origin}/admin/#approvals`;
  const who = `${contactName}${jobTitle ? ` (${jobTitle})` : ''}, ${email}`;
  const what = isNew ? `wants to list a new firm: ${firmName}, ${city}` : `wants to manage: ${firmName}, ${city}`;
  return {
    subject: `Approval needed: ${firmName}`,
    text: `${who} ${what}.\n\nReview it (one tap to approve or reject): ${url}`,
    html: frame({ preview: `${contactName} ${what}`, body: title(isNew ? 'A new firm to approve' : 'A request to approve') + facts([['Firm', `${firmName}, ${city}`], ['From', `${contactName}${jobTitle ? `, ${jobTitle}` : ''}`], ['Email', email]]) + button(url, 'Review it'), ...ADMIN }),
  };
}

// To the person who listed a firm or asked to manage one, right away. Until this email, somebody who closed the page heard nothing before the approval.
export function listingReceivedEmail(origin, { name, firmName, isNew, callBooked = false, card = null }) {
  const call = `${origin}/account/#setup`;
  const thanks = isNew ? `Thanks for adding ${firmName} to LawDB. I check every firm myself, and I'll email you once yours is approved.` : `Thanks for asking to manage ${firmName} on LawDB. I check every request myself, and I'll email you once yours is approved.`;
  const wait = callBooked ? "Your setup call is booked, so I'll talk to you then." : "While you wait, let's set up your page together. It's a free 30-minute call, and I'll show you what comes up when clients look for you online.";
  return {
    subject: isNew ? `We got your listing for ${firmName}` : `We got your request for ${firmName}`,
    text: `${hello(name)}\n\n${thanks}\n\n${wait}${callBooked ? '' : `\n\nBook my free setup call: ${call}\n\nAlready picked a time? Then you're all set. You don't need the call to be approved.`}\n\nAcxel Turton\nFounder, LawDB`,
    html: frame({
      preview: "I check every firm myself. I'll email you once yours is approved.",
      body: title(isNew ? 'We got your listing' : 'We got your request') + p(esc(hello(name))) + p(esc(thanks)) + firmCard(card || { name: firmName }, { status: 'In review' }) + p(esc(wait)) +
        (callBooked ? '' : button(call, 'Book my free setup call') + small("Already picked a time? Then you're all set. You don't need the call to be approved.")) + sign,
      why: isNew ? 'You got this because you listed a firm on LawDB.' : 'You got this because you asked to manage a firm on LawDB.',
    }),
  };
}

// offerCall: they have not booked a setup call yet, so the approval offers it once more
export function decisionEmail(origin, { firmName, approved, offerCall = false, name = '', isNew = false, card = null, calls = false }) {
  const dash = `${origin}/account/`, call = `${origin}/account/#setup`, page = card?.path ? `${origin}${card.path}` : '';
  if (!approved) {
    return {
      subject: `About your request for ${firmName} on LawDB`,
      text: `We could not approve your request for ${firmName}. If you think this is a mistake, reply to this email or write to info@lawdb.ca.`,
      html: frame({ body: title('About your request') + p(esc(hello(name))) + p(`We could not approve your request for ${strong(firmName)}. If you think this is a mistake, reply to this email or write to info@lawdb.ca.`), why: 'You got this because you asked to manage a firm on LawDB.', reply: false }),
    };
  }
  const news = isNew ? 'Your firm is approved. Clients can find you on LawDB now.' : `Your request was approved. You can now manage ${firmName} on LawDB.`;
  const todo = [calls ? ['Your call times are on', 'Clients can book a call with you now. We email you each one to confirm.'] : ['Choose when clients can book a call', "It's free. They pick a time you opened, and we send you their name and number."], ['Add your logo and cover photo', "It's the first thing people see."], ['Add your lawyers', 'People often search for a lawyer by name.'], ['Check your phone and hours', 'So a client can reach you.']];
  return {
    subject: isNew ? `${firmName} is live on LawDB` : `You can now manage ${firmName} on LawDB`,
    text: `${hello(name)}\n\n${news}\n\n${page ? `Your page: ${page}\n` : ''}Your dashboard: ${dash}\n\nFour quick things to do first:\n${todo.map(([t, d], i) => `${i + 1}. ${t}. ${d}`).join('\n')}${offerCall ? `\n\nWant a hand with your page? Book a free 30-minute setup call:\n${call}` : ''}`,
    html: frame({
      preview: news,
      body: title(isNew ? 'Your page is live' : "You're approved") + p(esc(hello(name))) + p(esc(news)) + firmCard(card || { name: firmName }, { cover: true }) + (page ? button(page, 'View my page') : button(dash, 'Open my dashboard')) +
        heading('Four quick things to do first') + rows(todo, { numbered: true }) + (page ? p(link(dash, 'Open my dashboard')) : '') + (offerCall ? bookCall('line', call, { head: 'Want a hand with your page?' }) : ''),
      why: forFirm(firmName),
    }),
  };
}

// Sent once, when an account is created (by email link, Google or LinkedIn). Most new accounts are law firms, so listing a firm comes first.
export function welcomeEmail(origin, { name }) {
  const profile = `${origin}/account/#profile`, list = `${origin}/account/#find`;
  const others = [['Follow law firms', 'See their latest stories in your own feed.'], ['Save stories', 'Come back to them any time.'], ["Rate firms you've worked with", 'Help other people choose.']];
  const [ct, ch] = callLine(origin, 'welcome', { head: 'Want clients to find your firm?' });
  return {
    subject: 'Welcome to LawDB: your member account is active',
    text: `${hello(name)}\n\nYour LawDB account is active.\n\nDo you work at a law firm? List it, or take over the page it already has. It's free:\n${list}\n\nWhat else you can do:\n${others.map(([t, d]) => `- ${t}. ${d}`).join('\n')}\n\nFinish your profile: ${profile}${ct}\n\nHave questions? Just reply to this email.\n\nThe LawDB team`,
    html: frame({
      preview: 'List your firm, or finish your profile.',
      body: title('Welcome to LawDB') + p(esc(hello(name))) + p("Your account is active. If you work at a law firm, list it now, or take over the page it already has. It's free.") + button(list, 'List my firm') +
        heading('What else you can do') + rows(others) + p(link(profile, 'Finish my profile')) + ch,
      why: 'You got this because you created a LawDB account.',
    }),
  };
}

export function leadEmail(origin, firmName, lead) {
  const url = `${origin}/account/#leads`;
  const lines = [['Name', lead.name], ['Email', lead.email], ['Phone', lead.phone], ['Message', lead.message]].filter(([, v]) => v);
  const [ct, ch] = callLine(origin, 'enquiry');
  return {
    subject: `New enquiry for ${firmName}`,
    text: `Someone contacted ${firmName} through LawDB.\n\n${lines2text(lines)}\n\nAll enquiries: ${url}${ct}`,
    html: frame({
      preview: lead.message ? String(lead.message).slice(0, 110) : `Someone contacted ${firmName} through LawDB.`,
      body: title('Someone needs a lawyer') + p(`You have a new message for ${strong(firmName)} on LawDB.`) + messageCard(lead) + button(url, 'Open my enquiries') + small("Try to reply the same day, while they're still looking. Use their email or phone above: a reply to this email comes to LawDB, not to them.") + ch,
      why: `You got this because you get the messages for ${firmName} on LawDB.`, reply: false,
    }),
  };
}

// A Basic firm is told that an enquiry arrived, and nothing about the person (BASIC_GETS_ENQUIRY_EMAILS in plans.js). The enquiry is saved and waits in the dashboard, where a Featured
// firm (a paid one, or one in its free week) reads it, so starting the free week is how this firm reads it.
export function leadTeaserEmail(origin, firmName, { days = 7 } = {}) {
  const url = `${origin}/account/#leads`;
  const why = `On a Basic listing we tell you an enquiry arrived, but the person's name, email, phone and message are for Featured firms. Start your free ${days} days and they are waiting for you, with every enquiry sent to your inbox from then on.`;
  const [ct, ch] = callLine(origin, 'enquiry-basic');
  return {
    subject: `You have a new enquiry on LawDB for ${firmName}`,
    text: `Someone contacted ${firmName} through LawDB.\n\n${why}\n\nRead the enquiry: ${url}${ct}`,
    html: frame({ preview: `Someone contacted ${firmName} through LawDB.`, body: title('Someone needs a lawyer') + p(`You have a new message for ${strong(firmName)} on LawDB.`) + p(esc(why)) + button(url, 'Read the enquiry') + ch, why: forFirm(firmName) }),
  };
}

// Nobody at the firm can be told (no approved owner, and no enquiry address on a Featured page), so the admin gets the whole message and the firm's phone number, to pass it on.
export function passOnEmail(origin, firmName, firmPhone, lead) {
  const url = `${origin}/admin/#leads`;
  const lines = [['Firm', firmName], ['Firm phone', firmPhone], ['Name', lead.name], ['Email', lead.email], ['Phone', lead.phone], ['Message', lead.message]].filter(([, v]) => v);
  const why = `Nobody at ${firmName} manages its LawDB page, so the firm has not been told. Please pass this on: ${firmPhone ? 'call the firm and ask' : 'ask the firm'} where to send it, then mark it Contacted in Leads.`;
  return {
    subject: `Please pass on: a message for ${firmName}`,
    text: `Someone wrote to ${firmName} through LawDB.\n\n${why}\n\n${lines2text(lines)}\n\nOpen Leads: ${url}`,
    html: frame({ preview: why, body: title('A message to pass on') + p(`Someone wrote to ${strong(firmName)} through LawDB.`) + p(esc(why)) + (firmPhone ? facts([['Firm', firmName], ['Firm phone', firmPhone]]) : '') + messageCard(lead) + button(url, 'Open Leads'), ...ADMIN }),
  };
}

export function leadDigestEmail(origin, { firmName, week, fresh, featured }) {
  const url = `${origin}/account/#leads`;
  const n = (c, w) => `${c} ${c === 1 ? w : w + 's'}`;
  const count = n(week, 'enquiry').replace('enquirys', 'enquiries');
  const pitch = featured
    ? `${fresh} ${fresh === 1 ? 'is' : 'are'} still marked new. Open your dashboard to reply, add notes or export them.`
    : `Featured firms are listed above Basic firms in their city and case type, and get every enquiry in full by email, then read and manage them in a dashboard, with notes, filters and a spreadsheet export. On a Basic listing you are told when an enquiry arrives, and Featured is how you read it.`;
  const [ct, ch] = callLine(origin, 'enquiry-digest');
  return {
    subject: `${firmName}: ${count} on LawDB this week`,
    text: `${firmName} received ${count} through LawDB in the last 7 days.\n\n${pitch}\n\n${featured ? 'Open your enquiries' : 'See your plan'}: ${url}${ct}`,
    html: frame({ preview: `${count} in the last 7 days.`, body: title(`${esc(count)} this week`) + p(`${strong(firmName)} received ${esc(count)} through LawDB in the last 7 days.`) + p(esc(pitch)) + button(url, featured ? 'Open my enquiries' : 'See my plan') + ch, why: forFirm(firmName) }),
  };
}

export function reportEmail(origin, { slug, reason, name, email, message }) {
  const url = `${origin}/admin/#leads`;
  const firm = slug ? `${origin}/firms/${slug}` : '(no firm given)';
  const lines = [['Listing', firm], ['Reason', reason], ['From', `${name} <${email}>`], ['Details', message]].filter(([, v]) => v);
  return {
    subject: `Listing reported${slug ? ': ' + slug : ''}`,
    text: `A visitor reported a listing.\n\n${lines2text(lines)}\n\nReview it in the admin: ${url}`,
    html: frame({ preview: reason, body: title('A listing was reported') + facts(lines) + button(url, 'Open the admin'), ...ADMIN }),
  };
}

// A lawyer asked to claim their listing on a firm's Lawyers page (form "lawyer-claim"). It goes to the admin, never to the firm: the admin checks the person against the law
// society's listing and, if they want a page of their own, makes them a payment link in the Lawyers panel (the individual plan, src/lib/lawyer-billing.js).
export function lawyerClaimEmail(origin, { firm, firmName, firmFeatured, lawyer, name, email, phone, message }) {
  const url = `${origin}/admin/#leads`;
  const lines = [
    ['Firm', firm ? `${firmName || firm} (${origin}/firms/${firm}/lawyers)${firmFeatured ? ', Featured' : ', not Featured yet'}` : '(a firm that is not listed yet)'],
    ['Lawyer', lawyer || '(not on the list)'], ['From', `${name} <${email}>`], ['Phone', phone], ['Message', message],
  ].filter(([, v]) => v);
  const plan = !firm ? '' : firmFeatured ? 'The firm is Featured, so it can give this lawyer one of its included pages from its dashboard. Or they can have their own page on the individual plan.' : 'The firm is not Featured, so this lawyer can have their own page on the individual plan.';
  const next = 'Check them against their law society. If they want a page of their own, open the firm in the admin (Lawyers) and use Payment link on their row, then send them the link.';
  return {
    subject: `Lawyer listing claim: ${name}${firmName ? ' at ' + firmName : ''}`,
    text: `A lawyer asked to claim their listing.\n\n${lines2text(lines)}\n\n${plan ? plan + '\n\n' : ''}${next} Admin: ${url}`,
    html: frame({ preview: `${name}${firmName ? ' at ' + firmName : ''}`, body: title('A lawyer wants their listing') + facts(lines) + (plan ? p(esc(plan)) : '') + p(esc(next)) + button(url, 'Open the admin'), ...ADMIN }),
  };
}

// ---------------------------------------------------------------- Lead Marketplace
const where = (l) => [l.city, l.province].filter(Boolean).join(', ');

// To a firm: one new inquiry, or a daily digest of several. Only the preview (no name, email or phone: those are for the firm that unlocks it).
export function marketplaceAlertEmail(origin, { firmName, slug, leads, headStart = false, digest = false }) {
  const url = `${origin}/account/#market/${slug}`;
  const one = leads[0];
  const line = (l) => `${l.practiceAreaLabel}, ${where(l)} (${l.urgencyLabel}), ${l.price} credits to unlock\n${l.summary}`;
  const intro = digest ? 'Inquiries from the last day that match your practice areas and provinces:' : 'A new inquiry matches your practice areas and provinces:';
  const rule = "Each inquiry goes to one firm: the first to unlock it. The person's name and contact details are shown after you unlock it.";
  const off = 'To get a daily digest instead, or none, change the alerts setting on that page.';
  const [ct, ch] = callLine(origin, 'marketplace');
  return {
    subject: digest ? `${leads.length} new inquiries on the Lead Marketplace` : `New inquiry: ${one.practiceAreaLabel} in ${where(one)}`,
    text: `${intro}\n\n${leads.map(line).join('\n\n')}\n\n${headStart ? `You see it first because ${firmName} is Featured.\n\n` : ''}${rule}\n\nOpen the Lead Marketplace: ${url}\n\nYou get these emails because ${firmName} is on the Lead Marketplace. ${off}${ct}`,
    html: frame({
      preview: one.summary,
      body: title(digest ? `${leads.length} new inquiries` : 'A new inquiry for you') + p(esc(intro)) + leads.map((l) => inquiryCard({ area: l.practiceAreaLabel, place: where(l), urgency: l.urgencyLabel, summary: l.summary, price: `${l.price} credits to unlock` })).join('') +
        (headStart ? small(`You see it first because ${firmName} is Featured.`) : '') + p(esc(rule)) + button(url, 'Open the Lead Marketplace') + ch,
      why: `You get these emails because ${firmName} is on the Lead Marketplace. ${off}`,
    }),
  };
}

// To the person who sent a general "find me a lawyer" request or ticked the box on a firm's form. Says only what is true: it may be offered to one paying firm.
export function marketplaceReceivedEmail(origin, { name, practiceAreaLabel, intakeUrl = '' }) {
  const got = `We received your ${practiceAreaLabel.toLowerCase()} request. As you agreed, LawDB may offer it to one law firm that pays to receive it. If a firm takes it, that firm will contact you using the details you gave. We cannot promise that a firm will, or by when.`;
  const legal = 'LawDB is a directory, not a law firm, and this is not legal advice. If you no longer want your request shared, reply to this email and we will remove it.';
  return {
    subject: 'We have your request',
    text: `${hello(name)}\n\n${got}${intakeUrl ? `\n\nA few quick questions help a lawyer help you faster (about 2 minutes, you can skip any, and you can stop any time): ${intakeUrl}` : ''}\n\n${legal}\n\nThe LawDB team\n${origin}`,
    html: frame({
      preview: 'What happens next with your request.',
      body: title('We have your request') + p(esc(hello(name))) + p(esc(got)) + (intakeUrl ? p('A few quick questions help a lawyer help you faster. It takes about 2 minutes, you can skip any, and you can stop any time.') + button(intakeUrl, 'Answer a few quick questions') : '') + small(legal),
      why: 'You got this because you asked for a lawyer on LawDB.',
    }),
  };
}

// To the admin: an inquiry is waiting for review, or a firm reported one as junk.
export function marketplaceHeldEmail(origin, { id, reason, practiceAreaLabel, province }) {
  const url = `${origin}/admin/#marketplace`;
  return {
    subject: `Inquiry waiting for review: ${practiceAreaLabel}, ${province}`,
    text: `Inquiry #${id} (${practiceAreaLabel}, ${province}) is on hold: ${reason}.\n\nNothing is listed until you approve it.\n\nReview it: ${url}`,
    html: frame({ preview: reason, body: title('An inquiry to review') + p(`Inquiry #${id} (${esc(practiceAreaLabel)}, ${esc(province)}) is on hold: ${esc(reason)}.`) + p('Nothing is listed until you approve it.') + button(url, 'Review it'), ...ADMIN }),
  };
}
export function marketplaceReportEmail(origin, { firmName, leadId, reason, note }) {
  const url = `${origin}/admin/#marketplace`;
  return {
    subject: `Bad inquiry reported: ${firmName}`,
    text: `${firmName} reported inquiry #${leadId} as junk (${reason}).${note ? `\n\nTheir note: ${note}` : ''}\n\nA refund is credit only, only for clear junk, and never because the person did not hire the firm.\n\nDecide: ${url}`,
    html: frame({ preview: reason, body: title('An inquiry was reported') + p(`${esc(firmName)} reported inquiry #${leadId} as junk (${esc(reason)}).`) + (note ? facts([['Their note', note]]) : '') + small('A refund is credit only, only for clear junk, and never because the person did not hire the firm.') + button(url, 'Decide'), ...ADMIN }),
  };
}
// To the firm: what the admin decided about its report.
export function marketplaceReportDecisionEmail(origin, { firmName, slug, leadId, approved, credits, note }) {
  const url = `${origin}/account/#market/${slug}`;
  const said = approved && credits === 0 ? `We checked your report about inquiry #${leadId} and agree it was junk. It was included with your Featured plan, so there are no credits to return.`
    : approved ? `We checked your report about inquiry #${leadId} and returned ${credits} credits to ${firmName}.` : `We checked your report about inquiry #${leadId} and did not refund it.`;
  const rule = approved ? '' : 'A refund is only for clear junk, such as a disconnected number, spam or a fake request.';
  const [ct, ch] = callLine(origin, 'marketplace');
  return {
    subject: approved && credits > 0 ? `Credits returned for inquiry #${leadId}` : `Your report about inquiry #${leadId}`,
    text: `${said}${note ? `\n\n${note}` : ''}${rule ? `\n\n${rule}` : ''}\n\n${url}${ct}`,
    html: frame({ preview: said, body: title(approved && credits > 0 ? 'Your credits are back' : 'About your report') + p(esc(said)) + (note ? p(esc(note)) : '') + (rule ? small(rule) : '') + button(url, 'Open the Lead Marketplace') + ch, why: forFirm(firmName) }),
  };
}

// A member's rating comment is waiting for the admin to approve it (comments are checked before they appear).
export function commentEmail(origin, { slug, firmName, stars, comment }) {
  const url = `${origin}/admin/#reviews`;
  return {
    subject: `Rating comment to review: ${firmName || slug}`,
    text: `A LawDB member left a ${stars}-star rating with a comment for ${firmName || slug}. It stays hidden until you approve it.\n\n"${comment}"\n\nApprove or reject it in the admin: ${url}`,
    html: frame({ preview: comment, body: title('A comment to review') + p(`A LawDB member left a ${strong(`${stars}-star`)} rating for ${link(`${origin}/firms/${slug}`, firmName || slug)}. The comment stays hidden until you approve it.`) + messageCard({ message: comment }) + button(url, 'Approve or reject it'), ...ADMIN }),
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
// The same list, short enough to read on a phone (the picture version of the email); the rest is on the For Law Firms page.
const FEATURED_SHORT = [
  ['Listed above Basic firms', 'In search results for your city and case type, and first in the search box.'],
  ['Every enquiry sent to you in full', "The person's name, email, phone and message."],
  ['A page you can make your own', 'Your logo, cover, photos and your own booking link.'],
  ['Your own analytics', 'Who visits, what they click and where they came from.'],
  ['A page for every office', 'One plan covers them all.'],
];
const featuredCall = (origin) => ({ href: callLink(origin, 'featured'), head: "Let's get the most out of it", text: "Book a free 30-minute call with me. We'll go through your page, and I'll show you what comes up when clients look for you online." });
const featuredText = (c) => `${c.head}. ${c.text}\n${c.href}`;

// To the admins when a firm asks to be verified. When the firm pasted the address of its lawyer's page on the society's website, it is here to click.
export function verificationRequestEmail(origin, { firmName, slug, society, registrant, email, profileUrl }) {
  const url = `${origin}/admin/#firms/edit/${slug}`;
  return {
    subject: `Verification requested: ${firmName}`,
    text: `${email} asked LawDB to verify ${firmName}.\n\nThey named ${registrant} as registered with the ${society}.${profileUrl ? ` They gave this page for the lawyer: ${profileUrl}` : ''} Look the lawyer up in the society's public directory, then record what you checked: ${url}`,
    html: frame({
      preview: `${registrant}, ${society}`,
      body: title('A firm to verify') + p(`${strong(email)} asked LawDB to verify ${strong(firmName)}.`) + p(`They named ${strong(registrant)} as registered with the ${esc(society)}.${profileUrl ? ` They gave ${link(profileUrl, 'this page for the lawyer')}.` : ''} Look the lawyer up in the society's public directory, then record what you checked.`) + button(url, 'Open the firm'), ...ADMIN,
    }),
  };
}

// To the firm's owners when the admin has verified it.
export function verifiedEmail(origin, { firmName, slug, handle, card = null }) {
  const url = `${origin}/${handle || slug}`; // the public address is the handle (src/lib/firm-handle.js)
  const said = "Your page shows a Verified badge, the date, what we checked and a link to the law society's own directory. It is not an endorsement, and it does not say anything about your work.";
  const [ct, ch] = callLine(origin, 'verified');
  return {
    subject: `${firmName} is now Verified by LawDB`,
    text: `We checked ${firmName} and it is now Verified by LawDB. ${said}\n\nSee your page (it can take a few hours to update): ${url}${ct}`,
    html: frame({ preview: `We checked ${firmName}, and your page now says so.`, body: title("You're verified") + p(`We checked ${strong(firmName)}, and it is now ${strong('Verified by LawDB')}.`) + firmCard(card || { name: firmName }, { status: 'Verified' }) + p(esc(said)) + button(url, 'See my page') + small('It can take a few hours for the badge to appear on your page.') + ch, why: forFirm(firmName) }),
  };
}

// The firm is Featured: it paid (`paid`), or the admin switched it on by hand. The call comes first in this one (the owner, 28 December 2026).
export function featuredOnEmail(origin, { firmName, paid = true, card = null }) {
  const url = `${origin}/account/`, c = featuredCall(origin);
  const said = paid ? `Thank you. Your payment went through and ${firmName} is now a Featured listing.` : `${firmName} is now a Featured listing on LawDB.`;
  return {
    subject: `${firmName} is now Featured on LawDB`,
    text: `${said}\n\n${featuredText(c)}\n\nHere is what Featured includes:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nManage your listing: ${url}`,
    html: frame({
      preview: "Here's what you have now, and a free call to set it up.",
      body: title("You're Featured on LawDB") + p(esc(said)) + firmCard(card || { name: firmName }, { status: 'Featured', cover: true }) + bookCall('big', c.href, c) +
        heading('What you have now') + rows(FEATURED_SHORT) + p(`${link(url, 'Open my dashboard')} &nbsp;&middot;&nbsp; ${link(`${origin}/for-firms`, 'See everything Featured includes')}`),
      why: forFirm(firmName),
    }),
  };
}

export function featuredOffEmail(origin, { firmName }) {
  const url = `${origin}/account/`, [ct, ch] = callLine(origin, 'featured-ended', { head: 'Want to talk it over?' });
  return {
    subject: `${firmName}: Featured listing ended`,
    text: `The Featured subscription for ${firmName} has ended, so the listing is back to Basic. You can upgrade again any time from your dashboard: ${url}${ct}`,
    html: frame({ preview: 'Your listing is back to Basic. Your page is still live.', body: title('Your Featured listing ended') + p(`The Featured subscription for ${strong(firmName)} has ended, so the listing is back to Basic. You can upgrade again any time.`) + button(url, 'Open my dashboard') + ch, why: forFirm(firmName) }),
  };
}

// ---- the free week and the weekly report
const longDate = (d) => new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('en-CA', { dateStyle: 'long', timeZone: 'America/Toronto' });
const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const used = (n) => numbers([[n.views, n.views === 1 ? 'page view' : 'page views'], [n.clicks, n.clicks === 1 ? 'button click' : 'button clicks'], [n.enquiries, n.enquiries === 1 ? 'enquiry' : 'enquiries']]);

// gift: given by the admin, for any number of days (or added to a running one), so it is not called "your free week"
export function trialStartedEmail(origin, { firmName, slug, endsAt, gift = false, card = null }) {
  const url = `${origin}/account/#stats/${slug}`, c = featuredCall(origin);
  const free = `No card ${gift ? 'is' : 'was'} needed and nothing will be charged. When the ${gift ? 'free time' : 'week'} is over the listing goes back to Basic unless you choose to subscribe.`;
  return {
    subject: gift ? `${firmName} is Featured on LawDB, free until ${longDate(endsAt)}` : `${firmName}: your free week of Featured has started`,
    text: `${firmName} is Featured on LawDB${gift ? ', for free,' : ''} until ${longDate(endsAt)}. ${free}\n\n${featuredText(c)}\n\nHere is what you have now:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nAnd your own analytics: page views, visitors, which buttons were clicked and where visitors came from.\n\nSee your analytics: ${url}`,
    html: frame({
      preview: `${firmName} is Featured until ${longDate(endsAt)}. Nothing will be charged.`,
      body: title("You're Featured on LawDB") + p(gift ? `Good news: ${strong(firmName)} is Featured for free until ${strong(longDate(endsAt))}.` : `Your free week has started. ${strong(firmName)} is Featured until ${strong(longDate(endsAt))}.`) + firmCard(card || { name: firmName }, { status: 'Featured', cover: true }) + bookCall('big', c.href, c) +
        heading('What you have now') + rows(FEATURED_SHORT) + p(`${link(url, 'See my analytics')} &nbsp;&middot;&nbsp; ${link(`${origin}/for-firms`, 'See everything Featured includes')}`) + small(free),
      why: forFirm(firmName),
    }),
  };
}

// numbers: { views, clicks, enquiries } during the trial so far; price: "$199 / month" (src/lib/plans.js)
export function trialEndingEmail(origin, { firmName, slug, endsAt, daysLeft, price, numbers: n }) {
  const url = `${origin}/account/#edit/${slug}`;
  const line = `So far: ${times(n.views, 'page view', 'page views')}, ${times(n.clicks, 'button click', 'button clicks')} and ${times(n.enquiries, 'enquiry', 'enquiries')}.`;
  const keep = `To keep the Featured listing and your analytics, subscribe from your dashboard (${price}, cancel any time). If you do nothing, the listing simply goes back to Basic. Nothing is charged.`;
  const [ct, ch] = callLine(origin, 'featured-ending', { head: 'Not sure yet? Ask me anything.' });
  return {
    subject: `${firmName}: your free week ends in ${times(daysLeft, 'day', 'days')}`,
    text: `Your free week of Featured for ${firmName} ends on ${longDate(endsAt)}.\n\n${line}\n\n${keep}\n\nKeep Featured: ${url}${ct}`,
    html: frame({ preview: line, body: title(`Your free week ends in ${esc(times(daysLeft, 'day', 'days'))}`) + p(`${strong(firmName)} is Featured until ${strong(longDate(endsAt))}. Here is your week so far:`) + used(n) + p(esc(keep)) + button(url, 'Keep Featured') + ch, why: forFirm(firmName) }),
  };
}

export function trialEndedEmail(origin, { firmName, slug, price, numbers: n }) {
  const url = `${origin}/account/#edit/${slug}`;
  const line = `During your free week: ${times(n.views, 'page view', 'page views')}, ${times(n.clicks, 'button click', 'button clicks')} and ${times(n.enquiries, 'enquiry', 'enquiries')}.`;
  const back = 'Your page carries on as before. From now on you are told when an enquiry arrives, and Featured is how you read it.';
  const again = `You can come back to Featured, with the full analytics and enquiries dashboard, any time (${price}, cancel any time)`;
  const [ct, ch] = callLine(origin, 'featured-ended', { head: 'Want to talk it over?' });
  return {
    subject: `${firmName}: your free week has ended`,
    text: `Your free week of Featured for ${firmName} has ended, so the listing is back to Basic. ${back}\n\n${line}\n\n${again}: ${url}${ct}`,
    html: frame({ preview: line, body: title('Your free week has ended') + p(`${strong(firmName)} is back to Basic. ${esc(back)}`) + heading('Your free week') + used(n) + p(`${esc(again)}.`) + button(url, 'See my plan') + ch, why: forFirm(firmName) }),
  };
}

// The weekly "your week on LawDB". n: { views, previousViews, visitors, clicks, enquiries }; top: the most used button, or null.
export function weeklyReportEmail(origin, { firmName, slug, n, top, featured, trialDaysLeft, price }) {
  const url = `${origin}/account/#stats/${slug}`;
  const change = n.previousViews > 0 ? Math.round(((n.views - n.previousViews) / n.previousViews) * 100) : null;
  const move = change === null ? '' : change === 0 ? 'the same as the week before' : `${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on the week before`;
  const trend = move ? ` (${move})` : '';
  const lines = [
    `${times(n.views, 'page view', 'page views')}${trend}`,
    `${times(n.visitors, 'visitor', 'visitors')}`,
    `${times(n.clicks, 'button click', 'button clicks')}${top ? `, most often: ${top.label.toLowerCase()} (${top.n})` : ''}`,
    `${times(n.enquiries, 'enquiry', 'enquiries')} through your page`,
  ];
  const pitch = featured
    ? (trialDaysLeft != null ? `Your free week of Featured has ${times(trialDaysLeft, 'day', 'days')} left. Subscribe from your dashboard (${price}) to keep the analytics and the Featured listing.` : '')
    : `On Basic you see the totals. Featured shows every button, where visitors came from, their devices and regions, and trends. Start a free week from your dashboard, no card needed.`;
  const off = 'You can turn this email off on the Analytics page of your dashboard.';
  const [ct, ch] = callLine(origin, 'weekly');
  return {
    subject: `${firmName}: ${times(n.views, 'view', 'views')} on LawDB this week`,
    text: `Your week on LawDB, ${firmName} (last 7 days):\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n${pitch ? pitch + '\n\n' : ''}Open your dashboard: ${url}${ct}\n\n${off}`,
    html: frame({
      preview: lines.slice(0, 2).join(', '),
      body: title('Your week on LawDB') + p(`${strong(firmName)}, last 7 days`) +
        numbers([[n.views, `${n.views === 1 ? 'page view' : 'page views'}${move ? `, ${move}` : ''}`], [n.visitors, n.visitors === 1 ? 'visitor' : 'visitors'], [n.clicks, `${n.clicks === 1 ? 'button click' : 'button clicks'}${top ? `, most often: ${top.label.toLowerCase()}` : ''}`], [n.enquiries, n.enquiries === 1 ? 'enquiry' : 'enquiries']]) +
        (pitch ? p(esc(pitch)) : '') + button(url, featured ? 'Open my analytics' : 'Open my dashboard') + ch,
      why: `${forFirm(firmName)} ${off}`,
    }),
  };
}

export function paymentReviewEmail(origin, { email, firmName }) {
  const url = `${origin}/admin/#payments`;
  return {
    subject: 'A Featured payment needs your review',
    text: `${email} paid for Featured (${firmName}), but we could not match the payment to an approved owner of that firm. Nothing was changed.\n\nReview it: ${url}`,
    html: frame({ preview: `${email} paid for ${firmName}.`, body: title('A payment to review') + p(`${strong(email)} paid for Featured (${esc(firmName)}), but we could not match the payment to an approved owner of that firm. Nothing was changed.`) + button(url, 'Review the payment'), ...ADMIN }),
  };
}

// To the admin: a lawyer's individual plan started, ended, or was paid for but the lawyer is no longer on the list.
export function lawyerPlanEmail(origin, { result, lawyerName, firmName, firm }) {
  const url = `${origin}/admin/#firms`;
  const what = result === 'on' ? `${lawyerName} (${firmName}) paid for an individual Featured lawyer plan. Their page is on.`
    : result === 'off' ? `${lawyerName} (${firmName})'s individual Featured lawyer plan ended. Their page is off.`
    : `Someone paid for an individual Featured lawyer plan for ${lawyerName} at ${firmName}, but that lawyer is not on the firm's list any more, so nothing was switched on. Add them back (the same name gives the same page address) or refund the payment in Stripe.`;
  return {
    subject: result === 'on' ? `Featured lawyer: ${lawyerName} is on` : result === 'off' ? `Featured lawyer: ${lawyerName}'s plan ended` : `A lawyer plan needs your attention: ${lawyerName}`,
    text: `${what}\n\nFirm: ${firm}\nOpen the admin: ${url}`,
    html: frame({ preview: what, body: title(result === 'on' ? 'A lawyer plan started' : result === 'off' ? 'A lawyer plan ended' : 'A lawyer plan needs you') + p(esc(what)) + small(`Firm: ${firm}`) + button(url, 'Open the admin'), ...ADMIN }),
  };
}

export function paymentFailedEmail(origin, { firmName }) {
  const url = `${origin}/account/`, [ct, ch] = callLine(origin, 'payment', { head: 'Need a hand?' });
  return {
    subject: `Payment problem for ${firmName}`,
    text: `The latest Featured payment for ${firmName} did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard: ${url}${ct}`,
    html: frame({ preview: 'Your card did not go through. Stripe will try it again.', body: title('Your payment did not go through') + p(`The latest Featured payment for ${strong(firmName)} did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard.`) + button(url, 'Open my dashboard') + ch, why: forFirm(firmName) }),
  };
}
