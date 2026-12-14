/* Sashiro · visual novo: ícones duotone + página de Comandos redesenhada
   Uso: <script src="/sashiro-comandos-v2.js" defer></script> antes de </body>
   Opcional (ativa contagens): logo depois de "const MENUS = [...]" adicione  window.__SASHIRO_MENUS = MENUS;
   Respeita os temas e o Modo Natal (usa --pri, --sec, --rgb, --s1, --line). */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- helpers de path ---------- */
  var rr = function (x, y, w, h, r) { return 'M' + (x + r) + ' ' + y + 'H' + (x + w - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + w) + ' ' + (y + r) + 'V' + (y + h - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + w - r) + ' ' + (y + h) + 'H' + (x + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + x + ' ' + (y + h - r) + 'V' + (y + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + 'Z'; };
  var ci = function (x, y, r) { return 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + (2 * r) + ' 0a' + r + ' ' + r + ' 0 1 0 ' + (-2 * r) + ' 0'; };
  var SHIELD = 'M12 2 3 7v6c0 5 3.8 8.7 9 9 5.2-.3 9-4 9-9V7z', CROWN = 'm3 8 4.5 4L12 5l4.5 7L21 8v10H3z';
  var BELL = 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', STAR = 'm12 2.5 2.9 6.4 6.9.7-5.2 4.7 1.5 6.9L12 17.8l-6.1 3.4 1.5-6.9L2.2 9.6l6.9-.7L12 2.5Z';
  var RCPT = 'M6 3h12v18l-3-2-3 2-3-2-3 2z', HEART = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z';
  var DOC = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5', PAL = 'M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.4-2-.4-1 .3-2 1.4-2H17a4 4 0 0 0 4-4c0-5-4-10-9-10z';
  var SPK = 'M11 5l2.2 5.8L19 13l-5.8 2.2L11 21l-2.2-5.8L3 13l5.8-2.2z';

  var G4 = rr(3, 3, 7.5, 7.5, 2.2) + rr(13.5, 3, 7.5, 7.5, 2.2) + rr(3, 13.5, 7.5, 7.5, 2.2) + rr(13.5, 13.5, 7.5, 7.5, 2.2);
  var CARD = rr(2.5, 5, 19, 14, 3.5);
  var BUB = 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z';
  var FEATHER = 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'; /* Feather Icons, MIT */
  var MEGA = 'M3 10v4a1 1 0 0 0 1 1h2.5L14 19.5V4.5L6.5 9H4a1 1 0 0 0-1 1z';
  var HOME = 'M4 10.5 12 3.5l8 7V19a2 2 0 0 1-2 2h-3.5v-6h-5v6H6a2 2 0 0 1-2-2z';
  var CROWN2 = 'm3 8 4.5 4L12 5l4.5 7L21 8l-1.7 10.5a1 1 0 0 1-.8.8H5.7a1 1 0 0 1-.8-.8z';
  var SH3 = ci(18, 5, 3) + ci(6, 12, 3) + ci(18, 19, 3);
  /* [camada de preenchimento (só aparece no item ativo/hover), camada de traço] */
  var ICONS = {
    'i-dash': [G4, G4],
    'i-plan': [CARD, CARD + 'M2.5 10h19M6.5 15h3'],
    'i-cmd': [BUB, BUB + 'M8 8h8M8 11.5h5'],
    'i-call': [FEATHER, FEATHER + 'M14.5 2.5a7 7 0 0 1 7 7M14.5 6.2a3.3 3.3 0 0 1 3.3 3.3'],
    'i-phone': [rr(7, 2, 10, 20, 2.5), rr(7, 2, 10, 20, 2.5) + 'M11 18h2'],
    'i-bell': [BELL, BELL + 'M13.7 21a2 2 0 0 1-3.4 0'],
    'i-mega': [MEGA, MEGA + 'M17.5 9.5a3.5 3.5 0 0 1 0 5M20 7a7 7 0 0 1 0 10'],
    'i-star': [STAR, STAR],
    'i-users': [ci(9, 8, 3.2), ci(9, 8, 3.2) + 'M3 20a6 6 0 0 1 12 0M15.5 4.8a3.2 3.2 0 0 1 0 6.4M17.5 14.2A6 6 0 0 1 21.5 20'],
    'i-file': [DOC, DOC + 'M9 12.5h6M9 16.5h4'],
    'i-receipt': [RCPT, RCPT + 'M9 8h6M9 12h6'],
    'i-heart': [HEART, HEART],
    'i-share': [SH3, SH3 + 'M8.6 10.5l6.8-4M8.6 13.5l6.8 4'],
    'i-link': [ci(17, 7, 3.5) + ci(7, 17, 3.5), 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'],
    'i-user': [ci(12, 8, 4), ci(12, 8, 4) + 'M4.5 20.5a7.5 7.5 0 0 1 15 0'],
    'i-vip': [CROWN2, CROWN2],
    'i-doc': ['', 'M9 6h11M9 12h11M9 18h11M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17'],
    'i-home': [HOME, HOME],
    'i-trophy': ['M7 4h10v5a5 5 0 0 1-10 0z', 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3'],
    /* categorias de comandos */
    'ci-jogos': [rr(2, 7, 20, 11, 5.5), rr(2, 7, 20, 11, 5.5) + 'M7 10.5v4M5 12.5h4M15.5 11.5h.01M18 13.5h.01'],
    'ci-freefire': [ci(12, 12, 7), ci(12, 12, 7) + 'M12 2v5M12 17v5M2 12h5M17 12h5'],
    'ci-rpg': ['M20 4l-1 5-9 9-4-4 9-9z', 'M20 4l-1 5-9 9-4-4 9-9zM4 20l3-3M8 16l-2 2'],
    'ci-logos': [PAL, PAL + 'M7.5 11h.01M10 7.5h.01M15 8h.01'],
    'ci-coins': [ci(12, 12, 9), ci(12, 12, 9) + 'M12 7v10M9.5 10c0-1 1-1.8 2.5-1.8s2.5.8 2.5 1.8-1 1.5-2.5 2-2.5 1-2.5 2 1 1.8 2.5 1.8 2.5-.8 2.5-1.8'],
    'ci-brincadeiras': [ci(12, 12, 9), ci(12, 12, 9) + 'M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01'],
    'ci-admin': [SHIELD, SHIELD + 'm9 12 2 2 4-4'],
    'ci-downloads': [rr(4, 17, 16, 4, 2), 'M12 3v12M7 11l5 5 5-5M4 21h16'],
    'ci-alt': [SPK, SPK + 'M19 3v4M17 5h4'],
    'ci-dono': [CROWN, CROWN]
  };
  var HUE = { jogos: '#a78bfa', freefire: '#fb923c', rpg: '#f87171', logos: '#f472b6', coins: '#fbbf24', brincadeiras: '#34d399', admin: '#60a5fa', downloads: '#22d3ee', alt: '#c084fc', dono: '#facc15' };

  function injectIcons() {
    var defs = $('svg defs'); if (!defs) return;
    Object.keys(ICONS).forEach(function (id) {
      var sym = document.getElementById(id);
      if (!sym) { sym = document.createElementNS(NS, 'symbol'); sym.id = id; sym.setAttribute('viewBox', '0 0 24 24'); defs.appendChild(sym); }
      sym.innerHTML = (ICONS[id][0] ? '<path d="' + ICONS[id][0] + '" fill="currentColor" style="fill-opacity:var(--fo,.22)" stroke="none"/>' : '') + '<path d="' + ICONS[id][1] + '"/>';
    });
  }

  /* ---------- CSS ---------- */
  var hueCss = Object.keys(HUE).map(function (k) { return '[data-m="' + k + '"]{--c:' + HUE[k] + '}'; }).join('');
  var css = hueCss + '\n' +
  /* sidebar: ícones soltos, contorno limpo; preenchimento suave no ativo */
  '.nav a>.ic:first-child{width:22px;height:22px;stroke-width:1.7;color:var(--dim);--fo:0;transition:.35s var(--ease)}' +
  '.nav a{gap:13px;padding:10px 12px}' +
  '.nav a:hover>.ic:first-child{color:var(--tx);--fo:.14;transform:scale(1.08)}' +
  '.nav a.on>.ic:first-child{color:var(--pri2);--fo:.32;filter:drop-shadow(0 0 7px rgba(var(--rgb),.75))}' +
  /* categorias (substitui as abas) */
  '#cmdTabs{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 12px;margin-bottom:10px;scrollbar-width:thin}' +
  '#cmdTabs button{--c:var(--pri2);display:flex;align-items:center;gap:10px;padding:7px 14px 7px 7px;border-radius:14px;border:1px solid var(--line);background:var(--s1);color:var(--dim);font-size:13px;font-weight:700;transition:.4s var(--ease)}' +
  '#cmdTabs button .cb{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c);transition:.4s var(--ease)}' +
  '.ci{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
  '#cmdTabs button em{font:600 11px/1 "JetBrains Mono",monospace;font-style:normal;padding:3px 6px;border-radius:6px;background:rgba(255,255,255,.06);color:var(--faint)}' +
  '#cmdTabs button:hover{border-color:color-mix(in srgb,var(--c) 60%,var(--line));color:var(--tx);transform:translateY(-2px)}' +
  '#cmdTabs button:hover .cb{transform:rotate(-8deg) scale(1.08)}' +
  '#cmdTabs button.on{color:#fff;border-color:var(--c);background:linear-gradient(135deg,color-mix(in srgb,var(--c) 26%,var(--s1)),var(--s1) 85%);box-shadow:0 14px 30px -16px var(--c)}' +
  '#cmdTabs button.on .cb{background:var(--c);color:#14101f}' +
  '#cmdTabs button.on em{background:color-mix(in srgb,var(--c) 30%,transparent);color:#fff}' +
  /* hero */
  '.cx-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:20px;padding:26px 28px;border:1px solid var(--line);border-radius:18px;position:relative;overflow:hidden;background:radial-gradient(1px 1px at center,rgba(255,255,255,.12) 1px,transparent 1.5px) 0 0/22px 22px,radial-gradient(520px 220px at 0% 0%,rgba(var(--rgb),.30),transparent 70%),radial-gradient(420px 220px at 100% 100%,rgba(var(--rgb2),.22),transparent 70%),var(--s1)}' +
  '.cx-hero h2{font-size:clamp(34px,5vw,54px);font-weight:800;margin-bottom:8px}' +
  '.cx-hero p{color:var(--dim);max-width:520px;font-size:14.5px}' +
  '.cx-stats{display:flex;gap:10px}' +
  '.cx-stats div{min-width:104px;padding:12px 16px;border:1px solid var(--line);border-radius:12px;background:rgba(0,0,0,.32);backdrop-filter:blur(6px)}' +
  '.cx-stats b{display:block;font:800 36px/1 "Barlow Condensed",sans-serif;background:linear-gradient(90deg,var(--pri2),var(--sec));-webkit-background-clip:text;background-clip:text;color:transparent}' +
  '.cx-stats small{font-size:11.5px;color:var(--faint)}' +
  '#v-comandos>.lead{display:none}' +
  /* busca */
  '#v-comandos .tools{margin-bottom:12px}' +
  '#v-comandos .search input{height:54px;padding:0 54px 0 46px;border-radius:14px;font-size:15px;background:var(--s1)}' +
  '#v-comandos .search input:focus{box-shadow:0 0 0 4px rgba(var(--rgb),.18)}' +
  '#v-comandos .search svg{left:16px;width:19px;height:19px}' +
  '.cx-kbd{position:absolute;right:14px;top:50%;transform:translateY(-50%);font:600 12px "JetBrains Mono",monospace;padding:4px 9px;border-radius:7px;border:1px solid var(--line);border-bottom-width:2px;color:var(--faint);background:var(--s2);pointer-events:none}' +
  /* cartões de grupo */
  '#cmdGrid{--c:var(--pri2);grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:16px}' +
  '#cmdGrid .card{position:relative;overflow:hidden;padding:18px 18px 20px;border-radius:16px;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 8%,var(--s1)),var(--s1) 55%)}' +
  '#cmdGrid .card::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--c),transparent 85%)}' +
  '#cmdGrid .card:hover{border-color:color-mix(in srgb,var(--c) 55%,var(--line));box-shadow:0 22px 44px -26px var(--c)}' +
  '#cmdGrid h4{display:flex;align-items:center;gap:10px;margin:0 0 14px;font:800 21px/1 "Barlow Condensed",sans-serif;letter-spacing:.02em;color:var(--tx)}' +
  '#cmdGrid h4 .hb{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 18%,transparent);color:var(--c)}' +
  '#cmdGrid h4 .hb .ci{width:16px;height:16px}' +
  '#cmdGrid h4 .cnt{margin-left:auto;font:600 11px/1 "JetBrains Mono",monospace;padding:4px 8px;border-radius:99px;border:1px solid var(--line);color:var(--faint)}' +
  '#cmdGrid .chips{gap:7px}' +
  '#cmdGrid .chip{padding:7px 11px;border-radius:9px;background:rgba(255,255,255,.035);border:1px solid var(--line);color:var(--faint)}' +
  '#cmdGrid .chip b{display:inline-block;color:var(--tx)}' +
  '#cmdGrid .chip b::first-letter{color:var(--c)}' +
  '#cmdGrid .chip .arg{margin-left:6px;padding:1px 6px;border-radius:5px;background:rgba(255,255,255,.06);font-size:11px}' +
  '#cmdGrid .chip:hover{border-color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);transform:translateY(-2px);box-shadow:0 10px 22px -14px var(--c)}' +
  '#cmdGrid .chip.ok{background:var(--c);border-color:var(--c)}#cmdGrid .chip.ok b,#cmdGrid .chip.ok b::first-letter{color:#14101f}' +
  '#cmdHint{margin-top:16px;padding:12px 16px;border-radius:12px;border:1px solid var(--line);border-left:3px solid var(--pri2);background:var(--s1);color:var(--dim);font-size:13px}' +
  /* toast */
  '#cxToast{position:fixed;left:50%;bottom:28px;z-index:500;display:flex;align-items:center;gap:10px;padding:11px 18px;border-radius:99px;background:rgba(20,16,31,.92);color:#fff;border:1px solid var(--pri2);box-shadow:0 20px 40px -16px rgba(0,0,0,.8);font:600 13px "JetBrains Mono",monospace;transform:translate(-50%,24px);opacity:0;pointer-events:none;transition:.45s var(--ease)}' +
  '#cxToast.on{transform:translate(-50%,0);opacity:1}#cxToast .ic{color:var(--ok);width:16px;height:16px}' +
  '@media(max-width:700px){.cx-hero{padding:20px}#cmdGrid{grid-template-columns:1fr}.cx-kbd{display:none}}';

  var st = document.createElement('style'); st.id = 'cx-css'; st.textContent = css; document.head.appendChild(st);
  injectIcons();
  var RW = { updates: 'i-mega', afiliados: 'i-share', faturas: 'i-file', numeros: 'i-call' };
  Object.keys(RW).forEach(function (k) { var u = $('.nav a[data-v="' + k + '"] use'); if (u) u.setAttribute('href', '#' + RW[k]); });

  /* ---------- Comandos ---------- */
  var view = $('#v-comandos'), tabs = $('#cmdTabs'), grid = $('#cmdGrid'); if (!view || !tabs || !grid) return;
  var MENUS = function () { return window.__SASHIRO_MENUS || null; };
  var total = function (m) { return m.groups.reduce(function (n, g) { return n + g.c.length; }, 0); };

  function hero() {
    if ($('.cx-hero', view)) return;
    var M = MENUS(), el = document.createElement('div'); el.className = 'cx-hero';
    el.innerHTML = '<div><h2>Comandos do Sashiro</h2><p>Escolha um menu ou busque pelo nome. Toque em um comando para copiar e cole no grupo.</p></div>' +
      '<div class="cx-stats" id="cxStats"></div>';
    view.insertBefore(el, view.firstChild);
    var s = $('#cxStats'); if (!M) { s.hidden = true; return; }
    s.innerHTML = '<div><b>' + M.length + '</b><small>menus</small></div><div><b>' + M.reduce(function (n, m) { return n + total(m); }, 0) + '</b><small>comandos</small></div>';
  }
  function kbd() {
    var box = $('.search', view); if (!box || $('.cx-kbd', box)) return;
    var k = document.createElement('span'); k.className = 'cx-kbd'; k.textContent = '/'; box.appendChild(k);
  }
  function decorate() {
    var M = MENUS();
    $$('button[data-m]', tabs).forEach(function (b) {
      if (b.dataset.cx) return; b.dataset.cx = 1;
      var id = b.dataset.m, label = b.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim(), mm = M && M.filter(function (x) { return x.id === id; })[0];
      b.innerHTML = '<span class="cb"><svg class="ci"><use href="#ci-' + id + '"/></svg></span><span>' + label + '</span>' + (mm ? '<em>' + total(mm) + '</em>' : '');
    });
    var on = $('button.on', tabs), searching = tabs.hidden;
    if (on && !searching) grid.dataset.m = on.dataset.m; else delete grid.dataset.m;
    $$('.card', grid).forEach(function (c) {
      if (c.dataset.cx) return; c.dataset.cx = 1;
      var h = $('h4', c), chips = $$('.chip', c); if (!h) return;
      if (!searching && grid.dataset.m) h.innerHTML = '<span class="hb"><svg class="ci"><use href="#ci-' + grid.dataset.m + '"/></svg></span><span>' + h.innerHTML + '</span><span class="cnt">' + chips.length + '</span>';
      else h.innerHTML = '<span>' + h.innerHTML + '</span><span class="cnt">' + chips.length + '</span>';
      chips.forEach(function (ch) {
        var b = $('b', ch); if (!b) return;
        Array.prototype.slice.call(ch.childNodes).forEach(function (n) {
          if (n.nodeType === 3 && n !== b && n.previousSibling === b && n.textContent.trim()) {
            var sp = document.createElement('span'); sp.className = 'arg'; sp.textContent = n.textContent.trim(); ch.replaceChild(sp, n);
          }
        });
      });
    });
  }
  new MutationObserver(decorate).observe(tabs, { childList: true });
  new MutationObserver(decorate).observe(grid, { childList: true });
  hero(); kbd(); decorate();
  window.addEventListener('load', function () { var s = $('#cxStats'); if (s && s.hidden && MENUS()) { $('.cx-hero', view).remove(); hero(); } });

  /* toast ao copiar */
  var toast = document.createElement('div'); toast.id = 'cxToast'; toast.setAttribute('role', 'status');
  toast.innerHTML = '<svg class="ic"><use href="#i-chk"/></svg><span></span>'; document.body.appendChild(toast);
  var tm; grid.addEventListener('click', function (e) {
    var c = e.target.closest('.chip'); if (!c) return;
    $('span', toast).textContent = '!' + c.dataset.c + ' copiado';
    toast.classList.add('on'); clearTimeout(tm); tm = setTimeout(function () { toast.classList.remove('on'); }, 1400);
  });

  /* atalho "/" para buscar */
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || !view.classList.contains('on')) return;
    var t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
    e.preventDefault(); $('#cmdQ').focus();
  });
})();
