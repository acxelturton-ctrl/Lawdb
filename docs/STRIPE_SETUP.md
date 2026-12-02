# Connecting Stripe to LawDB (Featured firm $199/month, individual Featured lawyer $49/month, Lead Marketplace credits)

Two small pieces, both secrets that go straight into Cloudflare, never into chat or the repository:

| Piece | What it does | Where it is explained |
|---|---|---|
| Webhook signing secret (`STRIPE_WEBHOOK_SECRET`) | Stripe tells the site "this person paid"; the site checks the signature, then makes the firm Featured or adds the credits | steps 1 and 2 |
| Checkout key (`STRIPE_SECRET_KEY`), a **restricted** key | Lets the site make the Stripe payment page itself, at the right price, for the right firm (or the right lawyer), with one click. No payment links to create or keep up to date | step 3 |

The checkout key can only create Checkout pages (that is the one permission it is given): it cannot read customers, issue refunds or move money.

## 1. Add the webhook in Stripe (2 minutes)

Stripe dashboard -> Developers -> Webhooks -> **Add endpoint**

- Endpoint URL: `https://lawdb.ca/api/stripe/webhook`
- Events to send (tick exactly these four):
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
- Save, then open the endpoint and click **Reveal** under "Signing secret" (it starts with `whsec_`).

## 2. Put the secret in Cloudflare

Workers & Pages -> lawdb -> Settings -> Variables and Secrets -> **Add**

- Type: **Secret**, name: `STRIPE_WEBHOOK_SECRET`, value: the `whsec_...` secret. Save and deploy.

Until this exists the site answers Stripe with "not configured" and nothing changes.

## 3. Let the site make the payment pages (5 minutes, this is what makes buying easy)

1. Stripe dashboard -> Developers -> API keys -> **Create restricted key**. Name it `LawDB checkout`.
2. Under permissions leave everything on **None** except **Checkout Sessions: Write**. Click **Create key** and copy the key (it starts with `rk_live_`).
3. Cloudflare -> Workers & Pages -> lawdb -> Settings -> Variables and Secrets -> **Add**: Type **Secret**, name `STRIPE_SECRET_KEY`, value: that key. Save and deploy.

That is all. From then on:

- **Featured firm.** The dashboard's *Upgrade to Featured* button opens a Stripe page for **$199 CAD a month** (the price is read from `src/lib/plans.js`, so it is the same number the pages
  show). The firm and the signed-in owner's email are fixed to the payment, so it is always matched to the right firm. A coupon or promotion code can be typed on the page.
- **Lead Marketplace credits.** The marketplace tab shows **Add 100 / 250 / 500 credits** and an **Other amount** box (25 to 5,000 whole credits; one credit is $1 CAD). Each opens a one-time
  Stripe payment for exactly that amount; the same webhook adds the credits once the payment goes through.
- After paying, Stripe sends the buyer to the **thank-you page** (`/thank-you`, `thank-you.html` and `thank-you.js`): it says what they bought, that the change appears within a minute, and for a plan the day they are charged next (a month from today) and that it renews every month until they cancel; for credits, that nothing renews. The same page serves a firm, a credit buyer and a lawyer (`?for=firm|credits|lawyer&firm=<address>`). It is kept out of search results. The change itself appears within seconds, as soon as Stripe's webhook arrives. If the owner leaves the Stripe page without paying they go back to their dashboard.
- "Manage billing" (cancel, change card) only shows in a firm's dashboard once step 4 is done (`STRIPE_PORTAL_URL`). Until then the thank-you page tells people to write to info@lawdb.ca to cancel.
- Each owner can open about ten payment pages an hour; amounts outside the range, other people's firms, firms that are already Featured and listings that are not live are refused before Stripe is asked.

Without `STRIPE_SECRET_KEY` the site falls back to payment links (below), and with neither there is simply no Upgrade button (so nobody is ever sent to a page that charges the wrong price).
To stop selling online at any time, delete the secret: the buttons go away on the next page load.

**Checking it works:** in the admin Activity tab, each opened page is logged as `stripe.checkout_started`, and each payment as `stripe.checkout`, `marketplace.topup` and `firm.featured`.

## 4. Let owners manage their own billing (optional but recommended)

Stripe dashboard -> Settings -> Billing -> **Customer portal** -> activate it (allow updating the card and cancelling).
Copy the portal **login link** (`https://billing.stripe.com/p/login/...`).

Cloudflare -> Variables and Secrets -> **Add** -> Type **Text** (it is not secret), name `STRIPE_PORTAL_URL`, value: that link.

Owners with a subscription then see a **Manage billing** button.

## The two plans

The prices are set once, in `src/lib/plans.js` (`FIRM_PRICE`, `LAWYER_PRICE`); the pitch pages and the menu box are rewritten from them
(`node scripts/apply-plan-table.mjs`, `node scripts/apply-featured-promo.mjs`, then `node scripts/extract-firm-template.mjs`), and
`scripts/test-plans.mjs` fails if any page states a different price. The checkout reads the same number, so a price changes in one file.

- **Featured firm, $199 / month**: with `STRIPE_SECRET_KEY` set, the Upgrade button makes the page itself (step 3). Without it, a recurring Stripe payment link in `STRIPE_PAYMENT_LINK`
  (wrangler.jsonc) is used, opened with `client_reference_id=<firm slug>`. That variable is **blank on purpose**: the link that used to be there was at an old, lower price. Only ever put a
  $199 recurring link there.
