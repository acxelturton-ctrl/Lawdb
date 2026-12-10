(function(){
  function setOpen(c,o){ c.classList.toggle('open',o); var t=c.querySelector('.ls-toggle'); if(t){ t.setAttribute('aria-expanded',o); t.textContent=o?'Close':'Send message'; } }
  document.addEventListener('click',function(e){
    var t=e.target.closest('.ls-toggle');
    if(t){ var c=t.closest('.lead-slim'); setOpen(c,!c.classList.contains('open')); return; }
    var a=e.target.closest('a[href^="#leadForm-"]');
    if(a){ var f=document.getElementById(a.getAttribute('href').slice(1)); var c2=f&&f.closest('.lead-slim'); if(c2){ e.preventDefault(); setOpen(c2,true); c2.scrollIntoView({behavior:'smooth',block:'center'}); } }
  });
})();

/* swipe-row arrows */
(function(){
  document.querySelectorAll('.lw-car').forEach(function(c){
    var t=c.querySelector('.lw-track'), p=c.querySelector('.lw-prev'), n=c.querySelector('.lw-next');
    if(!t||!p||!n) return;
    function upd(){ p.disabled=t.scrollLeft<4; n.disabled=t.scrollLeft+t.clientWidth>=t.scrollWidth-4; }
    p.addEventListener('click',function(){ t.scrollBy({left:-t.clientWidth*0.8,behavior:'smooth'}); });
    n.addEventListener('click',function(){ t.scrollBy({left:t.clientWidth*0.8,behavior:'smooth'}); });
    t.addEventListener('scroll',upd,{passive:true}); window.addEventListener('resize',upd); upd();
  });
})();

