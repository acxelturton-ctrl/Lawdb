/* LawDB smart search: the search box of the home page and the Find Your Lawyer page (LawdbSuggest), and the brain behind it (LawdbSearch), which the map's own box uses too (lawdb-map.js).
   LawdbSuggest(input, box, { root, onPick(query), near, max })
   What it understands (26 December 2026, the owner: "make it top tier, up to par with some of the best search bars in the world"; scripts/test-search-brain.mjs):
   - "family lawyer in Ottawa": a practice area and a city or province, in everyday words too ("I got fired in Calgary", "hit by a car") and in French ("avocat divorce Montreal")
   - a firm by its name, whole or in part, in any order, with its city, without the spaces, or with a letter wrong. A firm with several offices is ONE row with its cities beside it (`of`, `om`
     on the firm list: src/lib/firm-groups.js)
   - any lawyer a firm's page names, the areas of law firms list ("charity law"), the languages they speak ("Punjabi family lawyer in Surrey") and the guides: /api/search-index
     (src/lib/search-index.js), fetched with the first letters typed
   - spelling: a misspelled practice area or city is corrected, and the box says so
   - onPick(query) runs a full search; default sends people to find-lawyers?q=
   - a town with no firm of its own (Keswick) is answered with the firms nearest to it: onPlace(label, caseId) runs that search, default sends people
     to find-lawyers?near=Keswick, ON; "near me" asks the browser for the location: onNear({lat,lng}, caseId), default goes to find-lawyers?near=me
   What a visitor searched for lately is kept in this browser tab only, and never sent anywhere.
   Look and feel lives in lawdb-search.css (class names ls-*). */
