(function () {
  'use strict';
  var grid = document.querySelector('#plansGrid'); if (!grid) return;
  var R = function (v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var kids = function (e, cls) { return Array.prototype.filter.call(e.children, function (c) { return c.classList.contains(cls); }); };
  var mk = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  var ico = function (id) { return '<svg class="ic"><use href="#' + id + '"/></svg>'; };
  var step = function (t) { return mk('div', 'px-step', '<span>' + t + '</span>'); };

  function build(plan) {
    plan.dataset.sx = 1;
    var vip = plan.classList.contains('vip'), lbls = kids(plan, 'lbl');
    var tag = plan.querySelector(':scope>.tag'), h3 = plan.querySelector(':scope>h3'), desc = plan.querySelector(':scope>.d');
    var price = plan.querySelector('[data-price]'), seg = plan.querySelector('.seg'), per = plan.querySelector('.periods');
    var cust = plan.querySelector('.cust'), feats = plan.querySelector('.feats'), cta = plan.querySelector('.btn-pix'), note = plan.querySelector('.note');
    if (!(h3 && price && seg && per && feats && cta)) return; /* formato inesperado: deixa como está */

    var data = window.__SASHIRO_PLANS && window.__SASHIRO_PLANS(), pd = data && data[+plan.dataset.i];
    var tb = seg.querySelector('button.on'), tier = tb ? tb.dataset.t : 'p99';

    /* período: botões em chips com o preço de cada um */
    var tiles = mk('div', 'px-periods');
    Array.prototype.forEach.call(per.querySelectorAll('button'), function (b) {
      var p = b.dataset.p, c = p === 'custom', on = b.classList.contains('on'), pr = pd && pd.periods && pd.periods[+p];
      var pop = pr && /mais escolhido/i.test(pr.tag || ''), val = pr && pr[tier] != null ? R(pr[tier]) : '';
      var t = mk('button', 'px-t' + (on ? ' on' : '') + (c ? ' px-c' : ''),
        '<span class="px-l">' + (c ? 'Outro prazo' : esc(b.textContent)) + '</span><span class="px-p">' + (c ? 'você escolhe' : val) + '</span>' + (pop ? '<em>Popular</em>' : ''));
      t.type = 'button'; t.dataset.p = p; tiles.appendChild(t);
    });

    /* cabeçalho */
    var head = mk('div', 'px-head', '<span class="px-ico">' + ico(vip ? 'i-vip' : 'i-shieldck') + '</span><div class="px-ht"><span class="px-kick">' + esc(lbls[0] ? lbls[0].textContent : '') + '</span></div>');
    head.querySelector('.px-ht').appendChild(h3);
    if (tag) head.appendChild(tag);

    /* painel do preço */
    var pp = mk('div', 'px-price'), left = mk('div', 'px-pl', '<span class="lbl">Total</span>');
    left.appendChild(price); pp.appendChild(left);
    var tl = lbls[2] ? lbls[2].textContent.trim() : '';
    if (tl && !/personalizados/i.test(tl)) pp.appendChild(mk('span', 'px-chip', esc(tl)));

    /* destaca o "Tudo do plano Base incluso" como faixa própria */
    Array.prototype.forEach.call(feats.children, function (li) {
      if (/^tudo d/i.test(li.textContent.trim())) li.classList.add('px-all');
    });

    var f = document.createDocumentFragment();
    f.appendChild(head);
    if (desc) { desc.classList.add('px-desc'); f.appendChild(desc); }
    f.appendChild(pp);
    f.appendChild(step('Tamanho do grupo')); f.appendChild(seg);
    f.appendChild(step('Por quanto tempo?')); f.appendChild(tiles);
    if (cust) { cust.insertBefore(mk('span', 'lbl', 'Quantos dias?'), cust.firstChild); f.appendChild(cust); }
    f.appendChild(step('O que você leva')); f.appendChild(feats);
    cta.classList.add('px-cta');
    cta.innerHTML = '<svg class="pixlogo" viewBox="0 0 512 512" aria-hidden="true"><use href="#i-pix"/></svg>Pagar com Pix';
    f.appendChild(cta);
    if (note) f.appendChild(note);
    plan.textContent = ''; plan.appendChild(f);
  }

  function run() { Array.prototype.forEach.call(grid.querySelectorAll('.plan:not([data-sx])'), build); }
  new MutationObserver(run).observe(grid, { childList: true });

  /* spotlight: o brilho do card segue o mouse */
  grid.addEventListener('pointermove', function (e) {
    var p = e.target.closest && e.target.closest('.plan'); if (!p) return;
    var r = p.getBoundingClientRect();
    p.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    p.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });

  var css = [
    '@property --pxa{syntax:"<angle>";inherits:false;initial-value:0deg}',
    '@keyframes pxspin{to{--pxa:360deg}}',
    '@keyframes pxshine{0%,70%{transform:translateX(-120%) skewX(-20deg)}100%{transform:translateX(320%) skewX(-20deg)}}',

    /* card */
    '.plans{align-items:stretch;gap:22px}',
    '.plan{position:relative;display:flex;flex-direction:column;padding:24px;border-radius:24px;border:1px solid var(--line);overflow:hidden;',
    'background:radial-gradient(420px circle at var(--mx,85%) var(--my,0%),rgba(var(--rgb),.16),transparent 55%),linear-gradient(180deg,color-mix(in srgb,var(--pri) 7%,var(--s1)),var(--s1) 55%);transition:border-color .4s var(--ease)}',
    '.plan::before{display:none}',
    '.plan:hover{border-color:color-mix(in srgb,var(--pri) 55%,var(--line))}',
    '.plan.vip{border-color:transparent;box-shadow:0 40px 90px -50px rgba(var(--rgb2),.95)}',
    '.plan.vip::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;',
    'background:conic-gradient(from var(--pxa),transparent 0 55%,var(--pri2) 75%,var(--sec) 90%,transparent);',
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:pxspin 7s linear infinite}',

    /* cabeçalho */
    '.px-head{display:flex;align-items:center;gap:14px;margin-bottom:10px;flex-wrap:wrap}',
    '.px-ico{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;flex-shrink:0;background:linear-gradient(135deg,var(--pri),var(--sec));color:#fff;box-shadow:0 10px 24px -12px rgba(var(--rgb),1)}',
    '.px-ico .ic{width:23px;height:23px}',
    '.px-ht{min-width:0}',
    '.px-kick{display:block;font-size:12.5px;font-weight:500;color:var(--dim)}',
    '.px-head h3{margin:2px 0 0;font-size:34px;line-height:1}',
    '.px-head .tag{position:static;margin-left:auto;align-self:flex-start}',
    '.plan .px-desc{color:var(--dim);font-size:13.5px;line-height:1.55;padding:0;border:0;margin:0 0 16px;max-width:46ch}',

    /* total: a peça central */
    '.px-price{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px 18px;border-radius:18px;border:1px solid var(--line);',
    'background:radial-gradient(380px 150px at 0% 0%,rgba(var(--rgb),.26),transparent 70%),var(--bg)}',
    '.px-pl .lbl{display:block;font-size:12.5px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--dim)}',
    '.plan .price{font:800 56px/1 "Barlow Condensed",sans-serif;margin:6px 0 0;font-variant-numeric:tabular-nums}',
    '.px-chip{padding:6px 12px;border-radius:99px;border:1px solid color-mix(in srgb,var(--ok) 55%,transparent);background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok);font-size:12px;font-weight:700}',

    /* rótulos de seção, sem numeração */
    '.px-step{display:flex;align-items:center;gap:12px;margin:20px 0 10px;font-size:13px;font-weight:600;color:var(--tx)}',
    '.px-step::after{content:"";flex:1;height:1px;background:var(--line)}',

    /* grupo: alternador com pílula deslizante */
    '.plan .seg{position:relative;display:grid;grid-template-columns:1fr 1fr;margin:0;padding:4px;border-radius:14px;border:1px solid var(--line);background:var(--bg)}',
    '.plan .seg::before{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:10px;background:linear-gradient(135deg,var(--pri),var(--sec));box-shadow:0 8px 20px -10px rgba(var(--rgb),1);transition:transform .45s var(--ease)}',
    '.plan .seg:has(button:nth-child(2).on)::before{transform:translateX(100%)}',
    '.plan .seg button{position:relative;z-index:1;padding:11px 8px;font-size:13.5px;border-radius:10px;background:transparent!important;box-shadow:none!important;color:var(--dim)}',
    '.plan .seg button.on{color:#fff}',

    /* período: chips compactos */
    '.px-periods{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:8px;padding-top:6px}',
    '.px-t{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:11px 12px;border:1px solid var(--line);border-radius:14px;background:var(--s2);text-align:left;cursor:pointer;transition:border-color .3s var(--ease),background .3s var(--ease),transform .3s var(--ease)}',
    '.px-t .px-l{font-size:13.5px;font-weight:700;color:var(--tx)}',
    '.px-t .px-p{font:600 11.5px "JetBrains Mono",monospace;color:var(--faint)}',
    '.px-t .px-p:empty{display:none}',
    '.px-t:hover{border-color:var(--pri);transform:translateY(-2px)}',
    '.px-t:focus-visible,.plan .seg button:focus-visible{outline:2px solid var(--pri2);outline-offset:2px}',
    '.px-t.on{border-color:var(--pri);background:linear-gradient(135deg,rgba(var(--rgb),.32),rgba(var(--rgb2),.10));box-shadow:0 0 0 1px var(--pri),0 14px 28px -16px rgba(var(--rgb),1)}',
    '.px-t.on .px-p{color:var(--pri2)}',
    '.px-t em{position:absolute;top:-8px;right:8px;padding:3px 7px;border-radius:99px;background:var(--sec);color:#fff;font:700 9.5px/1 Inter,sans-serif;font-style:normal}',
    '.px-t.px-c{border-style:dashed}.px-t.px-c.on{border-style:solid}',

    /* personalizar dias */
    '.plan .cust{margin:12px 0 0;padding:16px;border:1px solid var(--line);border-radius:16px;background:rgba(var(--rgb),.07)}',
    '.plan .cust>.lbl{display:block;margin-bottom:10px;font-size:12.5px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--dim)}',
    '.plan .cust .quick{margin-top:12px}.plan .cust .dt{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line)}',

    /* incluso: caixa que preenche o espaço restante */
    '.plan .feats{flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));align-content:start;gap:12px 18px;margin:0 0 20px;padding:16px;border:1px solid var(--line);border-radius:16px;background:rgba(255,255,255,.02)}',
    '.plan .feats li{align-items:center;gap:10px;font-size:13px;line-height:1.4}',
    '.plan .feats svg{flex-shrink:0;width:20px;height:20px;margin:0;padding:4px;border-radius:50%;color:var(--ok);background:color-mix(in srgb,var(--ok) 16%,transparent);stroke-width:2.6}',
    '.plan .feats li.px-all{grid-column:1/-1;padding:10px 12px;border-radius:12px;font-weight:600;background:linear-gradient(90deg,rgba(var(--rgb),.22),transparent)}',

    /* botão */
    '.plan .btn.px-cta{position:relative;overflow:hidden;margin-top:auto;height:54px;gap:10px;font-size:15px;font-weight:700;border-radius:15px}',
    '.px-cta::after{content:"";position:absolute;top:0;bottom:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.28),transparent);animation:pxshine 4.5s ease-in-out infinite;pointer-events:none}',
    '.px-cta .pixlogo{width:20px;height:20px;filter:brightness(0) invert(1)}',
    '.plan .note{margin-top:12px}',

    '@media(max-width:560px){.plan{padding:18px;border-radius:20px}.px-head h3{font-size:30px}.plan .price{font-size:46px}.plan .feats{grid-template-columns:1fr}}',
    '@media(max-width:480px){.plans{grid-template-columns:1fr}}',
    '@media(prefers-reduced-motion:reduce){.plan.vip::after,.px-cta::after{animation:none}.plan .seg::before,.px-t{transition:none}}'
  ].join('');
  var st = document.createElement('style'); st.id = 'px-css'; st.textContent = css; document.head.appendChild(st);

  run();
})();