/* business hours: highlight today + open-now badge (firm's own timezone) */
(function(){
  var c=document.querySelector('.hours-card'); if(!c) return;
  try{
    var tz=c.getAttribute('data-tz')||'America/Toronto';
    var parts=new Intl.DateTimeFormat('en-CA',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
    var o={}; parts.forEach(function(p){o[p.type]=p.value;});
    var map={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7};
    var d=map[o.weekday], mins=(parseInt(o.hour,10)%24)*60+parseInt(o.minute,10);
    var li=c.querySelector('li[data-d="'+d+'"]'); if(!li) return;
    li.classList.add('today');
    var open=false;
    (li.getAttribute('data-iv')||'').split(';').forEach(function(iv){
      if(!iv) return; var a=iv.split('-'), s=a[0].split(':'), e=a[1].split(':');
      var sm=+s[0]*60+(+s[1]), em=+e[0]*60+(+e[1]);
      if(mins>=sm && mins<em) open=true;
    });
    var st=c.querySelector('.hc-status'); st.hidden=false;
    st.textContent=open?'Open now':'Closed now'; if(!open) st.classList.add('off');
  }catch(e){}
})();

/* ===== polish pass: header shadow, scroll reveal, image fade, back-to-top, count-up ===== */
(function(){
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hdr=document.querySelector('.site-header');
  var top=document.createElement('button'); top.type='button'; top.className='to-top'; top.setAttribute('aria-label','Back to top'); top.innerHTML='&#8593;';
  top.addEventListener('click',function(){ window.scrollTo({top:0,behavior:reduce?'auto':'smooth'}); });
  document.body.appendChild(top);
  function onScroll(){ var y=window.scrollY||0; if(hdr) hdr.classList.toggle('scrolled',y>8); top.classList.toggle('show',y>900); }
  window.addEventListener('scroll',onScroll,{passive:true}); onScroll();
  if(reduce) return;
  /* image fade for lazy images that are not loaded yet */
  document.querySelectorAll('img[loading="lazy"]').forEach(function(im){
    if(im.complete) return; im.classList.add('lz');
    var done=function(){ im.classList.add('lz-in'); }; im.addEventListener('load',done); im.addEventListener('error',done);
  });
  /* scroll reveal (only things currently below the fold) */
  if(!('IntersectionObserver' in window)) return;
  var sel='.section-head,.case-tile,.compare-card,.pillar,.news-item,.cb-col,.about-stat,.lwa-h,.lwa-lede,.guide,.services,.from-firm,.map-embed,.nearby,.lead-slim,.feat-swipe .lw-car,.cta-box,.intro';
  var vh=window.innerHeight, els=[].slice.call(document.querySelectorAll(sel)).filter(function(e){ return e.getBoundingClientRect().top>vh*0.92 && !e.closest('.lw-track'); });
  if(!els.length) return;
  var io=new IntersectionObserver(function(es){ es.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } }); },{threshold:0.08,rootMargin:'0px 0px -6% 0px'});
  els.forEach(function(e,i){ var sib=[].indexOf.call(e.parentNode.children,e); e.style.setProperty('--rvd',(Math.min(sib%4,3)*0.08)+'s'); e.classList.add('rv'); io.observe(e); });
  setTimeout(function(){ document.querySelectorAll('.rv:not(.in)').forEach(function(e){ var r=e.getBoundingClientRect(); if(r.top<window.innerHeight) e.classList.add('in'); }); },2500);
  /* hero stat count-up */
  var stats=document.querySelectorAll('.h3-stats b');
  if(stats.length){ stats.forEach(function(b){ var n=parseInt(b.textContent.replace(/\D/g,''),10); if(!n) return; var t0=null,dur=1100; b.textContent='0';
    function f(t){ if(!t0) t0=t; var p=Math.min(1,(t-t0)/dur); b.textContent=Math.round(n*(1-Math.pow(1-p,3))); if(p<1) requestAnimationFrame(f); else b.textContent=n; } requestAnimationFrame(f); }); }
})();
// The hamburger menu, for every page. Each page also wires it with a small script of its own, but the menu must not depend on that script (a browser that strips or delays inline
// scripts, a page whose own copy is missing or fails): one delegated handler here opens it, and closes it from the X, the dark area, a link inside it, or the Escape key. It only adds
// and removes the same "open" classes the pages' own scripts use, so having both is harmless. Coming back to a page with the Back button never shows it left open.
(function(){
  if (window.__lawdbMenu) return; window.__lawdbMenu = true;
  var $ = function(id){ return document.getElementById(id); };
  function set(open){
    var d = $('menuDrawer'), o = $('menuOverlay'); if (!d || !o) return;
    d.classList.toggle('open', open); o.classList.toggle('open', open);
    var t = $('menuToggle'); if (t) t.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  document.addEventListener('click', function(e){
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest('#menuToggle')) set(true);
    else if (t.closest('#menuClose') || t.closest('#menuOverlay') || t.closest('#menuDrawer a')) set(false);
  });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') set(false); });
  window.addEventListener('pageshow', function(e){ if (e.persisted) set(false); });
})();
// Once someone has signed in on this device, the site shows the member side (avatar, account panel, phone tab bar).
(function(){ try{ if(localStorage.getItem('lawdb_in')!=='1') return;
  var swap=function(){ [].forEach.call(document.querySelectorAll('a[href="/account/"]'),function(a){ if(/^\s*Sign in\s*$/.test(a.textContent)) a.textContent='My account'; });
    var s=document.createElement('script'); s.src='/lw-app.js'; s.defer=true; document.head.appendChild(s); };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',swap); else swap(); }catch(e){} })();

/* ===== Traffic counts (first-party, no cookies, no IP address or browser details kept; see the Privacy Policy) =====
   Sends nothing for anyone whose browser says Do Not Track / Global Privacy Control, nothing from the member and admin areas, and nothing from a browser the site owner has marked as theirs (lawdb_skip).
   Pages that run before this file loads queue their messages on window.lwq; they are sent from here. */
(function(){
  var queued = Array.isArray(window.lwq) ? window.lwq : []; /* a second copy of this file must not choke on the object the first one left there */
  var path = location.pathname.replace(/\/+$/,'') || '/';
  var mine = false; /* the site owner's own devices: a note in this browser, set when the admin area is opened on it (Traffic tab turns it off) */
  try{ mine = localStorage.getItem('lawdb_skip') === '1'; }catch(e){}
  var off = mine || navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true || /^\/(admin|account|api)(\/|$)/.test(path);
  function post(o){
    if(off || !o) return;
    try{
      var body = JSON.stringify(o);
      if(!(navigator.sendBeacon && navigator.sendBeacon('/api/a', new Blob([body], {type:'application/json'}))))
        fetch('/api/a', {method:'POST', headers:{'content-type':'application/json'}, body:body, keepalive:true});
    }catch(e){}
  }
  window.lwq = { push: post };
  queued.forEach(function(o){ post(o); });
  if(off) return;

  /* one page view; "fresh" marks the first page of a browser-tab visit (a note kept only in this tab, gone when it closes) */
  var host = '';
  try{ host = document.referrer ? new URL(document.referrer).hostname : ''; }catch(e){}
  if(host === location.hostname) host = '';
  var fresh;
  try{ fresh = sessionStorage.getItem('lw_s') ? 0 : 1; sessionStorage.setItem('lw_s','1'); }catch(e){ fresh = document.referrer && !host ? 0 : 1; }
  var utm = '';
  try{ utm = (new URLSearchParams(location.search).get('utm_source') || '').slice(0,30); }catch(e){}
  /* "v" marks the first look at a firm's page in this browser tab (a note kept only in this tab), so the firm's dashboard can count visitors, not just page views */
  var v = 0;
  if(/^\/firms\/[a-z0-9-]+$/.test(path)){
    try{ v = sessionStorage.getItem('lw_v:'+path) ? 0 : 1; sessionStorage.setItem('lw_v:'+path,'1'); }catch(e){ v = 1; }
  }
  post({ t:'pv', p:path, m: (window.innerWidth || screen.width) < 760 ? 1 : 0, s:fresh, r:host, u:utm, v:v });

  /* the clicks that matter on a firm page (each is counted for the firm's own dashboard) and the buttons that sell Featured */
  var NETS = { 'facebook.com':'facebook', 'fb.com':'facebook', 'instagram.com':'instagram', 'linkedin.com':'linkedin', 'x.com':'x', 'twitter.com':'x', 'youtube.com':'youtube', 'youtu.be':'youtube' };
  function net(href){
    try{ return NETS[new URL(href, location.href).hostname.split('.').slice(-2).join('.')] || ''; }catch(e){ return ''; }
  }
  function ev(name){ post({ t:'ev', e:name, p:path }); }
  var onFirm = /^\/firms\/[a-z0-9-]+$/.test(path);
  document.addEventListener('click', function(e){
    var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
    if(!el) return;
    var href = el.getAttribute('href') || '';
    if(el.hasAttribute('data-follow')) return ev('follow');
    if(el.hasAttribute('data-claim')) return ev('claim');
    if(/plan=featured/.test(href)) return ev('cta-featured');
    if(/^\/list-your-firm/.test(href)) return ev('cta-list');
    if(el.classList.contains('li-book')) return ev(el.classList.contains('li-book-off') ? 'book-locked' : 'book');
    if(/^tel:/i.test(href)) return ev('call');
    if(!onFirm && !el.closest('.li-actions')) return;
    if(/^mailto:/i.test(href)) return ev('email');
    if(el.hasAttribute('data-open-contact')) return ev('message');
    if(el.hasAttribute('data-lawdb-rating')) return ev('rate');
    if(el.hasAttribute('data-story') || el.closest('.lw-bc,.article-teaser,.from-firm') ) return ev('blog');
    if(el.classList.contains('read-link')) return ev('blog');
    if(!/^https?:/i.test(href)) return;
    var n = net(href);
    if(n && !el.closest('.lw-car,.pf-like,.nearby')) return ev('social-' + n);
    if(/google\.[a-z.]+\/maps/.test(href) || /goo\.gl\/maps|maps\.app\.goo\.gl/.test(href)){
      if(el.closest('.socials') && /review/i.test(el.textContent)) return ev('reviews');
      if(/google reviews/i.test(el.textContent)) return ev('reviews');
      return ev('directions');
    }
    if(el.closest('.lw-car,.pf-like,.nearby,.pa-grid,.pf-crumb')) return;
    try{ if(new URL(href, location.href).hostname.replace(/^www\./,'') !== location.hostname.replace(/^www\./,'')) return ev('website'); }catch(err){}
  }, true);
})();

// The menus and LawDB AI. The desktop header gets a "Lead Marketplace" link (right after For Law Firms) and the LawDB AI button (right after LawDB News); the hamburger menu gets "Lead Marketplace" (right after List Your Firm; no AI item there). The order of the rest is set by scripts/apply-menu-order.mjs.
// The help bot is the round button at the bottom right of every public page; its chat (ai-search.js, ai-search.css) is loaded on every public page. A click on
// the desktop AI button before the chat has loaded opens it as soon as it has.
(function(){
  if (/^\/(admin|account)(\/|$)/.test(location.pathname)) return;
  var SPARK = 'M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7zM19 15l.9 2.4 2.4.9-2.4.9L19 21.6l-.9-2.4-2.4-.9 2.4-.9z';
  var onMarket = /^\/marketplace\/?$/.test(location.pathname);
  var nav = document.querySelector('.desktop-nav');
  if (nav) {
    // "Lead Marketplace" goes right after "For Law Firms" and the AI button right after "LawDB News", before Sign in and the Request a Consultation button (or, on a page without those links, before the divider or at the end).
    var sep = nav.querySelector('.nav-sep');
    var put = function(anchor, el){ if (anchor) anchor.insertAdjacentElement('afterend', el); else if (sep) nav.insertBefore(el, sep); else nav.appendChild(el); };
    if (!nav.querySelector('a[href="/marketplace"]')) {
      var m = document.createElement('a'); m.href = '/marketplace'; m.textContent = 'Lead Marketplace'; if (onMarket) m.setAttribute('aria-current', 'page');
      put(nav.querySelector('a[href="/for-firms"]'), m);
    }
    if (!nav.querySelector('[data-open-ai]')) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nav-ai'; b.setAttribute('data-open-ai', '');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + SPARK + '"/></svg><span>LawDB AI</span>';
      put(nav.querySelector('a[href="/news"]') || nav.querySelector('a[href="/for-firms"]'), b);
    }
  }
  var drawer = document.getElementById('menuDrawer');
  if (drawer && !drawer.querySelector('a[href="/marketplace"]')) {
    var a = document.createElement('a'); a.href = '/marketplace'; a.textContent = 'Lead Marketplace'; if (onMarket) a.setAttribute('aria-current', 'page');
    var listFirm = drawer.querySelector('a[href="/list-your-firm"]') || drawer.querySelector('a[href="/news"]');
    if (listFirm) listFirm.insertAdjacentElement('afterend', a); else { var first = drawer.querySelector('a'); if (first) first.insertAdjacentElement('afterend', a); }
  }
  document.addEventListener('click', function(e){
    var t = e.target.closest && e.target.closest('[data-open-ai]'); if (!t) return;
    e.preventDefault();
    if (window.__lawdbAI) return; // the chat has loaded and handles it
    window.__aiOpenPending = true;
    var d = document.getElementById('menuDrawer'), o = document.getElementById('menuOverlay'); if (d) d.classList.remove('open'); if (o) o.classList.remove('open');
  });
  if (window.__lawdbAI || document.querySelector('script[src*="ai-search.js"]')) return;
  var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/ai-search.css?v=1'; document.head.appendChild(l);
  var sc = document.createElement('script'); sc.src = '/ai-search.js?v=1'; sc.defer = true; document.head.appendChild(sc);
})();

// Location: nothing is asked when a page opens. The search box has a "Lawyers near me" row that asks; if the browser already allows location here, the position is
// refreshed quietly. It all stays in the browser (locate.js, tested by scripts/test-locate.mjs); the search box (suggest.js) and the Find page use it.
(function(){
  if (/^\/(admin|account)(\/|$)/.test(location.pathname) || window.top !== window.self) return;
  if (window.LawdbLocation || document.querySelector('script[src*="locate.js"]')) return;
  var sc = document.createElement('script'); sc.src = '/locate.js?v=2'; sc.defer = true; document.head.appendChild(sc);
})();

// The analytics choice: Google's tag is loaded only after a visitor taps Accept on a small bar (consent.js, tested by scripts/test-consent.mjs).
(function(){
  if (/^\/(admin|account)(\/|$)/.test(location.pathname) || window.top !== window.self) return;
  if (window.LawdbConsent || document.querySelector('script[src*="consent.js"]')) return;
  var sc = document.createElement('script'); sc.src = '/consent.js?v=2'; sc.defer = true; document.head.appendChild(sc);
})();

/* ===== Lead Marketplace: anything marked data-market-open stays hidden until the admin has opened the marketplace (and what is marked data-market-closed is hidden then) (GET /api/marketplace/status, cached for a minute).
   The value is how to show it ("flex", "block", or empty). Nothing is sent: it only asks whether it is open (and how many inquiries are waiting: a number). */
(function(){
  var els = document.querySelectorAll('[data-market-open]'), gone = document.querySelectorAll('[data-market-closed]');
  if (!(els.length + gone.length) || !window.fetch) return;
  fetch('/api/marketplace/status').then(function(r){ return r.json(); }).then(function(s){
    if (!s || !s.open) return;
    for (var i = 0; i < els.length; i++) { els[i].hidden = false; var d = els[i].getAttribute('data-market-open'); if (d) els[i].style.display = d; }
    for (var j = 0; j < gone.length; j++) gone[j].hidden = true;
    // how many inquiries are waiting (a number, never an inquiry): [data-market-count] gets "1 inquiry" / "2 inquiries", [data-market-some] shows when there is one or more, [data-market-none] when there is none
    var n = Number(s.available) || 0, label = n === 1 ? '1 inquiry' : n + ' inquiries';
    [].forEach.call(document.querySelectorAll('[data-market-count]'), function(el){ el.textContent = label; });
    [].forEach.call(document.querySelectorAll('[data-market-some]'), function(el){ el.hidden = !(n > 0); });
    [].forEach.call(document.querySelectorAll('[data-market-none]'), function(el){ el.hidden = n > 0; });
    // the prices and rules the admin has set (public: they are on every inquiry), so the Lead Marketplace page never shows a stale number. The page carries the usual ones as text.
    var say = function(sel, v){ if (v === undefined || v === null || v === '') return; [].forEach.call(document.querySelectorAll(sel), function(el){ el.textContent = v; }); };
    if (s.prices && typeof s.prices === 'object') {
      var all = [];
      Object.keys(s.prices).forEach(function(k){ var v = Number(s.prices[k]); if (v > 0) { all.push(v); say('[data-market-price="' + k + '"]', v); } });
      if (all.length) { say('[data-market-minprice]', Math.min.apply(null, all)); say('[data-market-maxprice]', Math.max.apply(null, all)); }
    }
    if (s.rules) { say('[data-market-discount]', s.rules.discountPercent); say('[data-market-hours]', s.rules.fullHours); say('[data-market-expiry]', s.rules.expiryDays); }
    // [data-market-free] (firms that pay for Featured unlock at no cost) shows only while the admin has that switched on
    [].forEach.call(document.querySelectorAll('[data-market-free]'), function(el){ el.hidden = !s.featuredFree; });
  }).catch(function(){});
})();