(function(){
  var CASES=[
    {id:'injury',label:'Personal Injury',plural:'Personal injury lawyers',say:'personal injury lawyer',words:['personal injury','injury','injuries','injured','car accident','accident','slip and fall','whiplash','collision','wrongful death','insurance claim','hit by a car','hit by car','car crash','crash','rear ended','got hurt','hurt','slipped','dog bite','concussion','brain injury','medical malpractice','malpractice','long term disability','blessure','blessures']},
    {id:'family',label:'Family Law',plural:'Family lawyers',say:'family lawyer',words:['family law','family','divorce','divorced','divorcing','separation','separated','separating','custody','child custody','child support','spousal support','spousal','alimony','my ex','ex wife','ex husband','husband left','wife left','leaving my husband','leaving my wife','prenup','prenuptial','cohabitation','adoption','guardianship','parenting','droit de la famille','famille','pension alimentaire']},
    {id:'criminal',label:'Criminal Defence',plural:'Criminal defence lawyers',say:'criminal defence lawyer',words:['criminal defence','criminal defense','criminal','dui','impaired driving','drunk driving','impaired','assault','sexual assault','drug charge','charged','charges','charge','defence','defense','bail','arrested','arrest','theft','shoplifting','fraud','probation','record suspension','pardon','droit criminel','droit penal','criminel','penal']},
    {id:'realestate',label:'Real Estate',plural:'Real estate lawyers',say:'real estate lawyer',words:['real estate','property','buying a home','selling a home','buying a house','selling a house','buy a house','sell a house','buy a home','sell a home','first home','house','home','condo','closing','mortgage','refinance','refinancing','title transfer','immobilier','droit immobilier']},
    {id:'wills',label:'Wills & Estates',plural:'Wills & estates lawyers',say:'wills and estates lawyer',words:['wills and estates','wills','will','estate','estates','power of attorney','probate','poa','executor','inheritance','inherit','passed away','elder law','elder abuse','senior financial abuse','testament','testaments','succession','successions']},
    {id:'business',label:'Business Law',plural:'Business lawyers',say:'business lawyer',words:['business','corporate','commercial','incorporation','incorporate','incorporating','contract','contracts','startup','shareholder','partnership agreement','franchise','start a business','starting a business','droit des affaires','affaires','entreprise']},
    {id:'immigration',label:'Immigration',plural:'Immigration lawyers',say:'immigration lawyer',words:['immigration','visa','visas','permanent resident','permanent residence','pr card','citizenship','refugee','asylum','work permit','study permit','express entry','sponsorship','spousal sponsorship','deportation','deported']},
    {id:'employment',label:'Employment Law',plural:'Employment lawyers',say:'employment lawyer',words:['employment','wrongful dismissal','dismissal','fired','got fired','laid off','lost my job','terminated','severance','workplace','harassment','unpaid wages','labour','labor','droit du travail','travail','congediement']},
    {id:'traffic',label:'Traffic Tickets',plural:'Traffic ticket lawyers',say:'traffic ticket lawyer',words:['traffic ticket','traffic','speeding','speeding ticket','ticket','tickets','demerit points','demerit','careless driving','stunt driving','parking violation','parking ticket','contravention']},
    {id:'litigation',label:'Civil Litigation',plural:'Civil litigation lawyers',say:'civil litigation lawyer',words:['civil litigation','litigation','lawsuit','sue','sued','suing','being sued','civil','dispute','small claims','breach of contract','owes me money','defamation','litige','poursuite']}
  ];
  var BYID={}; CASES.forEach(function(c){ BYID[c.id]=c; });
  var PROV_NAME={ON:'Ontario',QC:'Quebec',BC:'British Columbia',AB:'Alberta',MB:'Manitoba',SK:'Saskatchewan',NS:'Nova Scotia',NB:'New Brunswick',NL:'Newfoundland and Labrador',PE:'Prince Edward Island'};
  var PROV_WORDS={'ontario':'ON','british columbia':'BC','bc':'BC','alberta':'AB','manitoba':'MB','saskatchewan':'SK','nova scotia':'NS','new brunswick':'NB','newfoundland and labrador':'NL','newfoundland':'NL','prince edward island':'PE','pei':'PE','quebec province':'QC'};
  var CITY_ALIASES={'sudbury':'Greater Sudbury|ON','quebec':'Quebec City|QC'};
  function set(words){ var o={}; words.split(' ').forEach(function(w){ o[w]=1; }); return o; }
  var FILLER=set('lawyer lawyers attorney attorneys a an the i need needs find finding looking look for to hire firm firms near me in of my get want help with and at around within on qc ab mb avocat avocats avocate avocates');
  // the rest of a sentence: never a name and never a town ("I was ... yesterday, who can help")
  var STORY=set('am is are was were been be got have has had who whom what which when where why how can could should would do does did it this that these those by from after before because over about just really very please hello best good top cheap affordable free someone somebody anyone us we our he she they his her speak speaks speaking spoken cost costs much many price fee fees consultation today yesterday now open law laws legal de du des la le les un une je cherche pour mon ma mes droit');
  // languages as people type them -> as firms list them
  var LANGS={french:'French',francais:'French',francophone:'French',spanish:'Spanish',espanol:'Spanish',punjabi:'Punjabi',panjabi:'Punjabi',hindi:'Hindi',urdu:'Urdu',gujarati:'Gujarati',tamil:'Tamil',bengali:'Bengali',bangla:'Bengali',arabic:'Arabic',farsi:'Farsi',persian:'Farsi',mandarin:'Mandarin',chinese:'Mandarin',cantonese:'Cantonese',korean:'Korean',japanese:'Japanese',vietnamese:'Vietnamese',tagalog:'Tagalog',filipino:'Tagalog',russian:'Russian',ukrainian:'Ukrainian',polish:'Polish',portuguese:'Portuguese',italian:'Italian',greek:'Greek',turkish:'Turkish',hebrew:'Hebrew',swahili:'Swahili',dutch:'Dutch',german:'German',romanian:'Romanian',somali:'Somali',amharic:'Amharic'};
  function norm(s){ return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/[.,'’]/g,' ').replace(/[-_\/]/g,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }
  function has(pad,w){ return pad.indexOf(' '+w+' ')!==-1; }
  function cut(pad,w){ return pad.replace(' '+w+' ',' '); }
  function words(s){ return s.split(' ').filter(Boolean); }
  var WORDS=[], VOC={}; CASES.forEach(function(c){ c.words.forEach(function(w){ WORDS.push({id:c.id,w:norm(w)}); words(norm(w)).forEach(function(x){ if(x.length>=5) VOC[x]=1; }); }); });
  ['lawyer','lawyers','attorney','attorneys'].forEach(function(w){ VOC[w]=1; });
  WORDS.sort(function(a,b){ return b.w.length-a.w.length; });

  // how many letters are wrong, left out, added or swapped between two words; more than `max` counts as max+1
  function off(a,b,max){
    if(a===b) return 0;
    var la=a.length, lb=b.length, i, j; if(Math.abs(la-lb)>max) return max+1;
    var p2=[], p1=[], cur; for(j=0;j<=lb;j++) p1[j]=j;
    for(i=1;i<=la;i++){
      cur=[i]; var low=i;
      for(j=1;j<=lb;j++){
        var c=a.charAt(i-1)===b.charAt(j-1)?0:1, v=Math.min(p1[j]+1,cur[j-1]+1,p1[j-1]+c);
        if(i>1&&j>1&&a.charAt(i-1)===b.charAt(j-2)&&a.charAt(i-2)===b.charAt(j-1)) v=Math.min(v,p2[j-2]+1);
        cur[j]=v; if(v<low) low=v;
      }
      if(low>max) return max+1;
      p2=p1; p1=cur;
    }
    return Math.min(p1[lb],max+1);
  }
  function slack(t){ return t.length>=8?2:t.length>=4?1:0; }
  // every word typed is the start of a word in the name (a word of one or two letters is the whole word); from four letters it may be a letter off: how many are off, -1 when one is missing
  function nameHit(toks,ws){
    var sum=0;
    for(var i=0;i<toks.length;i++){
      var t=toks[i], best=9;
      for(var j=0;j<ws.length&&best;j++){
        var w=ws[j];
        if(t.length<3?w===t:w.indexOf(t)===0){ best=0; break; }
        var m=slack(t); if(m&&w.charAt(0)===t.charAt(0)) best=Math.min(best,off(t,w,m),off(t,w.slice(0,t.length),m)+(w.length>t.length?0.5:0));
        if(best>m) best=9;
      }
      if(best===9) return -1;
      sum+=best;
    }
    return sum;
  }
  function rank(a,b){ return ((b.featured?1:0)-(a.featured?1:0)) || (b.rating-a.rating) || (b.count-a.count); }
  function hasCase(f,id){ return (f.caseTypes||[]).indexOf(id)!==-1; }

  /* ================= the brain: a firm list in, answers out; it never touches the page ================= */
  window.LawdbSearch=function(list){
    var E={firms:list,cities:[],bySlug:{},index:null}, names=[], known={}, cityWord={}, seen={}, people=[], topics=[], langs={}, guides=[], cases=[];
    function person(name,f,page,title,pic){ var ws=words(norm(name)); people.push({n:name,w:ws,f:f,a:page||'',t:title||'',p:!pic?'':/^(\/|https:)/.test(pic)?pic:'/img/'+pic}); ws.forEach(function(w){ known[w]=known[w]||0; }); }
    function addPeople(f){ (f.lp||[]).forEach(function(l){ person(l.n,f,l.a,l.t,l.p); }); }
    list.forEach(function(f){
      var n=norm(f.name), ws=words(n); names.push({f:f,n:n,w:ws,s:n.replace(/ /g,'')}); E.bySlug[f.slug]=f;
      ws.forEach(function(w,i){ if(ws.indexOf(w)===i) known[w]=(known[w]||0)+1; });
      var k=f.city+'|'+f.province; if(!seen[k]){ seen[k]=1; var cn=norm(f.city); if(PROV_WORDS[cn]&&cn!=='quebec') return addPeople(f); /* a firm that gives its province as its city: "wills in Ontario" is the province */ E.cities.push({c:f.city,p:f.province,n:cn}); words(cn).forEach(function(w){ if(w.length>=5) cityWord[w]=1; }); }
      addPeople(f);
    });
    E.cities.sort(function(a,b){ return b.n.length-a.n.length; });
    // an office in a town where nobody else is listed: the town counts as a word of the firm's name
    names.forEach(function(x){ (x.f.of||[]).forEach(function(o){ if(!seen[o.c+'|'+o.p]) x.w=x.w.concat(words(norm(o.c))); }); });
    // the lawyers, areas of law, languages and guides, once /api/search-index has arrived
    E.learn=function(ix){
      if(!ix||!Array.isArray(ix.firms)||E.index) return;
      E.index=ix; var at=ix.firms.map(function(s){ return E.bySlug[s]; }), have={};
      people.forEach(function(p){ have[p.f.slug+'|'+p.w.join(' ')]=1; });
      (ix.people||[]).forEach(function(p){ var f=at[p[1]]; if(f&&!have[f.slug+'|'+norm(p[0])]) person(p[0],f,p[2]||'','',p[3]); });
      topics=(ix.areas||[]).map(function(a){ return {l:a[0],w:words(norm(a[0])),f:a.slice(1).map(function(i){ return at[i]; }).filter(Boolean)}; });
      Object.keys(ix.langs||{}).forEach(function(l){ langs[l]=ix.langs[l].map(function(i){ return at[i]; }).filter(Boolean); });
      cases=(ix.cases||[]).map(function(c){ var o={t:c[0],a:c[1],n:c[2]||0,f:c[3].map(norm),l:(c[5]||[]).map(function(s){ return E.bySlug[s]; }).filter(Boolean)}; o.q=c[4].map(function(q,i){ return {t:q,a:c[1]+'#q'+(i+1),w:words(norm(q)),c:o}; }); return o; });
      guides=(ix.guides||[]).map(function(g){ return {t:g[0],a:g[1],w:words(norm(g[0]))}; });
    };
    E.cityObj=function(name,prov){ for(var i=0;i<E.cities.length;i++){ if(E.cities[i].c===name&&E.cities[i].p===prov) return E.cities[i]; } return null; };

    function read(q){
      var pad=' '+q+' ', nm=pad, i, k, r={q:q,kase:null,city:null,prov:null,lang:null,near:/ (near me|nearby|close to me|around me) /.test(pad),rest:'',fixed:null};
      function place(w){ pad=cut(pad,w); nm=cut(nm,w); }
      for(i=0;i<WORDS.length;i++){ if(has(pad,WORDS[i].w)){ r.kase=WORDS[i].id; r.word=WORDS[i].w; pad=cut(pad,WORDS[i].w); break; } }
      for(i=0;i<E.cities.length;i++){ if(E.cities[i].n.length>2&&has(pad,E.cities[i].n)){ r.city=E.cities[i]; place(E.cities[i].n); break; } }
      if(!r.city){ for(k in CITY_ALIASES){ if(has(pad,k)){ var a=CITY_ALIASES[k].split('|'); r.city=E.cityObj(a[0],a[1]); if(r.city){ place(k); break; } } } }
      if(!r.city){ for(k in PROV_WORDS){ if(has(pad,k)){ r.prov=PROV_WORDS[k]; place(k); break; } } }
      words(pad).some(function(t){ if(!LANGS.hasOwnProperty(t)) return false; r.lang=LANGS[t]; place(t); return true; });
      if(r.near) nm=nm.replace(/ (near me|nearby|close to me|around me) /,' ');
      r.toks=words(nm).filter(function(t){ return !FILLER[t]; });                 // what could be a name
      r.rest=words(pad).filter(function(t){ return !FILLER[t]&&!STORY[t]; }).join(' '); // what is left once the practice area, the place and the small words are gone
      return r;
    }
    function starts(obj,t){ for(var w in obj){ if(w.indexOf(t)===0) return true; } return false; }
    // a word that is nothing we know, but nearly a practice area or a city: "personl injury torotno"
    function correct(q){
      return words(q).map(function(t){
        if(t.length<5||FILLER[t]||STORY[t]||LANGS.hasOwnProperty(t)||starts(VOC,t)||starts(cityWord,t)||starts(known,t)) return t;
        if(E.places&&window.LawdbPlaces.suggest(t,1).length) return t; // a town we have no firm in
        var best=t, bd=9;
        (E.places?[cityWord,VOC]:[VOC]).forEach(function(set){ for(var w in set){ if(w.charAt(0)!==t.charAt(0)) continue; var d=off(t,w,slack(t)); if(d<=slack(t)&&d<bd){ bd=d; best=w; } } });
        return best;
      }).join(' ');
    }
    E.parse=function(raw){
      var r=read(norm(raw)); if(!r.q||!r.rest) return r;
      var c=correct(r.q); if(c===r.q) return r;
      var r2=read(c); if((r2.kase&&!r.kase)||(r2.city&&!r.city)||r2.rest.length<r.rest.length){ r2.fixed=c; return r2; }
      return r;
    };
    // the same search in the words the results page knows: "I got fired in calgary" -> "employment lawyer in Calgary"
    E.say=function(p){ return p.kase&&(p.city||p.prov)?BYID[p.kase].say+' in '+(p.city?p.city.c:PROV_NAME[p.prov]):p.city?p.city.c:p.kase?BYID[p.kase].say:''; };

    /* ---------- firms by name ---------- */
    function here(o,p){ return p.city?o.c===p.city.c&&o.p===p.city.p:o.p===p.prov; }
    E.offices=function(f){ return f.of||[{c:f.city,p:f.province,a:f.handle||f.slug,s:f.slug}]; };
    E.lead=function(f){ return f.om&&E.bySlug[f.om]?E.bySlug[f.om]:f; };
    // [{ f: the firm (its main listing), s: how good (0 best), at: its office in the place typed, exact: the name begins with what was typed }]
    E.byName=function(p){
      if(p.q.length<2||(p.q.length===2&&(p.city||p.prov))) return [];
      var some=!!(p.kase||p.city||p.prov||p.lang), distinct=p.rest.length>=2||words(p.rest).length>1, flat=p.q.replace(/ /g,''), typed=p.toks.join(' '), hits=[], byLead={}, out=[];
      names.forEach(function(x){
        var s=-1, i=p.q.length<3?-1:x.n.indexOf(p.q); // two letters are a whole word of the name ("JD"), never the start of one
        if(i===0) s=0; else if(i>0&&x.n.charAt(i-1)===' ') s=1;
        else if(p.toks.length&&(!some||distinct)){ var o=nameHit(p.toks,x.w); if(o===0) s=2; else if(o>0) s=4+o; }
        if((s<0||s>3)&&flat.length>=6&&x.s.indexOf(flat)===0) s=3;
        if(s<0&&i>0&&!some) s=3.5;
        if(s<0) return;
        if(some&&!distinct&&!(s===0&&p.q.indexOf(' ')>0&&p.q.length>=8)) return; // "family lawyer in ottawa" is a search, not a name (unless a firm is called exactly that: see `weak`)
        hits.push({x:x,s:s});
      });
      var sure=hits.some(function(h){ return h.s<4; });
      hits.forEach(function(h){
        if(sure&&h.s>=4) return; // a guess at the spelling only when nothing fits as typed
        var f=E.lead(h.x.f), e=byLead[f.slug], exact=h.s===0||(!!typed&&(h.x.n+' ').indexOf(typed)===0);
        if(!e){ e=byLead[f.slug]={f:f,s:h.s,exact:exact,full:h.x.n===p.q||h.x.n===typed}; out.push(e); } else { if(h.s<e.s) e.s=h.s; e.exact=e.exact||exact; }
      });
      if(p.city||p.prov){
        out.forEach(function(e){ e.at=E.offices(e.f).filter(function(o){ return here(o,p); }); });
        var inPlace=out.filter(function(e){ return e.at.length||e.s===0; }); if(inPlace.length) out=inPlace;
      }
      return out.sort(function(a,b){ return (a.s-b.s)||rank(a.f,b.f); });
    };
    E.guess=function(l){ return l.length>0&&l[0].s>=4; };
    E.weakNames=function(p){ return !!(p.kase||p.city||p.prov||p.lang)&&p.rest.length<2; }; // names that only repeat a normal search go after its results
    /* ---------- lawyers by name ---------- */
    E.byPerson=function(p){
      if(p.q.length<3) return [];
      var toks=words(p.q).filter(function(t){ return !FILLER[t]; }), out=[], got={};
      if(!toks.length) return out;
      function look(ts,where){
        people.forEach(function(x){
          if(where&&!E.offices(E.lead(x.f)).concat(E.offices(x.f)).some(function(o){ return here(o,p); })) return;
          var o=nameHit(ts,x.w); if(o<0||(o>0&&!x.a&&ts.length<2)) return;
          if(!x.a&&ts.length<2&&ts[0].length<4) return;
          var k=x.f.slug+'|'+x.w.join(' '); if(got[k]) return; got[k]=1;
          out.push({l:x,f:x.f,off:o,sure:o===0&&(!!x.a||ts.length>1)});
        });
      }
      look(toks,false);
      if(!out.length&&(p.city||p.prov)&&p.rest.length>=3&&p.toks.length) look(p.toks,true);
      var clean=out.some(function(h){ return h.off===0; });
      return out.filter(function(h){ return !clean||h.off===0; }).sort(function(a,b){ return (a.off-b.off)||((b.l.a?1:0)-(a.l.a?1:0))||rank(a.f,b.f); });
    };
    /* ---------- firms by what they list: an area of law, a language ---------- */
    function inPlace(p){ return function(f){ return p.city?f.city===p.city.c&&f.province===p.city.p:p.prov?f.province===p.prov:true; }; }
    // the firms in the place typed; when it has none, all of them, and `far` says so
    function near(listed,p){ var l=listed.filter(function(x){ return inPlace(p)(x.f); }), any=p.city||p.prov; return {list:l.length||!any?l:listed,far:!!any&&!l.length}; }
    E.byLanguage=function(p){
      if(!p.lang||!langs[p.lang]) return null;
      var l=langs[p.lang].filter(function(f){ return !p.kase||hasCase(f,p.kase); }), wide=!l.length; if(wide) l=langs[p.lang];
      var r=near(l.map(function(f){ return {f:f}; }),p); r.list.sort(function(a,b){ return rank(a.f,b.f); }); r.wide=wide&&!!p.kase; return r;
    };
    function topicOf(toks,only){
      var got={}, out=[]; if(!toks.length) return out;
      topics.forEach(function(t){
        if(!toks.every(function(k){ return t.w.some(function(w){ return k.length<=3?w===k:w.indexOf(k)===0||(k.length>=6&&w.charAt(0)===k.charAt(0)&&off(k,w,1)<=1); }); })) return;
        t.f.forEach(function(f){ if(only&&!hasCase(f,only)) return; var e=got[f.slug]; if(!e){ out.push(got[f.slug]={f:f,l:t.l}); } else if(t.l.length<e.l.length) e.l=t.l; });
      });
      return out;
    }
    E.byTopic=function(p){
      if(!topics.length||!p.rest||p.lang) return null;
      var all=p.toks.filter(function(t){ return !STORY[t]; }), rest=words(p.rest), l=topicOf(all); if(!l.length&&p.kase) l=topicOf(rest,p.kase);
      if(!l.length||(all.length===1&&all[0].length<3)) return null;
      var r=near(l,p); r.list.sort(function(a,b){ return rank(a.f,b.f); }); r.say=(l===r.list||all.length?all:rest).join(' '); return r;
    };
    // the case page the text is about ("slipped on ice", "truck accid"): the longest phrase that was typed, or is being typed, wins. { c: the page, left: the words that matter and are not part of that phrase }
    E.casePage=function(p){
      var pad=' '+p.q+' ', ws=words(p.q), tails=ws.map(function(w,i){ return ws.slice(i).join(' '); }).filter(function(t){ return t.length>=4&&!FILLER[t]&&!STORY[t]; }), best=null, top=0, said=[];
      cases.forEach(function(c){ c.f.forEach(function(w){
        var one=words(w)[0].length, s=has(pad,w)?w.length:0;
        if(!s) tails.forEach(function(t){ if(w.indexOf(t)===0&&(t.length>one||one===w.length)) s=Math.max(s,t.length-0.5); });
        if(s>top){ top=s; best=c; said=words(w); }
      }); });
      return best&&{c:best,left:words(p.rest).filter(function(t){ return !said.some(function(w){ return w.indexOf(t)===0; }); })};
    };
    // the common questions of the case pages that hold every word that matters in the text
    E.questions=function(p){
      var ts=words(p.q).filter(function(t){ return !FILLER[t]&&!STORY[t]&&t.length>2; }), out=[]; if(ts.length<2) return out;
      cases.forEach(function(c){ c.q.forEach(function(q){ if(ts.every(function(t){ return q.w.some(function(w){ return w.indexOf(t)===0; }); })) out.push(q); }); });
      return out.slice(0,3);
    };
    E.guides=function(p){
      var ts=words(p.q).filter(function(t){ return !FILLER[t]&&!STORY[t]&&t.length>2; }); if(!ts.length||(ts.length===1&&ts[0].length<5)) return [];
      return guides.filter(function(g){ return ts.every(function(t){ return g.w.some(function(w){ return w.indexOf(t)===0; }); }); }).slice(0,2);
    };
    // nothing fits: the firms and lawyers that share an unusual word with what was typed ("yiwei zhang" -> Yiwei)
    E.closest=function(p){
      var ts=p.toks.filter(function(t){ return t.length>=4&&!STORY[t]&&known.hasOwnProperty(t)&&known[t]<=6&&!VOC[t]; }), got={}, out=[]; if(!ts.length) return out;
      names.forEach(function(x){
        var r=9; ts.forEach(function(t){ if(x.w.indexOf(t)!==-1) r=Math.min(r,known[t]); }); if(r===9) return;
        var f=E.lead(x.f); if(!got[f.slug]){ got[f.slug]=1; out.push({f:f,r:r}); }
      });
      return out.sort(function(a,b){ return (a.r-b.r)||rank(a.f,b.f); }).slice(0,3);
    };
    // What Enter and the Search button do with the text: { go } a page, { stay } the list in the box is the answer, { q } a search the results page understands, null: nothing special
    E.answer=function(raw){
      var p=E.parse(raw); if(!p.q) return null;
      var who=E.byPerson(p), f=E.byName(p), weak=E.weakNames(p), t=p.rest&&!weak?E.byTopic(p):null;
      if(E.guess(f)&&t&&t.list.length) f=[];
      if(who.length===1&&(who[0].sure||(!f.length&&who[0].off===0&&!p.kase&&!p.city&&!p.prov))&&!(f.length&&f[0].full)) return {go:who[0].l.a||who[0].f.handle||who[0].f.slug};
      if(f.length&&!weak){
        var one=f.length===1||(f[0].full&&!f[1].full);
        if(one&&(f[0].exact||f[0].s<=3)) return {go:f[0].at&&f[0].at.length===1?f[0].at[0].a:f[0].f.handle||f[0].f.slug};
        if(!p.kase||!(p.city||p.prov)) return {stay:true};
      }
      if(p.lang&&langs[p.lang]) return {stay:true};
      if(t&&t.list.length&&!(p.kase&&(p.city||p.prov))) return {stay:true};
      if(who.length&&!p.kase&&!p.city&&!p.prov) return {stay:true};
      if(p.kase&&(p.city||p.prov)) return {q:E.say(p)};
      if(p.kase&&(!p.rest||p.fixed)) return {q:E.say(p)};
      if(!p.city&&!p.prov){ var page=E.casePage(p); if(page&&(!p.kase||!page.left.length)) return {go:page.c.a}; } // "breath test", "slipped on ice": no practice area has that name, a page does
      return null;
    };
    return E;
  };

  /* ================= the box ================= */
  var POPULAR=[['family','Ottawa','ON'],['immigration','Vancouver','BC'],['realestate','Toronto','ON'],['business','Calgary','AB']];
  function ico(stroke,path){ return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="'+stroke+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>'; }
  var ICON={
    search:ico('#5f5f5f','<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
    pin:ico('#5f5f5f','<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    near:ico('#e2bd6a','<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>'),
    past:ico('#5f5f5f','<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>'),
    steps:ico('#c9a050','<path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M12 7h8M12 13h8M12 19h8"/>'),
    guide:ico('#5f5f5f','<path d="M6 3h9l4 4v14H6z"/><path d="M9.5 11.5h6M9.5 15.5h6"/>'),
    chat:ico('#c9a050','<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>')
  };
  function esc(t){ return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function plural(n){ return n+' firm'+(n===1?'':'s'); }
  // the letters that were typed, underlined in the name
  function lit(text,toks){
    if(!toks||!toks.length) return esc(text);
    return String(text).split(/(\s+)/).map(function(w){
      var lead=(w.match(/^[^A-Za-z0-9\u00c0-\u024f]*/)||[''])[0], body=w.slice(lead.length), n=norm(body), hit=0;
      toks.forEach(function(t){ if(n&&n.indexOf(t)===0) hit=Math.max(hit,t.length); });
      return hit?esc(lead)+'<mark>'+esc(body.slice(0,hit))+'</mark>'+esc(body.slice(hit)):esc(w);
    }).join('');
  }
  /* lately searched: this browser tab only */
  var RECENT='lawdb.recent';
  function recent(){ try{ var l=JSON.parse(sessionStorage.getItem(RECENT)||'[]'); return Array.isArray(l)?l.filter(function(x){ return x&&typeof x.t==='string'; }).slice(0,4):[]; }catch(e){ return []; } }
  function remember(t,a){ if(!t||t.length>80) return; try{ sessionStorage.setItem(RECENT,JSON.stringify([a?{t:t,a:a}:{t:t}].concat(recent().filter(function(x){ return x.t.toLowerCase()!==t.toLowerCase(); })).slice(0,4))); }catch(e){} }

  window.LawdbSuggest=function(input,box,opt){
    opt=opt||{};
    var root=opt.root||'', firms=null, E=null, pending=null, items=[], active=-1, seq=0, all=false, field=input.closest('.ls-field');
    var clearBtn=field&&field.querySelector('.ls-x');
    input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-expanded','false');
    if(box.id) input.setAttribute('aria-controls',box.id);
    box.setAttribute('role','listbox');

    function load(){
      if(pending) return pending;
      pending=(typeof opt.firms==='function'?Promise.resolve(opt.firms()):opt.firms?Promise.resolve(opt.firms):fetch(root+'firms_data.json').then(function(r){return r.json();})).then(function(d){
        firms=d; E=window.LawdbSearch(d);
        return d;
      });
      pending.catch(function(){ pending=null; }); // the next letter tries again
      return pending;
    }
    // lawyers, areas of law, languages and guides: with the first letters typed, once
    var indexP=null;
    function loadIndex(){
      if(!indexP) indexP=(opt.index?Promise.resolve(opt.index):typeof fetch==='function'?fetch(root+'api/search-index').then(function(r){ if(!r.ok) throw new Error('index '+r.status); return r.json(); }):Promise.reject(new Error('no fetch')))
        .then(function(ix){ return load().then(function(){ E.learn(ix); }); }).catch(function(){ indexP=null; });
      return indexP;
    }
    /* ---------- where the visitor is: kept in this tab by locate.js (or by "Lawyers near me"), never sent anywhere ---------- */
    function here(){
      try{ var k=JSON.parse(sessionStorage.getItem('lawdb.near')||'null'); if(k&&typeof k.lat==='number'&&typeof k.lng==='number'&&Date.now()-k.t<1800000) return k; }catch(e){}
      return null;
    }
    function kmBetween(a,b,c,d){ var r=Math.PI/180,x=(c-a)*r,y=(d-b)*r,h=Math.sin(x/2)*Math.sin(x/2)+Math.cos(a*r)*Math.cos(c*r)*Math.sin(y/2)*Math.sin(y/2); return 6371*2*Math.asin(Math.min(1,Math.sqrt(h))); }
    var centers=null;
    function cityCenters(){
      if(centers||!firms) return centers;
      var m={}; firms.forEach(function(f){ if(typeof f.lat!=='number'||typeof f.lng!=='number') return; var k=f.city+'|'+f.province,c=m[k]||(m[k]={c:f.city,p:f.province,lat:0,lng:0,n:0}); c.lat+=f.lat; c.lng+=f.lng; c.n++; });
      centers=Object.keys(m).map(function(k){ var c=m[k]; return {c:c.c,p:c.p,lat:c.lat/c.n,lng:c.lng/c.n}; });
      return centers;
    }
    // the city (one we list) closest to the visitor, when one is within 120 km
    function nearestCity(){
      var h=here(); if(!h||!firms) return null;
      var best=null,bd=1e9; cityCenters().forEach(function(c){ var d=kmBetween(h.lat,h.lng,c.lat,c.lng); if(d<bd){ bd=d; best=c; } });
      return best&&bd<=120?{c:best.c,p:best.p,km:bd}:null;
    }
    function cityObj(name,prov){ return E?E.cityObj(name,prov):null; }
    /* towns without a firm of their own: places.json is fetched the first time someone types a place we do not list */
    var placesP=null, placesOK=false;
    function loadPlaces(){
      if(placesP) return placesP;
      placesP=new Promise(function(res,rej){
        function go(){ window.LawdbPlaces.load(root).then(function(){ placesOK=true; res(); },rej); }
        if(window.LawdbPlaces) return go();
        var sc=document.createElement('script'); sc.src=root+'lawdb-places.js?v=2'; sc.onload=go; sc.onerror=function(){ rej(new Error('places')); };
        document.head.appendChild(sc);
      }).catch(function(){ placesP=null; });
      return placesP;
    }
    function closestInfo(pl,kase){
      var r=window.LawdbPlaces.nearest(firms,pl.lat,pl.lng,{caseId:kase,max:1,minCase:1});
      return r.list.length?{f:r.list[0].f,km:r.list[0].km}:null;
    }
    function kmText(d){ return (d<10?d.toFixed(1):Math.round(d))+' km'; }
    // places for a typed fragment that are not already one of our firm cities
    function placeRows(frag,kase){
      if(!placesOK||!frag||frag.length<3) return [];
      return window.LawdbPlaces.suggest(frag,6).filter(function(pl){ return !cityObj(pl.name,pl.prov); }).slice(0,4);
    }
    function rowPlace(pl,kase){
      var info=closestInfo(pl,kase), what=kase?BYID[kase].plural:'Lawyers';
      return '<div class="ls-i" role="option" data-k="place" data-place="'+esc(pl.label)+'" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.pin+'</span><span class="ls-t"><b>'+esc(pl.label)+'</b><small>'+esc(what)+' nearest to '+esc(pl.name)+'</small></span>'+(info?'<span class="ls-r">closest '+kmText(info.km)+'</span>':'')+'</div>';
    }
    function inCity(f,c){ return f.city===c.c&&f.province===c.p; }
    function cnt(pred){ var n=0; firms.forEach(function(f){ if(pred(f)) n++; }); return n; }

    /* ---------- row builders ---------- */
    function rowCombo(icon,main,sub,query,count,fill){
      return '<div class="ls-i" role="option" data-k="'+(fill?'fill':'pick')+'" data-q="'+esc(query)+'"><span class="ls-ico">'+ICON[icon]+'</span><span class="ls-t"><b>'+esc(main)+'</b><small>'+esc(sub)+'</small></span>'+(count!=null?'<span class="ls-r">'+plural(count)+'</span>':'')+'</div>';
    }
    function rowNear(kase){
      return '<div class="ls-i" role="option" data-k="near" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.near+'</span><span class="ls-t"><b>Lawyers near me</b><small>Use my location</small></span></div>';
    }
    // once the visitor has shared where they are: "Family lawyers near you", the city they are in, one tap, no second prompt
    function nearRow(kase){
      if(!here()) return rowNear(kase);
      var nc=nearestCity(), what=kase?BYID[kase].plural:'Lawyers';
      return '<div class="ls-i ls-here" role="option" data-k="near" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.near+'</span><span class="ls-t"><b>'+esc(what)+' near you</b><small>'+(nc?esc(nc.c)+', '+esc(nc.p)+' &middot; closest firms first':'Closest firms to where you are')+'</small></span></div>';
    }
    function logo(f){
      var ini=esc(f.initials||String(f.name).slice(0,2).toUpperCase());
      var u=f.logoUrl||(f.type==='logo'&&f.src?root+f.src:'');
      return '<span class="ls-logo" style="background:#3a3a3a">'+ini+(u?'<img src="'+esc(u)+'" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()" style="background:'+(f.dark?'#2a2a2a':'#fff')+'">':'')+'</span>';
    }
    function tagOf(f,kase){ return (kase&&hasCase(f,kase))?BYID[kase].label:((f.tags&&f.tags[0])||'Law firm'); }
    function where(o){ return esc(o.c)+(o.p?', '+esc(o.p):''); }
    // one firm: its name, and where it is beside it. x: { kase, toks, why: what it is listed for, at: the one of its offices to open }
    function rowFirm(f,x){
      x=x||{}; var at=x.at, of=f.of, spot=at&&at.s&&E.bySlug[at.s]||f, n=of?of.length:0;
      var sub=at?where(at)+' &middot; 1 of '+n+' offices':(n?n+' offices':where({c:f.city,p:f.province}))+' &middot; '+esc(x.why||tagOf(f,x.kase));
      var rate=n&&!at?'':(!at||at.s)&&spot.count>0?'<span class="ls-r ls-rate"><b>&#9733; '+Number(spot.rating).toFixed(1)+'</b> ('+spot.count+')</span>':'';
      return '<a class="ls-i ls-firm'+(f.featured?' is-feat':'')+'" role="option" data-k="firm" href="'+root+esc(at?at.a:f.handle||f.slug)+'">'+logo(f)+
        '<span class="ls-t"><b><span>'+lit(f.name,x.toks)+'</span>'+(f.featured?'<em class="ls-feat">Featured</em>':'')+'</b><small>'+sub+'</small></span>'+rate+'</a>'+
        (n&&!at?'<div class="ls-offs">'+of.slice(0,6).map(function(o){ return '<a class="ls-i ls-pill" role="option" data-k="firm" href="'+root+esc(o.a)+'" aria-label="'+esc(f.name)+', '+where(o)+'">'+where(o)+'</a>'; }).join('')+(n>6?'<a class="ls-i ls-pill" role="option" data-k="firm" href="'+root+esc(f.handle||f.slug)+'#pfOffices">+'+(n-6)+' more</a>':'')+'</div>':'');
    }
    function initials(name){ return String(name).split(/\s+/).filter(Boolean).slice(0,2).map(function(w){ return w.charAt(0); }).join('').toUpperCase(); }
    // a lawyer: their own page when they have one, otherwise the page of the firm that names them
    function rowLawyer(h,toks){
      var l=h.l, f=h.f;
      return '<a class="ls-i ls-firm ls-lawyer" role="option" data-k="firm" href="'+root+esc(l.a||f.handle||f.slug)+'"><span class="ls-pic">'+esc(initials(l.n))+(l.p?'<img src="'+esc(l.p)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'')+'</span>'+
        '<span class="ls-t"><b><span>'+lit(l.n,toks)+'</span></b><small>'+(l.t?esc(l.t)+' &middot; ':'')+esc(f.name)+', '+esc(f.city)+'</small></span></a>';
    }
    // a case page ("Divorce in Canada"), and one of its common questions, which opens on the answer
    function rowCase(c){ return '<a class="ls-i ls-case" role="option" data-k="firm" href="'+root+esc(c.a)+'"><span class="ls-ico">'+ICON.steps+'</span><span class="ls-t"><b><span>'+esc(c.t)+' in Canada</span></b><small>What to do first, and '+(c.n?plural(c.n):'the firms that take these cases')+'</small></span></a>'; }
    function rowAsk(q){ return '<a class="ls-i ls-q" role="option" data-k="firm" href="'+root+esc(q.a)+'"><span class="ls-ico">'+ICON.guide+'</span><span class="ls-t"><b><span>'+esc(q.t)+'</span></b><small>Short answer, then the firms</small></span></a>'; }
    function head(t){ return '<div class="ls-h">'+t+'</div>'; }
    function allRow(label,query){ return '<div class="ls-i ls-all" role="option" data-k="pick" data-q="'+esc(query)+'"><span class="ls-t"><b>'+esc(label)+'</b></span><span class="ls-r">Enter &#8629;</span></div>'; }
    // a list that stays in the box: the first five, and a row that shows the rest
    function listRows(l,x){
      var cap=all?40:5;
      return l.slice(0,cap).map(function(e){ return rowFirm(e.f,{kase:x&&x.kase,why:e.why}); }).join('')+(l.length>cap&&!all?'<div class="ls-i ls-all" role="option" data-k="more"><span class="ls-t"><b>Show all '+l.length+' firms</b></span></div>':'');
    }
    function hint(){ return '<div class="ls-empty">No match yet. Try a city or a practice area, like <b>family lawyer in Ottawa</b>.</div><a class="ls-i" role="option" data-k="ai" data-open-ai href="'+root+'find-lawyers"><span class="ls-ico">'+ICON.chat+'</span><span class="ls-t"><b>Ask LawDB AI</b><small>Describe your situation in your own words</small></span></a>'; }

    function start(){
      var html='', past=recent();
      if(past.length) html+='<div class="ls-h ls-hx">Recent<button type="button" class="ls-clear" data-k="clear">Clear</button></div>'+past.map(function(x){
        return x.a?'<a class="ls-i" role="option" data-k="firm" href="'+root+esc(x.a)+'"><span class="ls-ico">'+ICON.past+'</span><span class="ls-t"><b>'+esc(x.t)+'</b></span></a>'
          :'<div class="ls-i" role="option" data-k="pick" data-q="'+esc(x.t)+'"><span class="ls-ico">'+ICON.past+'</span><span class="ls-t"><b>'+esc(x.t)+'</b></span></div>'; }).join('');
      html+=head('Try');
      if(opt.near!==false) html+=nearRow(null);
      var nc0=nearestCity(), cityCount=function(c,id){ return cnt(function(f){ return inCity(f,c)&&hasCase(f,id); }); };
      if(firms&&nc0&&opt.popular!==false){
        var mine=CASES.map(function(c){ return {c:c,n:cityCount(cityObj(nc0.c,nc0.p)||{c:nc0.c,p:nc0.p},c.id)}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,3);
        mine.forEach(function(x){ html+=rowCombo('search',x.c.plural+' in '+nc0.c+', '+nc0.p,'Popular where you are',x.c.say+' in '+nc0.c,x.n); });
      } else if(opt.popular!==false&&past.length<2) POPULAR.forEach(function(x){ var c=firms?cityObj(x[1],x[2]):{c:x[1],p:x[2]}; if(!c) return; html+=rowCombo('search',BYID[x[0]].plural+' in '+c.c+', '+c.p,'Popular search',BYID[x[0]].say+' in '+c.c,firms?cityCount(c,x[0]):null); });
      return html+head('Or pick a practice area')+'<div class="ls-pills">'+CASES.slice(0,8).map(function(c){ return '<div class="ls-i ls-pill" role="option" data-k="fill" data-q="'+esc(c.say+' in ')+'">'+esc(c.label)+'</div>'; }).join('')+'</div>';
    }

    // what to show for the text: the sure answers first (a lawyer, a firm), then the search it describes, then what is close to it
    function build(raw){
      if(!norm(raw)) return start();
      var p=E.parse(raw), toks=p.toks, who=E.byPerson(p), fm=E.byName(p), weak=E.weakNames(p), some=!!(p.kase||p.city||p.prov||p.lang), top='', end='', t=!weak&&p.q.length>=3?E.byTopic(p):null, asks=/\?|^\s*(how|what|when|where|can|do|does|is|should|why)\b/i.test(raw);
      if(E.guess(fm)&&t&&t.list.length) fm=[];
      var sure=who.filter(function(h){ return h.sure||(h.l.a&&p.q.length>=4); }).slice(0,4), maybe=sure.length?[]:who.slice(0,3), g=E.guides(p).map(function(x){
        return '<a class="ls-i" role="option" data-k="firm" href="'+root+esc(x.a)+'"><span class="ls-ico">'+ICON.guide+'</span><span class="ls-t"><b><span>'+lit(x.t,toks)+'</span></b><small>Guide</small></span></a>'; }).join('');
      if(sure.length&&!(fm.length&&fm[0].full)) top+=head('Lawyers')+sure.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      if(asks&&g){ top+=head('Guides')+g; g=''; }
      var page=E.casePage(p), m=p; if(page&&page.left.length<words(p.rest).length){ m=Object.create(p); m.rest=page.left.join(' '); } // the "ice" of "slipped on ice" is not a town
      var frag=m.kase&&!m.city&&!m.prov&&!m.lang?m.rest:'', mid=middle(m,fm.length>0||sure.length>0), rows=fm.slice(0,some?3:4).map(function(e){ return rowFirm(e.f,{kase:p.kase,toks:toks,at:e.at&&e.at.length===1&&e.f.of?e.at[0]:null}); }).join('');
      if(rows){
        rows=head('Law firms')+rows;
        if(some?!weak&&!(frag&&mid.places):!mid.cases) top+=rows; else end+=rows; // before a village of the same name, after a city or a practice area being typed
      }
      if(sure.length&&fm.length&&fm[0].full) end+=head('Lawyers')+sure.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      if(maybe.length) end+=head('Lawyers')+maybe.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      if(t&&t.list.length&&!mid.cases){
        t.list.forEach(function(e){ e.why=e.l; });
        var th=head('Firms that list &ldquo;'+esc(t.say)+'&rdquo; &middot; '+t.list.length+(t.far?' &middot; none in '+esc(p.city?p.city.c:PROV_NAME[p.prov])+' yet, elsewhere in Canada':''))+listRows(t.list,p);
        if(t.far||(p.kase&&(p.city||p.prov))||(!some&&fm.length)) end+=th; else top+=th;
      }
      if(g&&!(p.kase&&(p.city||p.prov)&&!p.rest)) end+=head('Guides')+g;
      // the case page: first, unless a lawyer or a firm was named, or a place was typed (then the firms there come first); its questions last, unless one of them is being asked
      var spot=p.city||p.prov||p.lang, named=sure.length>0||(fm.length>0&&fm[0].full), qs=E.questions(p), hitQ=qs.length>0&&(asks||!page||page.left.length>0), about=page?page.c:hitQ?qs[0].c:null;
      if(!hitQ) qs=about&&!spot&&!named?qs.concat(about.q.filter(function(q){ return qs.indexOf(q)===-1; })).slice(0,2):[];
      var pageRow=about?rowCase(about):'', qRows=qs.length?head('Common questions')+qs.map(rowAsk).join(''):'';
      if(named||spot) end=pageRow+(hitQ?qRows:'')+end; else if(hitQ) top=pageRow+qRows+top; else {
        // the first firms of the page, Featured first, when no firm is in the list yet
        var some3=about&&!rows&&!(t&&t.list.length)?about.l.slice(0,3):[];
        top=pageRow+(some3.length?head('Law firms')+some3.map(function(f){ return rowFirm(f,{kase:p.kase,why:about.t}); }).join(''):'')+top; end+=qRows;
      }
      var html=top+mid.html+end;
      if(html.indexOf('ls-i')===-1){
        var c=E.closest(p);
        if(c.length) html=head('Closest matches')+c.map(function(e){ return rowFirm(e.f,{toks:toks}); }).join('');
        else if(p.q.length>=3&&!placesOK&&placesP) html='<div class="ls-empty">Looking for &ldquo;'+esc(p.rest||p.q)+'&rdquo;&hellip;</div>';
        else html=mid.none?mid.none+hint().slice(hint().indexOf('<a ')):hint();
      }
      return (p.fixed&&html.indexOf('ls-i')!==-1?'<div class="ls-fix">Showing results for <b>'+esc(p.fixed)+'</b></div>':'')+html;
    }
    // the search the text describes. { html, places: a town is being typed, cases: a practice area is being typed, none: what to say when nothing fits }
    function middle(p,named){
      var html='', list, i;
      var provCount=function(prov,id){ return cnt(function(f){ return f.province===prov&&(!id||hasCase(f,id)); }); };
      var cityCount=function(c,id){ return cnt(function(f){ return inCity(f,c)&&(!id||hasCase(f,id)); }); };
      if(p.lang){
        var sp=E.byLanguage(p), pl=p.city?p.city.c:p.prov?PROV_NAME[p.prov]:'';
        if(sp&&sp.list.length){
          sp.list.forEach(function(e){ e.why='Speaks '+p.lang; });
          html+=head(esc(p.lang)+'-speaking '+esc(p.kase&&!sp.wide?BYID[p.kase].plural.toLowerCase():'lawyers')+(sp.far?' &middot; none in '+esc(pl)+' yet, elsewhere in Canada':pl?' in '+esc(pl):'')+' &middot; '+plural(sp.list.length))+listRows(sp.list,p)+
            '<div class="ls-note">Firms whose website says so. Others may speak it too, so it is worth asking.</div>';
          return {html:html};
        }
      }
      if(p.kase&&p.city){
        list=firms.filter(function(f){ return inCity(f,p.city)&&hasCase(f,p.kase); });
        var note='';
        if(!list.length){ list=firms.filter(function(f){ return inCity(f,p.city); }); note=' &middot; none listed for '+esc(BYID[p.kase].label)+', showing all'; }
        list.sort(rank);
        if(p.near) html+=nearRow(p.kase);
        if(list.length){
          html+=head(esc(BYID[p.kase].label)+' in '+esc(p.city.c)+' &middot; '+plural(list.length)+(note||', Featured first'));
          html+=list.slice(0,named?3:opt.max||5).map(function(f){ return rowFirm(f.of?{name:f.name,slug:f.slug,handle:f.handle,city:f.city,province:f.province,featured:f.featured,rating:f.rating,count:f.count,tags:f.tags,caseTypes:f.caseTypes,type:f.type,src:f.src,logoUrl:f.logoUrl,initials:f.initials,dark:f.dark}:f,{kase:p.kase}); }).join('');
          html+=allRow(list.length>(opt.max||5)?'See all '+list.length+' firms':'Show these on the map',BYID[p.kase].say+' in '+p.city.c);
        }
        return {html:html};
      }
      if(p.kase&&p.prov){
        var cs=E.cities.filter(function(c){ return c.p===p.prov; }).map(function(c){ return {c:c,n:cityCount(c,p.kase)}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,6);
        html+=head(esc(BYID[p.kase].label)+' in '+esc(PROV_NAME[p.prov])+' &middot; pick a city');
        html+=rowCombo('pin',BYID[p.kase].plural+' in all of '+PROV_NAME[p.prov],'Province',BYID[p.kase].say+' in '+PROV_NAME[p.prov],provCount(p.prov,p.kase));
        html+=cs.map(function(x){ return rowCombo('pin',x.c.c+', '+x.c.p,BYID[p.kase].plural+' in '+x.c.c,BYID[p.kase].say+' in '+x.c.c,x.n); }).join('');
        return {html:html};
      }
      if(p.kase){
        var frag=p.rest, cc=E.cities.map(function(c){ return {c:c,n:cityCount(c,p.kase)}; }).filter(function(x){ return x.n>0&&(!frag||x.c.n.indexOf(frag)===0||x.c.n.indexOf(' '+frag)!==-1); }).sort(function(a,b){ return b.n-a.n; }).slice(0,6);
        var pr=placeRows(frag,p.kase), provs='';
        if(frag&&frag.length>=3) Object.keys(PROV_WORDS).forEach(function(w){ if(w.length>3&&w.indexOf(frag)===0){ var pv=PROV_WORDS[w]; provs+=rowCombo('pin',PROV_NAME[pv],BYID[p.kase].plural+' in all of '+PROV_NAME[pv],BYID[p.kase].say+' in '+PROV_NAME[pv],provCount(pv,p.kase)); } });
        if(frag&&!cc.length&&!pr.length&&!provs) return {html:'',none:placesOK?'<div class="ls-empty">We could not find a place, a firm or a lawyer called &ldquo;'+esc(frag)+'&rdquo;. Try the nearest bigger town, or <b>'+esc(BYID[p.kase].say)+' in Toronto</b>.</div>':''};
        html+=head(esc(BYID[p.kase].label)+' &middot; where are you?');
        if(!frag&&opt.near!==false) html+=nearRow(p.kase);
        var mc=!frag&&nearestCity();
        if(mc&&cityCount(cityObj(mc.c,mc.p)||{c:mc.c,p:mc.p},p.kase)>0){ cc=cc.filter(function(x){ return !(x.c.c===mc.c&&x.c.p===mc.p); }); html+=rowCombo('pin',mc.c+', '+mc.p,BYID[p.kase].plural+' in '+mc.c+' (where you are)',BYID[p.kase].say+' in '+mc.c,cityCount(cityObj(mc.c,mc.p)||{c:mc.c,p:mc.p},p.kase)); }
        html+=cc.map(function(x){ return rowCombo('pin',x.c.c+', '+x.c.p,BYID[p.kase].plural+' in '+x.c.c,BYID[p.kase].say+' in '+x.c.c,x.n); }).join('')+provs;
        html+=pr.map(function(pl){ return rowPlace(pl,p.kase); }).join('');
        return {html:html,places:!!frag};
      }
      if(p.city||p.prov){
        var scope=p.city?function(f){ return inCity(f,p.city); }:function(f){ return f.province===p.prov; };
        var nm=p.city?p.city.c:PROV_NAME[p.prov];
        var rows=CASES.map(function(c){ return {c:c,n:cnt(function(f){ return scope(f)&&hasCase(f,c.id); })}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,named?3:6);
        html+=head(esc(nm)+' &middot; what do you need?');
        html+=rows.map(function(x){ return rowCombo('search',x.c.plural+' in '+nm,'Practice area',x.c.say+' in '+nm,x.n); }).join('');
        if(p.city) html+=rowCombo('pin','All lawyers in '+p.city.c+', '+p.city.p,'Browse every practice area',p.city.c,cityCount(p.city));
        return {html:html};
      }
      /* nothing recognised yet: partial words */
      var n=p.q;
      var cl=n.length>=2?CASES.filter(function(c){ return c.words.some(function(w){ return norm(w).indexOf(n)===0; })||norm(c.label).indexOf(n)===0; }).slice(0,3):[];
      var ct=n.length>=2?E.cities.filter(function(c){ return c.n.indexOf(n)===0||c.n.indexOf(' '+n)!==-1; }).slice(0,4):[];
      var pv=n.length>=3?Object.keys(PROV_WORDS).filter(function(w){ return w.length>3&&w.indexOf(n)===0; }).map(function(w){ return PROV_WORDS[w]; }):[];
      var pls=ct.length?[]:placeRows(n,null).slice(0,named?2:4);
      if(cl.length||ct.length||pv.length||pls.length) html+=head('Suggestions');
      html+=cl.map(function(c){ return rowCombo('search',c.plural,'Practice area · add a city',c.say+' in ',cnt(function(f){ return hasCase(f,c.id); }),true); }).join('');
      html+=ct.map(function(c){ return rowCombo('pin',c.c+', '+c.p,'City · all practice areas',c.c,cityCount(c)); }).join('');
      html+=pv.map(function(v){ return rowCombo('pin',PROV_NAME[v],'Province · pick a practice area',PROV_NAME[v]+' ',provCount(v),true); }).join('');
      html+=pls.map(function(pl){ return rowPlace(pl,null); }).join('');
      return {html:html,cases:cl.length>0||ct.length>0};
    }

    /* ---------- open / close / paint ---------- */
    function sync(){ if(field) field.classList.toggle('has-val',!!input.value); }
    function close(){ box.classList.remove('open'); input.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant'); active=-1; }
    function paint(html){
      box.innerHTML=html; box.classList.add('open'); input.setAttribute('aria-expanded','true');
      items=[].slice.call(box.querySelectorAll('.ls-i')); active=-1;
      items.forEach(function(el,i){ el.id=(box.id||'ls')+'-o'+i; });
      fit();
    }
    // on a phone the keyboard covers half of the screen: the list ends where the keyboard begins
    function fit(){
      var v=window.visualViewport; if(!v||!box.getBoundingClientRect||window.innerWidth>640){ if(box.style) box.style.maxHeight=''; return; }
      var room=v.offsetTop+v.height-box.getBoundingClientRect().top-10; box.style.maxHeight=room>=180?Math.round(room)+'px':'';
    }
    // and the field moves to the top of the screen, so the answers have room under it
    function lift(){
      if(!field||!field.getBoundingClientRect||window.innerWidth>640||!window.scrollTo) return;
      var bar=document.querySelector('header'), h=bar&&/sticky|fixed/.test(getComputedStyle(bar).position)?bar.getBoundingClientRect().height:0, by=field.getBoundingClientRect().top-h-12;
      if(by>40) window.scrollTo({top:window.pageYOffset+by,behavior:'smooth'});
    }
    function render(){
      sync();
      var raw=input.value.trim(), my=++seq;
      if(!E){ if(!raw) paint(start()); else if(!box.classList.contains('open')) paint('<div class="ls-empty">Searching&hellip;</div>'); } // something to see while the firm list is on its way
      load().then(function(){ if(my!==seq) return; paint(build(raw)); }).catch(function(){ if(my===seq&&raw) close(); });
      if(raw.length<2) return;
      // the lawyers and topics, and the towns: drawn again when they arrive
      if(!E||!E.index) loadIndex().then(function(){ if(E&&E.index&&my===seq&&box.classList.contains('open')) paint(build(raw)); });
      if(raw.length>=3&&!placesOK) Promise.all([load(),loadPlaces()]).then(function(){ if(placesOK){ E.places=true; if(my===seq&&document.activeElement===input) paint(build(raw)); } }).catch(function(){});
    }
    function setActive(i){
      items.forEach(function(e){ e.classList.remove('is-active'); });
      active=i;
      if(i>=0&&items[i]){ items[i].classList.add('is-active'); input.setAttribute('aria-activedescendant',items[i].id); items[i].scrollIntoView({block:'nearest'}); }
      else input.removeAttribute('aria-activedescendant');
    }
    function pick(q){
      close(); remember(q);
      if(opt.onPick) opt.onPick(q);
      else window.location.href=root+'find-lawyers?q='+encodeURIComponent(q);
    }
    function pickPlace(label,kase){
      close();
      if(opt.onPlace) opt.onPlace(label,kase);
      else window.location.href=root+'find-lawyers?near='+encodeURIComponent(label)+(kase?'&case='+encodeURIComponent(kase):'');
    }
    function fill(q){ input.value=q; input.focus(); input.dispatchEvent(new Event('input',{bubbles:true})); }
    // what the text means, once everything it may need is here (LawdbSearch answer())
    // (a slow connection does not hold the search up: after two and a half seconds it answers with what is here)
    function answer(raw){
      var extra=Promise.all([loadIndex(),loadPlaces().then(function(){ if(E&&placesOK) E.places=true; })]), late=new Promise(function(res){ setTimeout(res,2500); });
      return Promise.race([Promise.all([load(),extra]),late]).then(function(){ return E?E.answer(raw):null; });
    }
    // the Search button (and Enter with nothing chosen): straight to the firm or lawyer that was named, the list in the box when that is the answer, otherwise `run` with a search the results page understands
    // (replace: a search that arrived in the address, ?q=, is not left behind for the Back button to run again)
    function ask(raw,run,replace){
      answer(raw).then(function(a){
        if(a&&a.go){ close(); remember(raw,a.go); if(replace) window.location.replace(root+a.go); else window.location.href=root+a.go; }
        else if(a&&a.stay){ input.focus(); render(); }
        else run(a&&a.q||raw);
      },function(){ run(raw); });
    }
    if(input.form&&!opt.onPick) input.form.addEventListener('submit',function(e){ var raw=input.value.trim(); if(!raw) return; e.preventDefault(); ask(raw,pick); });
    function locateMe(){
      var k=here(); if(k) return Promise.resolve({lat:k.lat,lng:k.lng});
      // locate.js (when it has loaded) asks the browser and counts the answer, anonymously: yes, no, or could not find; this row is now the only place that asks
      var L=window.LawdbLocation;
      if(L&&L.request) return L.request().then(function(r){ var h=here(); if(r==='yes'&&h) return {lat:h.lat,lng:h.lng}; throw r; });
      return new Promise(function(res,rej){
        if(!navigator.geolocation) return rej();
        navigator.geolocation.getCurrentPosition(function(pos){ res({lat:pos.coords.latitude,lng:pos.coords.longitude}); },function(){ rej(); },{timeout:9000,maximumAge:600000});
      });
    }
    /* "Lawyers near me": the lawyers closest to where the person is, whatever town that is. The spot stays in this browser tab (sessionStorage), never in the address. */
    function near(row){
      var kase=row.getAttribute('data-case')||null, sm=row.querySelector('small');
      if(!here()) sm.textContent='Finding where you are\u2026';
      locateMe().then(function(pos){
        close();
        if(opt.onNear){ opt.onNear(pos,kase); return; }
        if(!here()){ try{ sessionStorage.setItem('lawdb.near',JSON.stringify({lat:Math.round(pos.lat*1000)/1000,lng:Math.round(pos.lng*1000)/1000,t:Date.now()})); }catch(e){} }
        window.location.href=root+'find-lawyers?near=me'+(kase?'&case='+encodeURIComponent(kase):'');
      }).catch(function(){ sm.textContent='Location is off. No problem, type your town instead.'; });
    }

    box.addEventListener('mousedown',function(e){ if(e.target.closest&&e.target.closest('.ls-i,.ls-clear')) e.preventDefault(); });
    box.addEventListener('click',function(e){
      if(e.target.closest&&e.target.closest('.ls-clear')){ e.preventDefault(); try{ sessionStorage.removeItem(RECENT); }catch(x){} render(); return; }
      var o=e.target.closest&&e.target.closest('.ls-i'); if(!o) return;
      var k=o.getAttribute('data-k');
      if(k==='firm'){ var b=o.querySelector('b span')||o.querySelector('b'); remember(o.getAttribute('aria-label')||(b?b.textContent:''),String(o.getAttribute('href')).slice(root.length)); return; }
      if(k==='ai'){ close(); if(!window.__lawdbAI) return; e.preventDefault(); return; } // ai-search.js opens the chat (data-open-ai)
      e.preventDefault();
      if(k==='near') near(o);
      else if(k==='more'){ all=true; paint(build(input.value.trim())); }
      else if(k==='place') pickPlace(o.getAttribute('data-place'),o.getAttribute('data-case')||null);
      else if(k==='fill') fill(o.getAttribute('data-q'));
      else pick(o.getAttribute('data-q'));
    });
    input.addEventListener('input',function(){ all=false; render(); });
    input.addEventListener('focus',function(){ load().catch(function(){}); render(); lift(); });
    if(window.visualViewport&&window.visualViewport.addEventListener) window.visualViewport.addEventListener('resize',function(){ if(box.classList.contains('open')) fit(); });
    input.addEventListener('keydown',function(e){
      var open=box.classList.contains('open');
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault(); if(!open){ render(); return; }
        if(!items.length) return;
        setActive(e.key==='ArrowDown'?(active+1)%items.length:(active<=0?items.length-1:active-1));
      } else if(e.key==='Enter'){
        if(open&&active>=0){ e.preventDefault(); items[active].click(); return; }
        var raw=input.value.trim();
        if(open&&raw&&items.length&&E){
          var a=E.answer(raw), p=E.parse(raw);
          if(a){
            e.preventDefault();
            if(a.go){ close(); remember(raw,a.go); window.location.href=root+a.go; } else if(a.q) pick(a.q);
            return;
          }
          if(!p.kase&&!p.city&&!p.prov){ var first=items.filter(function(el){ return el.getAttribute('data-k')!=='near'&&el.getAttribute('data-k')!=='ai'; })[0]; if(first){ e.preventDefault(); first.click(); } }
          else if(p.kase&&!p.city&&!p.prov){ var pl=items.filter(function(el){ return el.getAttribute('data-k')==='place'; })[0]; if(pl){ e.preventDefault(); pl.click(); } }
        }
      } else if(e.key==='Escape'){ close(); }
    });
    document.addEventListener('click',function(e){
      if(e.target===input||box.contains(e.target)||(clearBtn&&clearBtn.contains(e.target))||!document.contains(e.target)) return; // a row that was just drawn over is not "outside"
      close();
    });
    if(clearBtn){
      clearBtn.addEventListener('mousedown',function(e){ e.preventDefault(); });
      clearBtn.addEventListener('click',function(){ input.value=''; input.focus(); input.dispatchEvent(new Event('input',{bubbles:true})); });
    }
    /* e.g. "family lawyer in Calgary": the example in the box is the visitor's own city once they have shared where they are */
    function localPlaceholder(){
      if(opt.placeholder===false||!here()) return;
      load().then(function(){
        var nc=nearestCity(); if(!nc) return;
        if(input.getAttribute('data-ls-ph')===null) input.setAttribute('data-ls-ph',input.getAttribute('placeholder')||'');
        if(!/^e\.g\./i.test(input.getAttribute('data-ls-ph'))) return;
        var c={c:nc.c,p:nc.p}, best=CASES.map(function(k){ return {k:k,n:cnt(function(f){ return inCity(f,c)&&hasCase(f,k.id); })}; }).sort(function(a,b){ return b.n-a.n; })[0];
        if(best&&best.n>0) input.setAttribute('placeholder','e.g. '+best.k.say+' in '+nc.c);
        if(box.classList.contains('open')&&!input.value.trim()) render();
      }).catch(function(){});
    }
    window.addEventListener('lawdb:location',localPlaceholder);
    localPlaceholder();
    sync();
    opt.api={ load:load, close:close, render:render, setVal:fill, answer:answer, ask:ask };
    return opt.api;
  };
})();