- **Featured firm, $199 / month, includes a page of their own for up to 3 lawyers.** The firm's owner switches the pages on from the dashboard's Lawyers panel ("Give them a page of their own"); the
  fourth is refused, with the other plan offered. Nothing to set up in Stripe for the pages: they come with the firm plan.
- **Featured lawyer (individual), $49 / month, paid by the lawyer.** For a lawyer whose firm is not Featured, or beyond the three. No Stripe product, price or payment link is needed: with `STRIPE_SECRET_KEY`
  set (step 3) the site makes the payment page itself at `LAWYER_PRICE` (`src/lib/plans.js`). The flow:
  1. The lawyer claims their listing (the button on their firm's Lawyers page); the admin gets an email.
  2. You check them against the law society. Then in the admin, open the firm's Edit Profile, **Lawyers**, and press **Payment link ($49/month)** on their row. A link appears: copy it and send it to the lawyer
     (email, text, whatever you already use). It works for 14 days and can be opened again; it is a long secret, and only a hash of it is stored.
  3. The lawyer opens it, signs up on a Stripe page that says **$49 CAD a month**, and pays (promotion codes work there too).
  4. Stripe's signed notice (the same four events as for firms) switches on their page, at `lawdb.ca/<name>`, with their facts, awards, direct phone and pin. You get an email. Their firm does not become Featured.
  5. If they cancel, or the card keeps failing, the same notices switch the page off and you get an email. One failed card payment keeps it on while Stripe retries.
  A lawyer who pays is not counted among the firm's three included pages. **Individual plan: switch on by hand** in the same row is for a payment taken some other way (it does not create a subscription).

## 5. Test with no money moving

1. Stripe -> Product catalog -> Coupons -> create a coupon: 100% off, **Duration: once**, **limit to 1 redemption**, with a promotion code such as `LAWDBTEST`.
2. Nothing to tick: the checkout pages the site makes accept promotion codes already. (If you use a payment link instead, it must be a **recurring** price, because a one-time price is ignored by design, and you tick **Allow promotion codes** on it.)
3. Make a test firm owner (a second email of yours), claim a firm, approve it in the admin Approvals tab.
4. As that owner open the dashboard -> Edit my profile -> **Upgrade to Featured**, pay with the same email and the code `LAWDBTEST`.
5. Within seconds the firm shows **Featured** in the dashboard and in the admin Overview ("Featured subscriptions").
6. In Stripe, cancel that subscription: the firm returns to Basic.
7. Deactivate the coupon afterwards (Stripe -> Coupons) so the code cannot be used again.

## What happens automatically

| Stripe says | LawDB does |
|---|---|
| Payment completed, payer's email is an approved owner of the firm named in the checkout link | Firm becomes **Featured**; owner is emailed |
| Payment completed but the email does not match an owner, or no firm was named | Nothing changes; the admin gets an email and sees it on the **Payments** tab to assign or dismiss |
| Card payment fails (past due) | Firm stays Featured while Stripe retries; owner and admin are emailed |
| Subscription ends | Firm returns to Basic and the owner is emailed, unless it was already Featured by hand before it paid |

Firms made Featured by hand in the admin are never touched by a cancellation.

## Troubleshooting

- Stripe -> Developers -> Webhooks -> the endpoint shows every delivery and its response. `400` = wrong signing secret; `503` = the secret is not set in Cloudflare.
- The admin **Activity** tab shows each `stripe.checkout`, `stripe.subscription` and `firm.featured` entry.
- Events are applied once; resending one from Stripe is safe.

## Lead Marketplace credit top-ups (only when the marketplace is open)

Firms buy credits (one credit is one Canadian dollar) with one-time Stripe payments, and the same signed webhook adds them. A payment is credited once, whatever number of times Stripe sends it.

- **With `STRIPE_SECRET_KEY` (step 3, the easy way):** the marketplace tab shows *Add 100 / 250 / 500 credits* and an *Other amount* box (25 to 5,000). Nothing else to set up. The amounts offered are `TOPUP_PRESETS`
  and the range is `TOPUP_MIN` / `TOPUP_MAX` in `src/lib/stripe-checkout.js`; the server checks every amount again.
- **Without a key (the old way):** create a one-time **Payment Link** in Stripe for each amount (for example $50, $100, $250, $500, in CAD), then in Cloudflare add a variable `STRIPE_TOPUP_LINKS` with the
  links as JSON, amount in dollars first: `{"50":"https://buy.stripe.com/xxxx","100":"https://buy.stripe.com/yyyy"}`. The dashboard adds `client_reference_id=mp:<firm address>` and the owner's email
  to each link. With neither, the dashboard says credits are added by LawDB for now and to write to info@lawdb.ca.

Only `checkout.session.completed` is used for credits (it is already selected for Featured). The admin sees each top-up in Lead Marketplace, Ledger. Firms need to be **verified** by LawDB (free) before they
can buy credits or see inquiries.

Alert emails: to send them through Resend instead of Brevo, add the `RESEND_API_KEY` secret (and `ALERTS_FROM`, for example `LawDB <alerts@lawdb.ca>`), after verifying the sending domain at Resend (SPF, DKIM, DMARC). Without it they go through Brevo.
