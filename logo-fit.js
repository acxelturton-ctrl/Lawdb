/* Firm logos, wherever they are drawn: shown whole on the logo's own colour (no white frame around a coloured square), or on charcoal when it is a white drawing that cannot be seen on white.
   LIST holds what was worked out for the logos already on LawDB, by picture address; the Worker uses the same list (src/lib/logo-look.js). Both are written by scripts/scan-logos.mjs, which uses
   look() below, so nothing disagrees. A logo uploaded later is not in LIST: it is read here, in the browser. Loaded by site.js, and by the account and admin pages.
   A value: 1 = a light drawing, goes on charcoal; 2 = a photograph, fills the badge; 'rrggbb' = the logo's own background. No value = stays on white. */
(function (root) {
  var LIST = {"101kmbj":"de5721","104hjvt":"000000","109vojy":1,"10ojhta":"1d3c41","10uc7dh":"d6e03e","10uji7x":1,"10wpyij":"b85042","10zrg76":1,"116tmai":"000000","11pazqb":"ff3700","11z745h":"000000","121mvgw":1,"12ddeci":"12596a","12ezn0x":"75040a","130sjjk":1,"13d0mam":"000000","13q0ouk":"0064b1","13udt0a":2,"144p20u":1,"146cmdh":"020281","14812o5":"af2549","14rcz08":1,"15jv3rj":1,"15lca":"221e1f","15nrg30":"e56144","15q7mak":"cdc0ac","16e2wvm":"1a2040","16p1fu5":1,"16rg4dd":"f6921e","16tuk3d":"000000","16zemfd":"0c1a30","1744n3d":1,"17c0t4r":"122f08","17gmc48":"1e2041","17jfc3l":"a72035","17vzrw4":"000000","187hsux":"37452a","188eig1":"13203e","18fkkhl":1,"18jybu1":"000000","18n6ads":2,"18nrf1x":"000000","18yu6f4":"18291f","195vmuz":1,"19jcdrj":"14232d","19l0meh":"120d09","19pxgzq":"5caca5","19t5w7m":"000000","19z4ff1":"050505","1a0nbr7":"365673","1a59w6j":"0e1e30","1adpyym":"023433","1aemefi":"a7b6cc","1aervgw":1,"1au4krc":"10364b","1aw1nad":"e6e6e6","1aw2xy5":"333333","1btfut9":"151515","1btxake":"000000","1bvpji8":"2a2a2a","1ch420g":1,"1ck1md3":"000000","1ct9wmt":"1c4aa8","1cvv97l":"020202","1d0va3x":1,"1df7l5b":"000000","1di1sq9":"000000","1dltgkf":"102c43","1e38in6":"000000","1f4s2ow":"2a2a2a","1f821cq":"003360","1fdop84":2,"1fg0zlz":"003399","1g5kqg2":"691332","1ggfsoq":1,"1girnic":"811318","1gj0l1m":"cf3339","1h3zmr0":"04102a","1hb6dzi":"7c1a19","1hcun2d":"020879","1hhk1zv":"0c3d69","1hp9u9i":2,"1inq3mc":"000000","1inv4h":"012f53","1j6x3ju":"a8aaac","1jhi17e":"9e1e21","1jk116q":"282e3d","1jlkq07":1,"1jnd2u3":"0d4659","1jo96by":"52458a","1jpyvu3":1,"1k4s4n6":1,"1k9pvn5":"000000","1kgqx1v":"2a2a2a","1kvx6n0":"000000","1ldtqg9":1,"1lht6wb":"4b769a","1lxvf7f":"001a3c","1mgmviz":1,"1mphflp":"0a5692","1mrwo5e":"293a92","1mxx9g":"1f1f1f","1n3lf36":1,"1nkflwp":2,"1ns6ju":1,"1nuco58":1,"1nvcnwr":1,"1nxzr7p":"2b2b2b","1o4t0j1":"ece6ce","1ou2uw6":"000000","1p5exz0":"0e4165","1pph04b":"090a0c","1prk9py":"000000","1pt19ve":1,"1qc3bbk":"13213c","1r51t7n":1,"1r9c9jo":"0b1a2e","1rx48xz":"f89a74","1rygn9o":"081435","1ss80h4":"35738c","1tfatcy":1,"1toaa3f":"27374c","1tqxmqv":"010101","1tszs41":"001c5a","1u6wvvn":"2a2a2a","1uyt0ob":"d77b25","1vgc7es":1,"1vgf84v":"093732","1vm7jpd":1,"1vst9go":"000000","1w35jew":"176ae8","1wjt2my":1,"1wq079j":1,"1x38k31":"3c3c3c","1x6es2i":"000000","1xa8p99":"253c6e","1xcf8f5":"14273d","1xfv8ix":"aca2a3","1xn299w":"146a9a","1xnt5uy":"024c60","1y03tdg":1,"1y1ntq1":"000000","1y6jal7":1,"1y9e8a9":"000000","1yd2zyx":"4b0081","1ynmrbn":2,"1yw78dv":"3e2c22","1yzi1pd":"425a53","20iyza":"035b7f","23y7k9":1,"29yv6g":"000098","2e7tjp":"282827","2ecte7":"f0ece0","2musmr":1,"2tgylp":"242021","2ut7fq":"6b99c3","2vce20":"2a2a2a","2vgv91":"0a3c5c","2xvey1":"cdcfd2","3bpaw5":"000000","48wtmv":"00491e","4mog5m":"721301","4t4amz":"334760","51omo3":"141519","53tsn2":1,"53x348":"101010","558eov":"1d2d51","5h30uq":"060606","5q0uuq":"0d1307","5yewo":1,"634htc":"262422","63iouv":"88110d","6cxz5f":1,"74g13r":"e6141a","7etrwe":"233f88","7vyf0k":"068288","812dw2":"2a2a2a","853xtk":"0b1b2e","8riuw2":"344f7c","8rmwnd":2,"8zsf0v":"101010","9c5c2x":1,"9lpapj":"000000","at1mei":2,"bba89s":"000000","be46t1":"0f2539","bo0z5m":2,"bti1iq":"cd1740","bzni07":"042c55","c6jvb7":1,"c75ihj":"030303","c9kaz9":"cc2e2c","ca1fap":"073f5e","cbv8mq":"052724","cq3b09":"0a80be","dit8mz":"663103","dl6dy2":"000000","drqykm":"111111","dxbken":"112f49","eaocov":"8e1a1c","ehecmt":"2c3540","eicm06":"1e303d","ejsbei":2,"ezcdmm":"15305d","f65nep":2,"fqiyjl":"2a2a2a","fzklzl":"91d4d5","g0qgrj":"002d56","gqjpsp":"000000","gwesyg":"020202","hp1d73":1,"hwrxw2":1,"i3wg15":"003256","ia4z89":"253c74","iwnnft":1,"j5e6t6":"32483a","jbjg2v":"231f20","jqavy1":"2a2a2a","k545uk":"f2ede6","khxo4x":"636466","l2xzau":"0a0405","l46e4f":"3b6748","lbnv3p":"182538","lerb0n":"b5d4c9","lfzv3c":"857962","lk2yxf":"2779a2","ltzggu":"012b7d","m4ws30":"000000","mahh2o":1,"mjgf6s":"293189","n9jrw0":1,"ndh47k":"13213c","nw4tft":"005477","o30vbh":"0e2237","o3zqn3":2,"omcnk1":"0a1952","orv5ud":"0a0a0c","ow05e1":"7b3336","podwya":"333333","ptjcij":"b1976b","qaa4wi":"213853","qjvc7e":1,"qmx18a":1,"qntvkw":"2a2a2a","qsrk7i":"182756","r11efi":1,"ra04g4":"002b51","rdu2h3":"7c0403","reas1v":"fff4e2","s0vuc6":"000000","smjg99":"064b38","stshu5":"000000","t5r3ig":"2b3949","te7ocv":"000000","trd3po":"000000","tsk65l":"d33927","tverwn":"2a2a2a","tyku1f":"770e29","u8txba":"671e36","uaqmtc":"1f293b","uayxv9":"2a3940","uuswn6":"28335f","uwce24":"000000","uyh1oh":"000000","uyz78a":1,"vlgt80":1,"vofs2q":1,"w6jftf":"3b5b40","wdohl4":"013263","wgzb5":"000000","wh0y88":"244798","wl2xkf":"0f4a82","woko80":"b30000","wozrbb":"2a2931","ws2w7a":"000c37","x0c5da":"191b16","xedwxe":"13254c","xevnit":"545454","xh0err":"324153","xh1v7q":"0d0b0a","xl8lwy":"2a2a2a","xs2xy1":"97002e","xsxmld":"1d2839","xszalo":"321440","xvivns":1,"xyxg2q":1,"y1yutf":"022454","y2ehqd":"3a4f5d","y82jls":"0f1c20","yegcsh":"0f121b","ynth54":"f3ce92","yqwnqu":"0e1a4a","z5h12k":"121312","z5vfkt":"07548a","zftn27":"161623","zjk3k0":"2e3192","zoa870":"50051f","ztjmdq":1}; // GENERATED
  var BOX = '.li-logo,.pf-like-av,.pmc-mono,.pmc-logo,.lc-cover.brand,.lc-logo,.sk-av:not(.sk-av-photo),.aic-logo,.ls-logo,.hj-logo,.nf-logo,.lw-feed .lw-av,.news-people .lw-av,.ns-firm .lw-av,.nh-av,.jb-av,.st-av,.gm-i-thumb,.rlogo,.cp-lg,.pl-logo,.dk-logo,.nw-ava';
  // the short name of an address in LIST (FNV-1a, 32 bits; the same function is in src/lib/logo-look.js)
  function key(path) { var s = path.replace(/^\/+/, ''), h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function hex(c) { return c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''); }
  function near(d, i, c, by) { by = by || 18; return Math.abs(d[i] - c[0]) < by && Math.abs(d[i + 1] - c[1]) < by && Math.abs(d[i + 2] - c[2]) < by; }

  // d: the picture's pixels (RGBA), w x h. What is behind it: { kind: 'empty' | 'clear' | 'solid' | 'photo', c, same, flat, light, dark, open }
  function look(d, w, h) {
    var n = w * h, p, i, x, y, edge = 0, edgeAll = 0, ink = 0, light = 0, dark = 0, holes = 0, corner = Math.min(w, h) * 0.24, tone = new Uint8Array(n); // 0 clear, 1 light, 2 other
    for (p = 0; p < n; p++) {
      i = p * 4; x = p % w; y = (p / w) | 0; var onEdge = !x || !y || x === w - 1 || y === h - 1;
      if (onEdge) { edgeAll++; if (d[i + 3] > 200) edge++; }
      if (d[i + 3] <= 128) { if ((x >= corner && x < w - corner) || (y >= corner && y < h - corner)) holes++; continue; }
      ink++;
      var r = d[i], g = d[i + 1], b = d[i + 2], l = 0.299 * r + 0.587 * g + 0.114 * b, s = Math.max(r, g, b) - Math.min(r, g, b);
      if ((l > 205 && s < 60) || l > 235) { light++; tone[p] = 1; } else { tone[p] = 2; if (l < 85 && s < 90) dark++; }
    }
    if (!ink) return { kind: 'empty' };
    if (edge / edgeAll < 0.6 || holes / n > 0.015) {
      // is the light part letters on nothing (beside it: nothing), or a light panel with something written on it (beside it: ink)?
      var open = 0, shut = 0, near4 = [2, -2, 2 * w, -2 * w];
      for (p = 0; p < n; p++) if (tone[p] === 1) { x = p % w; for (i = 0; i < 4; i++) { var q = p + near4[i]; if (q < 0 || q >= n || (i < 2 && (x + near4[i] < 0 || x + near4[i] >= w)) || !tone[q]) open++; else if (tone[q] === 2) shut++; } }
      return { kind: 'clear', light: light / ink, dark: dark / ink, open: open / (open + shut || 1) };
    }
    // the colour all round it: at the very edge, or a little further in when the edge is only a thin frame
    var best = null;
    [0, 0.03, 0.07].forEach(function (inset) {
      var m = Math.round(Math.min(w, h) * inset), px = [];
      for (x = m; x < w - m; x++) px.push(m * w + x, (h - 1 - m) * w + x);
      for (y = m; y < h - m; y++) px.push(y * w + m, y * w + w - 1 - m);
      px = px.filter(function (q) { return d[q * 4 + 3] > 200; }); if (!px.length) return;
      var c = [0, 1, 2].map(function (k) { return px.map(function (q) { return d[q * 4 + k]; }).sort(function (a, b) { return a - b; })[px.length >> 1]; });
      var same = px.filter(function (q) { return near(d, q * 4, c); }).length / px.length, flat = 0;
      for (p = 0; p < n; p++) if (d[p * 4 + 3] > 128 && near(d, p * 4, c)) flat++;
      flat /= ink;
      if (!best || (same > 0.85 && flat > 2 * best.flat)) best = { c: hex(c), same: same, even: px.filter(function (q) { return near(d, q * 4, c, 7); }).length / px.length, flat: flat, white: Math.min(c[0], c[1], c[2]) >= 238 };
    });
    return { kind: best.same > 0.85 ? 'solid' : 'photo', c: best.c, same: best.same, even: best.even, flat: best.flat, white: best.white, light: light / ink, dark: dark / ink };
  }
  // what LIST would hold for it
  function verdict(o, w, h) {
    if (o.kind === 'empty') return 0;
    if (o.kind === 'clear') return o.light > 0.25 && o.light > 1.3 * o.dark && o.open > 0.6 ? 1 : 0;
    if (o.white || (o.same < 0.45 && Math.max(w / h, h / w) > 1.2)) return 0; // several colours meet its edge and it is not square: no one colour goes with it
    return o.c;
  }
  function pixels(img) {
    var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, 200 / Math.max(w, h)), c = document.createElement('canvas');
    w = c.width = Math.max(4, Math.round(w * k)); h = c.height = Math.max(4, Math.round(h * k));
    var x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
    return { d: x.getImageData(0, 0, w, h).data, w: w, h: h };
  }
  function read(img) { var p = pixels(img); return verdict(look(p.d, p.w, p.h), p.w, p.h); }

  function paint(img, box, v) {
    if (!v) return;
    var s = img.style, wide = box.classList.contains('lc-cover'), round = !wide && getComputedStyle(box).borderTopLeftRadius === '50%';
    if (v === 2) { if (wide) return; box.style.padding = s.padding = '0'; s.width = s.height = '100%'; s.maxWidth = s.maxHeight = 'none'; s.objectFit = 'cover'; return; }
    var c = v === 1 ? '#2a2a2a' : '#' + v;
    box.style.background = s.background = c;
    if (wide) { box.style.borderBottomColor = c; return; }
    if (v !== 1) { s.padding = round ? '11%' : '0'; s.boxSizing = 'border-box'; s.objectFit = 'contain'; if (!round) box.style.padding = '0'; } // in a circle a little room, so the corners are not cut off
  }
  // An uploaded cover that is a logo on one even colour (a shaded one would show where the picture ends) is shown whole on that colour, not cut off like a photo (the ones already looked at are drawn that way by the Worker: coverLook)
  function cover(img) {
    if (!/\/img\/[\w-]+$/.test(img.src) || !img.naturalWidth || img.getAttribute('data-fit') === img.src || new URL(img.src).origin !== location.origin) return;
    img.setAttribute('data-fit', img.src);
    try { var p = pixels(img), o = look(p.d, p.w, p.h); if (o.kind === 'solid' && o.even > 0.97 && o.flat > 0.6) { img.style.objectFit = 'contain'; img.style.background = '#' + o.c; } } catch (e) { /* it fills the box */ }
  }
  function fit(img) {
    if (img.parentNode && img.parentNode.classList && img.parentNode.classList.contains('li-cover')) return cover(img);
    var box = img.closest && img.closest(BOX);
    if (!box || !img.naturalWidth || img.getAttribute('data-fit') === img.src || /lw-person|lp-head/.test((box.parentNode || {}).className || '')) return; // the last: a lawyer's photo
    if (img.getAttribute('data-fit')) { img.removeAttribute('style'); box.style.background = box.style.padding = ''; } // the picture was changed (the live page editor): start again
    img.setAttribute('data-fit', img.src);
    var u; try { u = new URL(img.src); } catch (e) { return; }
    if (u.origin !== location.origin) return;
    var k = key(u.pathname);
    try { paint(img, box, Object.prototype.hasOwnProperty.call(LIST, k) ? LIST[k] : /^\/img\//.test(u.pathname) ? read(img) : 0); } catch (e) { /* it stays on white */ }
  }
  root.LawdbLogo = { key: key, look: look, verdict: verdict, pixels: pixels, read: read };
  document.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'IMG') fit(e.target); }, true);
  Array.prototype.forEach.call(document.images, function (i) { if (i.complete) fit(i); });
})(window);
