// The two paid plans and what they cost, in one place. Pages, emails, the owner's dashboard and the pitch pages (scripts/apply-featured-promo.mjs, apply-plan-table.mjs) all read
// these numbers, so a price changes here and nowhere else (then run the two apply scripts, which rewrite the pages).
//
//   Basic                free: the firm and every lawyer it lists (name, role, years in practice)
//   Featured firm        FIRM_PRICE per month: priority placement, the firm's own page, analytics, enquiries (the Featured benefits), and a page of their own for up to FIRM_LAWYER_PAGES of its lawyers
//   Featured lawyer      LAWYER_PRICE per month, paid by the lawyer: for a lawyer whose firm is not Featured (or beyond the pages the firm plan includes). A profile page of their own, education,
//                        languages, awards, a direct phone number and their own pin on the map. It does not need the firm to be Featured.
//
// Both are sold on Stripe Checkout pages the site makes itself at these prices (src/lib/stripe-checkout.js, needs the STRIPE_SECRET_KEY secret; docs/STRIPE_SETUP.md). A firm pays from its
// dashboard; a lawyer pays from a link the admin makes for them after checking them against the law society (src/lib/lawyer-billing.js).
export const FIRM_PRICE = 199;
export const LAWYER_PRICE = 49;       // an individual Featured lawyer
export const FIRM_LAWYER_PAGES = 3;   // lawyer pages the firm plan includes
export const TRIAL_DAYS = 7;          // the free week of Featured (src/lib/trial.js has the rules; stripe.js and the dashboard read this number)
// Who gets the words of an enquiry by email. false (the owner's choice, 8 Dec): a Featured firm (a paid one, or one in its free week) gets the person's name, email, phone and message
// in its inbox the moment they write; a Basic firm is only told that an enquiry arrived (src/lib/email.js leadTeaserEmail) and reads it in the dashboard once it is Featured. Every enquiry
// is saved either way and kept for 12 months. true puts it back to "every firm gets every enquiry by email".
export const BASIC_GETS_ENQUIRY_EMAILS = false;
// Job postings (src/lib/jobs.js). Any listed firm may post, free: the Jobs board and the Jobs tab on a firm's page are a reason to list, not a paywall. Featured (a paid firm, or one in its free
// week) is what makes a job easier to find: its jobs show above everyone else's on the board, it may have more open at once, and each stays up longer. The owner decided nothing about this yet
// (the question was skipped), so these are the starting numbers; change them here and nowhere else.
export const JOBS_OPEN_BASIC = 3;       // open jobs a Basic firm may have at once
export const JOBS_OPEN_FEATURED = 25;
export const JOB_DAYS_BASIC = 30;       // days a posting stays up before it closes by itself (the firm can renew it)
export const JOB_DAYS_FEATURED = 60;
export const FIRM_PRICE_LABEL = '$' + FIRM_PRICE + ' / month';
export const LAWYER_PRICE_LABEL = '$' + LAWYER_PRICE + ' / month';
export const priceText = (n) => '$' + n + ' a month';
