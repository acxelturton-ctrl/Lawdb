/* The page people land on after paying on Stripe (thank-you.html): /thank-you?for=firm|credits|lawyer[&firm=<address>]
   It says what they bought, what happens now and, for a plan, the day they are charged next and that they can cancel. Everything is written as plain text (no markup is ever built
   from the address), and the day is worked out here from today: a month on, or the last day of that month when it is shorter (31 January becomes 28 February).
   Tested without a browser: scripts/test-thank-you.mjs. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && root === window) api.start(window);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  // the prices are the ones in src/lib/plans.js; scripts/test-plans.mjs fails if this file says a different one
  var FIRM_PRICE = 199, LAWYER_PRICE = 49;

  function addMonth(d) {
    var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    var last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, last));
  }
  var dayText = function (d) { return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }); };
  var slugOf = function (v) { return /^[a-z0-9][a-z0-9-]{0,99}$/.test(v || '') ? v : ''; };

  // What the page says, as plain strings. `when` is the day of the next charge.
  function copyFor(kind, firm, when) {
    var cancel = ' You can cancel any time: write to info@lawdb.ca, or use Manage billing in your dashboard if you see it there. A plan you cancel stays on until the end of the month you have paid for.';
    if (kind === 'credits') {
      return {
        title: 'Thank you. Your credits are on their way.',
        lead: 'Your payment went through. The credits are added to your firm’s balance within a minute, and you will see the new balance at the top of the Lead Marketplace tab.',
        renews: 'Credits are a one-time purchase. Nothing renews, and you will not be charged again unless you add more.',
        button: 'Open the Lead Marketplace', href: firm ? '/account/#market/' + firm : '/account/#market',
        note: 'Stripe has emailed you a receipt. Credits are used only when you unlock an inquiry.',
      };
    }
    if (kind === 'lawyer') {
      return {
        title: 'Thank you. Your page is on its way.',
        lead: 'Your payment went through. Your Featured lawyer page goes live within a minute, with your profile, your direct phone number and your pin on the map.',
        renews: 'Featured lawyer is $' + LAWYER_PRICE + ' CAD a month. You will be charged $' + LAWYER_PRICE + ' again on ' + when + ', and every month after that, until you cancel.' + cancel,
        button: firm ? 'See the Lawyers page' : 'Back to LawDB', href: firm ? '/' + firm + '/lawyers' : '/',
        note: 'Stripe has emailed you a receipt.',
      };
    }
    return {
      title: 'Thank you. Your firm is going Featured.',
      lead: 'Your payment went through. Your listing turns Featured within a minute: priority placement in your city and case types, your own customized page, analytics and your enquiries dashboard.',
      renews: 'Featured is $' + FIRM_PRICE + ' CAD a month. You will be charged $' + FIRM_PRICE + ' again on ' + when + ', and every month after that, until you cancel.' + cancel,
      button: 'Go to my dashboard', href: firm ? '/account/#edit/' + firm : '/account/',
      note: 'Stripe has emailed you a receipt with the amount you paid today. If your firm still says Basic after a minute, refresh your dashboard.',
    };
  }

  function start(win) {
    var doc = win.document, q = new win.URLSearchParams(win.location.search);
    var kind = ['firm', 'credits', 'lawyer'].indexOf(q.get('for')) >= 0 ? q.get('for') : 'firm';
    var c = copyFor(kind, slugOf(q.get('firm')), dayText(addMonth(new Date())));
    var put = function (id, text) { var e = doc.getElementById(id); if (e) e.textContent = text; };
    put('tyTitle', c.title); put('tyLead', c.lead); put('tyRenews', c.renews); put('tyNote', c.note);
    var b = doc.getElementById('tyGo');
    if (b) { b.textContent = c.button; b.setAttribute('href', c.href); }
    var box = doc.getElementById('tyBox');
    if (box) { box.hidden = false; box.focus(); }
    doc.title = c.title.replace(/\.$/, '') + ' | LawDB.ca';
  }

  return { addMonth: addMonth, dayText: dayText, copyFor: copyFor, slugOf: slugOf, start: start, FIRM_PRICE: FIRM_PRICE, LAWYER_PRICE: LAWYER_PRICE };
});
