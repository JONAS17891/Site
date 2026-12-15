(function () {
  'use strict';
  var grid = document.querySelector('#plansGrid'); if (!grid) return;
  var R = function (v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var kids = function (e, cls) { return Array.prototype.filter.call(e.children, function (c) { return c.classList.contains(cls); }); };
  var mk = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  var ico = function (id) { return '<svg class="ic"><use href="#' + id + '"/></svg>'; };
  var step = function (n, t) { return mk('div', 'px-step', '<span class="px-n">' + n + '</span>' + t); };

  function build(plan) {
    plan.dataset.sx = 1;
    var vip = plan.classList.contains('vip'), lbls = kids(plan, 'lbl');
    var tag = plan.querySelector(':scope>.tag'), h3 = plan.querySelector(':scope>h3'), desc = plan.querySelector(':scope>.d');
    var price = plan.querySelector('[data-price]'), seg = plan.querySelector('.seg'), per = plan.querySelector('.periods');
    var cust = plan.querySelector('.cust'), feats = plan.querySelector('.feats'), cta = plan.querySelector('.btn-pix'), note = plan.querySelector('.note');
    if (!(h3 && price && seg && per && feats && cta)) return; /* formato inesperado: deixa como está */

    var data = window.__SASHIRO_PLANS && window.__SASHIRO_PLANS(), pd = data && data[+plan.dataset.i];
    var tb = seg.querySelector('button.on'), tier = tb ? tb.dataset.t : 'p99';

    /* período: botões em "cartelas" com o preço de cada um */
    var tiles = mk('div', 'px-periods');
    Array.prototype.forEach.call(per.querySelectorAll('button'), function (b) {
      var p = b.dataset.p, c = p === 'custom', on = b.classList.contains('on'), pr = pd && pd.periods && pd.periods[+p];
      var pop = pr && /mais escolhido/i.test(pr.tag || ''), val = pr && pr[tier] != null ? R(pr[tier]) : '';
      var t = mk('button', 'px-t' + (on ? ' on' : '') + (c ? ' px-c' : ''),
        '<span class="px-l">' + (c ? 'Personalizar' : esc(b.textContent)) + '</span><span class="px-p">' + (c ? 'escolha os dias' : val) + '</span>' + (pop ? '<em>Popular</em>' : ''));
      t.type = 'button'; t.dataset.p = p; tiles.appendChild(t);
    });

    /* cabeçalho */
    var head = mk('div', 'px-head', '<span class="px-ico">' + ico(vip ? 'i-vip' : 'i-shieldck') + '</span><div class="px-ht"><span class="px-kick">' + esc(lbls[0] ? lbls[0].textContent : '') + '</span></div>');
    head.querySelector('.px-ht').appendChild(h3);
    if (tag) head.appendChild(tag);

    /* painel do preço */
    var pp = mk('div', 'px-price'), left = mk('div', 'px-pl', '<span class="lbl">Total selecionado</span>');
    left.appendChild(price); pp.appendChild(left);
    var tl = lbls[2] ? lbls[2].textContent.trim() : '';
    if (tl && !/personalizados/i.test(tl)) pp.appendChild(mk('span', 'px-chip', esc(tl)));

    var f = document.createDocumentFragment();
    f.appendChild(head);
    if (desc) { desc.classList.add('px-desc'); f.appendChild(desc); }
    f.appendChild(pp);
    f.appendChild(step(1, 'Tamanho do grupo')); f.appendChild(seg);
    f.appendChild(step(2, 'Período')); f.appendChild(tiles);
    if (cust) { cust.insertBefore(mk('span', 'lbl', 'Quantos dias?'), cust.firstChild); f.appendChild(cust); }
    f.appendChild(step(3, 'Incluso no plano')); f.appendChild(feats);
    cta.classList.add('px-cta');
    cta.innerHTML = '<svg class="pixlogo" viewBox="0 0 512 512" aria-hidden="true"><use href="#i-pix"/></svg>Pagar com Pix';
    f.appendChild(cta);
    if (note) f.appendChild(note);
    plan.textContent = ''; plan.appendChild(f);
  }

  function run() { Array.prototype.forEach.call(grid.querySelectorAll('.plan:not([data-sx])'), build); }
  new MutationObserver(run).observe(grid, { childList: true });

  var css =
  '.plans{align-items:stretch}' +
  '.plan{display:flex;flex-direction:column;padding:26px;border-radius:20px;border:1px solid var(--line);background:linear-gradient(180deg,color-mix(in srgb,var(--pri) 9%,var(--s1)),var(--s1) 42%);overflow:hidden}' +
  '.plan::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--pri),var(--sec))}' +
  '.plan.vip{border-color:color-mix(in srgb,var(--sec) 50%,var(--line));box-shadow:0 30px 70px -44px rgba(var(--rgb2),.9)}' +
  '.plan.vip::before{background:linear-gradient(90deg,var(--sec),var(--pri2))}' +
  '.px-head{display:flex;align-items:center;gap:14px;margin-bottom:12px;flex-wrap:wrap}' +
  '.px-ico{width:52px;height:52px;border-radius:15px;display:grid;place-items:center;flex-shrink:0;background:linear-gradient(135deg,var(--pri),var(--sec));color:#fff;box-shadow:0 12px 26px -12px rgba(var(--rgb),1)}' +
  '.px-ico .ic{width:26px;height:26px}' +
  '.px-ht{min-width:0}.px-kick{font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--pri2)}' +
  '.px-head h3{margin:4px 0 0;font-size:38px}' +
  '.px-head .tag{position:static;margin-left:auto;align-self:flex-start}' +
  '.plan .px-desc{color:var(--dim);font-size:13.5px;line-height:1.55;padding:0;border:0;margin:0 0 18px}' +
  '.px-price{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 18px 18px;border-radius:16px;border:1px solid var(--line);background:radial-gradient(420px 160px at 0% 0%,rgba(var(--rgb),.22),transparent 70%),var(--bg)}' +
  '.plan .price{font:800 58px/1 "Barlow Condensed",sans-serif;margin:6px 0 0}' +
  '.px-chip{padding:6px 12px;border-radius:99px;border:1px solid color-mix(in srgb,var(--pri2) 50%,transparent);background:rgba(var(--rgb),.16);color:var(--pri2);font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}' +
  '.px-step{display:flex;align-items:center;gap:10px;margin:22px 0 10px;font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}' +
  '.px-n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:rgba(var(--rgb),.22);color:var(--pri2);font-size:11px;letter-spacing:0}' +
  '.plan .seg{margin:0;padding:4px;border-radius:12px}.plan .seg button{padding:11px 8px;font-size:13px;border-radius:9px}' +
  '.px-periods{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:9px;padding-top:6px}' +
  '.px-t{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:5px;padding:13px 12px 12px;border:1px solid var(--line);border-radius:12px;background:var(--s2);text-align:left;transition:.35s var(--ease)}' +
  '.px-t .px-l{font-size:13px;font-weight:700;color:var(--tx)}' +
  '.px-t .px-p{font:600 12px "JetBrains Mono",monospace;color:var(--faint)}' +
  '.px-t:hover{border-color:var(--pri);transform:translateY(-2px)}' +
  '.px-t.on{border-color:var(--pri);background:linear-gradient(135deg,rgba(var(--rgb),.30),rgba(var(--rgb2),.10));box-shadow:0 0 0 1px var(--pri),0 14px 28px -16px rgba(var(--rgb),1)}' +
  '.px-t.on .px-p{color:var(--pri2)}' +
  '.px-t em{position:absolute;top:-8px;right:8px;padding:3px 7px;border-radius:99px;background:var(--sec);color:#fff;font:800 9px/1 Inter,sans-serif;font-style:normal;letter-spacing:.05em;text-transform:uppercase}' +
  '.px-t.px-c{border-style:dashed}.px-t.px-c.on{border-style:solid}' +
  '.plan .cust{margin:12px 0 0;padding:16px;border:1px solid var(--line);border-radius:14px;background:rgba(var(--rgb),.07)}' +
  '.plan .cust>.lbl{display:block;margin-bottom:10px}' +
  '.plan .cust .quick{margin-top:12px}.plan .cust .dt{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line)}' +
  '.plan .feats{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px 18px;margin:0 0 24px}' +
  '.plan .feats li{align-items:center;gap:10px;font-size:13px}' +
  '.plan .feats svg{flex-shrink:0;width:20px;height:20px;margin:0;padding:4px;border-radius:50%;color:var(--ok);background:color-mix(in srgb,var(--ok) 16%,transparent);stroke-width:2.6}' +
  '.plan .btn.px-cta{margin-top:auto;height:54px;gap:10px;font-size:15px;border-radius:14px}' +
  '.px-cta .pixlogo{width:20px;height:20px;filter:brightness(0) invert(1)}' +
  '.plan .note{margin-top:12px}' +
  '@media(max-width:560px){.plan{padding:20px}.px-head h3{font-size:32px}.plan .price{font-size:48px}}' +
  '@media(max-width:480px){.plans{grid-template-columns:1fr}}';
  var st = document.createElement('style'); st.id = 'px-css'; st.textContent = css; document.head.appendChild(st);

  run();
})();
