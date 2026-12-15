(function () {
  'use strict';
  var grid = document.querySelector('#plansGrid'); if (!grid) return;
  var R = function (v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var mk = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  /* fonte fina estilo "Plus Jakarta" */
  var fl = document.createElement('link'); fl.rel = 'stylesheet';
  fl.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600&display=swap';
  document.head.appendChild(fl);

  /* espelha o preço real (que o site atualiza) num visor com revelação dígito a dígito */
  function mirror(src, dst) {
    var sig = src.textContent; if (dst.dataset.sig === sig) return;
    dst.dataset.sig = sig; dst.textContent = '';
    var i = 0, comma = false;
    Array.prototype.forEach.call(src.childNodes, function (n) {
      if (n.nodeType === 3) {
        var t = n.nodeValue, m = /^\s*R\$\s*/.exec(t);
        if (m) { dst.appendChild(mk('span', 'px-sym', 'R$')); t = t.slice(m[0].length); }
        t.split('').forEach(function (ch) {
          if (ch === ',') comma = true;
          var s = mk('span', 'char-reveal' + (comma ? ' cent' : ''));
          s.style.animationDelay = (i++ * 45) + 'ms';
          s.textContent = ch === ' ' ? '\u00a0' : ch; dst.appendChild(s);
        });
      } else if (n.nodeType === 1) dst.appendChild(n.cloneNode(true));
    });
  }

  function build(plan) {
    plan.dataset.sx = 1;
    var lbls = Array.prototype.filter.call(plan.children, function (c) { return c.classList.contains('lbl'); });
    var tag = plan.querySelector(':scope>.tag'), h3 = plan.querySelector(':scope>h3'), desc = plan.querySelector(':scope>.d');
    var price = plan.querySelector('[data-price]'), seg = plan.querySelector('.seg'), per = plan.querySelector('.periods');
    var cust = plan.querySelector('.cust'), feats = plan.querySelector('.feats'), cta = plan.querySelector('.btn-pix'), note = plan.querySelector('.note');
    if (!(h3 && price && seg && per && feats && cta)) return; /* formato inesperado: deixa como está */

    var data = window.__SASHIRO_PLANS && window.__SASHIRO_PLANS(), pd = data && data[+plan.dataset.i];
    var tb = seg.querySelector('button.on'), tier = tb ? tb.dataset.t : 'p99';

    /* períodos: chips 2 colunas com preço à direita */
    var chips = mk('div', 'px-periods');
    Array.prototype.forEach.call(per.querySelectorAll('button'), function (b) {
      var p = b.dataset.p, c = p === 'custom', on = b.classList.contains('on'), pr = pd && pd.periods && pd.periods[+p];
      var pop = pr && /mais escolhido/i.test(pr.tag || ''), val = pr && pr[tier] != null ? R(pr[tier]) : '';
      var t = mk('button', 'px-t' + (on ? ' on' : '') + (c ? ' px-c' : ''),
        '<span class="px-l">' + (c ? 'Personalizar' : esc(b.textContent)) + (pop ? '<em>Popular</em>' : '') + '</span><small class="px-p">' + (c ? 'escolher' : val) + '</small>');
      t.type = 'button'; t.dataset.p = p; chips.appendChild(t);
    });

    /* ESQUERDA: visor */
    var big = mk('div', 'px-big'); big.setAttribute('aria-hidden', 'true');
    price.classList.add('px-real');
    var tl = lbls[2] ? lbls[2].textContent.trim() : '';
    var chip = tl && !/personalizados/i.test(tl) ? '<span class="px-chip">' + esc(tl) + '</span>' : '';
    var id = mk('div', 'px-id', '<span class="px-orb"></span>'); id.appendChild(h3);
    var top = mk('div', 'px-top'); top.appendChild(id); if (tag) top.appendChild(tag);
    var view = mk('div', 'px-view', '<div class="px-cap"><span>Total selecionado</span>' + chip + '</div>');
    view.appendChild(big); view.appendChild(price);
    if (desc) { desc.classList.add('px-desc'); view.appendChild(desc); }
    Array.prototype.forEach.call(feats.children, function (li) { if (/^tudo d/i.test(li.textContent.trim())) li.classList.add('px-all'); });
    var foot = mk('div', 'px-foot'); if (note) foot.appendChild(note);
    var stage = mk('section', 'px-stage'); stage.appendChild(top); stage.appendChild(view); stage.appendChild(feats); stage.appendChild(foot);

    /* DIREITA: controles */
    var ctl = mk('section', 'px-ctl');
    var g1 = mk('div', 'px-grp', '<span class="px-gl">Tamanho do grupo</span>'); g1.appendChild(seg);
    var g2 = mk('div', 'px-grp', '<span class="px-gl">Período</span>'); g2.appendChild(chips);
    if (cust) { cust.insertBefore(mk('span', 'lbl', 'Quantos dias?'), cust.firstChild); g2.appendChild(cust); }
    ctl.appendChild(g1); ctl.appendChild(g2);
    cta.classList.add('px-cta');
    cta.innerHTML = '<span class="px-cl"><svg class="pixlogo" viewBox="0 0 512 512" aria-hidden="true"><use href="#i-pix"/></svg>Pagar com Pix</span><span aria-hidden="true">→</span>';
    ctl.appendChild(cta);

    var dock = mk('div', 'px-dock'); dock.appendChild(stage); dock.appendChild(ctl);
    plan.textContent = ''; plan.appendChild(dock);

    mirror(price, big);
    new MutationObserver(function () { mirror(price, big); }).observe(price, { childList: true, characterData: true, subtree: true });
  }

  /* abas: um card por vez (Base / VIP ...) */
  var active = 0, tabs = mk('div', 'px-tabs'); tabs.setAttribute('role', 'tablist');
  grid.parentNode.insertBefore(tabs, grid);
  function sync() {
    var ps = Array.prototype.slice.call(grid.querySelectorAll('.plan'));
    if (active >= ps.length) active = 0;
    tabs.textContent = ''; tabs.style.setProperty('--n', ps.length || 1); tabs.style.setProperty('--i', active);
    tabs.hidden = ps.length < 2;
    ps.forEach(function (p, i) {
      p.classList.toggle('px-off', i !== active);
      var h = p.querySelector('h3'), b = mk('button', 'px-tab' + (i === active ? ' on' : ''), esc(h ? h.textContent : 'Plano ' + (i + 1)));
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === active);
      b.addEventListener('click', function () { active = i; sync(); });
      tabs.appendChild(b);
    });
  }
  function run() { Array.prototype.forEach.call(grid.querySelectorAll('.plan:not([data-sx])'), build); sync(); }
  new MutationObserver(run).observe(grid, { childList: true });

  /* feedback imediato ao gerar o Pix (e evita clique duplo, que cria 2 cobranças) */
  grid.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.px-cta'); if (!b || b.classList.contains('px-busy')) return;
    b.classList.add('px-busy'); setTimeout(function () { b.classList.remove('px-busy'); }, 8000);
  }, true);

  var F = '"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif';
  var css = [
    '@keyframes pxrv{to{opacity:1;filter:blur(0);transform:none}}',
    '#plansGrid{display:block!important;max-width:1040px;margin:0 auto}',
    '.px-off{display:none!important}',
    '.px-tabs{--n:2;--i:0;position:relative;display:grid;grid-template-columns:repeat(var(--n),1fr);max-width:1040px;margin:0 auto 16px;padding:5px;border-radius:20px;border:1px solid rgba(255,255,255,.07);background:rgba(12,12,16,.8)}',
    '.px-tabs[hidden]{display:none}',
    '.px-tabs::before{content:"";position:absolute;top:5px;bottom:5px;left:5px;width:calc((100% - 10px)/var(--n));border-radius:15px;background:linear-gradient(135deg,rgba(var(--rgb),.45),rgba(var(--rgb2),.3));border:1px solid color-mix(in srgb,var(--pri) 45%,transparent);transform:translateX(calc(var(--i)*100%));transition:transform .45s var(--ease)}',
    '.px-tab{position:relative;z-index:1;padding:16px 10px;border:0;background:transparent;font:500 16px ' + F + ';color:#a1a1aa;cursor:pointer;border-radius:15px;transition:color .2s}',
    '.px-tab.on{color:#f4f4f6}',
    '.px-tab:focus-visible{outline:2px solid var(--pri2);outline-offset:2px}',
    '@keyframes pxspin{to{transform:rotate(360deg)}}',
    '.plan .btn.px-cta.px-busy{pointer-events:none;opacity:.85}',
    '.px-busy .pixlogo{display:none}',
    '.px-busy .px-cl::before{content:"";width:18px;height:18px;border-radius:50%;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;animation:pxspin .7s linear infinite}',

    /* dock com aurora */
    '.plan{container-type:inline-size;font-family:' + F + ';padding:12px;border-radius:36px;border:1px solid rgba(255,255,255,.07);overflow:hidden;box-shadow:0 24px 50px rgba(0,0,0,.5);',
    'background:radial-gradient(90% 120% at 10% 0%,rgba(var(--rgb),.24),transparent 55%),radial-gradient(90% 120% at 90% 15%,rgba(var(--rgb2),.26),transparent 55%),radial-gradient(80% 100% at 50% 100%,rgba(88,28,135,.20),transparent 60%),#0c0c10}',
    '.plan::before,.plan::after{display:none}',
    '.plan.vip{border-color:color-mix(in srgb,var(--sec) 45%,rgba(255,255,255,.07))}',
    '.px-dock{display:grid;grid-template-columns:1.15fr 1fr;gap:12px;height:100%}',
    '@container (max-width:700px){.px-dock{grid-template-columns:1fr}.px-big .char-reveal{font-size:56px}}',

    /* visor */
    '.px-stage{display:flex;flex-direction:column;gap:22px;padding:34px;border-radius:28px;border:1px solid rgba(255,255,255,.05);background:rgba(14,14,19,.55);}',
    '.px-top{display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '.px-id{display:flex;align-items:center;gap:10px}',
    '.px-orb{width:22px;height:22px;border-radius:50%;background:conic-gradient(from 120deg,var(--ok),var(--pri),var(--sec),var(--ok))}',
    '.px-id h3{margin:0;font:500 17px ' + F + ';color:#d4d4d8;letter-spacing:0}',
    '.px-top .tag{position:static;margin:0;font:500 12px ' + F + ';padding:4px 11px;border-radius:99px;letter-spacing:.3px;background:rgba(var(--rgb2),.3);color:var(--pri2);border:0}',
    '.px-view{margin:12px 0 8px}',
    '.px-cap{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;color:#8b8b95;margin-bottom:10px}',
    '.px-chip{padding:4px 11px;border-radius:99px;font-size:12px;font-weight:500;color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}',
    '.px-big{display:flex;align-items:baseline;flex-wrap:wrap;min-height:90px}',
    '.px-sym{font-size:30px;font-weight:300;color:#6b6b75;margin-right:10px}',
    '.px-big .char-reveal{display:inline-block;font-size:76px;font-weight:300;letter-spacing:-3px;color:#f4f4f6;line-height:1;opacity:0;filter:blur(12px);transform:translateY(10px) scale(.94);animation:pxrv .55s cubic-bezier(.16,1,.3,1) forwards}',
    '.px-big .char-reveal.cent{font-size:36px;color:#8b8b95;letter-spacing:-.5px}',
    '.px-big>:not(.char-reveal):not(.px-sym){font-size:15px;font-weight:400;color:#6b6b75;margin-left:12px;letter-spacing:0}',
    '.px-real{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    '.plan .px-desc{margin:12px 0 0;padding:0;border:0;font-size:15px;line-height:1.6;color:#8b8b95}',
    '.plan .feats{flex:1;display:flex;flex-direction:column;justify-content:flex-start;gap:14px;margin:0;padding:0}',
    '.plan .feats li{align-items:center;gap:12px;font-size:15px;line-height:1.4;color:#c9c9d1}',
    '.plan .feats svg{flex-shrink:0;width:24px;height:24px;margin:0;padding:5px;border-radius:50%;color:var(--ok);background:color-mix(in srgb,var(--ok) 15%,transparent);stroke-width:2.6}',
    '.plan .feats li.px-all{color:var(--pri2);font-weight:500}',
    '.px-foot{padding-top:16px;border-top:1px solid rgba(255,255,255,.05);font-size:13px;color:#8b8b95}',
    '.plan .note{margin:0;font-size:13px;color:#8b8b95}',

    /* controles */
    '.px-ctl{display:flex;flex-direction:column;justify-content:space-between;gap:22px;padding:30px;border-radius:28px;border:1px solid rgba(255,255,255,.04);background:rgba(9,9,12,.72)}',
    '.px-gl{display:block;font-size:13px;color:#8b8b95;margin-bottom:10px}',
    '.plan .seg{position:relative;display:grid;grid-template-columns:1fr 1fr;margin:0;padding:4px;border-radius:16px;border:1px solid rgba(255,255,255,.06);background:rgba(255,255,255,.02)}',
    '.plan .seg::before{content:"";position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:12px;background:rgba(var(--rgb),.28);border:1px solid color-mix(in srgb,var(--pri) 40%,transparent);transition:transform .45s var(--ease)}',
    '.plan .seg:has(button:nth-child(2).on)::before{transform:translateX(100%)}',
    '.plan .seg button{position:relative;z-index:1;padding:14px 8px;font:400 14px ' + F + ';border-radius:12px;background:transparent!important;box-shadow:none!important;border:0;color:#a1a1aa}',
    '.plan .seg button.on{color:#f4f4f6}',
    '.px-periods{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}',
    '.px-t{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid rgba(255,255,255,.04);background:rgba(255,255,255,.025);color:#a1a1aa;font:400 14px ' + F + ';cursor:pointer;text-align:left;transition:background .2s,color .2s,border-color .2s}',
    '.px-t .px-l{display:flex;align-items:center;gap:8px;font-weight:500;color:inherit}',
    '.px-t .px-p{font-size:12px;opacity:.6;font-family:' + F + '}',
    '.px-t .px-p:empty{display:none}',
    '.px-t em{font:600 10px ' + F + ';font-style:normal;padding:2px 7px;border-radius:99px;background:rgba(var(--rgb2),.35);color:var(--pri2)}',
    '.px-t:hover{background:rgba(255,255,255,.06);color:#f4f4f6}',
    '.px-t.on{background:rgba(var(--rgb),.26);border-color:color-mix(in srgb,var(--pri) 45%,transparent);color:#f4f4f6}',
    '.px-t.px-c{border-style:dashed}.px-t.px-c.on{border-style:solid}',
    '.px-t:focus-visible,.plan .seg button:focus-visible{outline:2px solid var(--pri2);outline-offset:2px}',
    '.plan .cust{margin:10px 0 0;padding:18px;border:1px solid rgba(255,255,255,.06);border-radius:18px;background:rgba(255,255,255,.02);font-size:14px}',
    '.plan .cust>.lbl{display:block;margin-bottom:12px;font-size:13px;font-weight:400;letter-spacing:0;text-transform:none;color:#8b8b95}',
    '.plan .cust .quick{margin-top:14px}.plan .cust .dt{margin-top:14px;padding-top:14px;border-top:1px dashed rgba(255,255,255,.08);font-size:13px}',
    '.plan .cust input,.plan .cust button{font-size:16px}',
    '.plan .btn.px-cta{width:100%;margin:0;height:auto;padding:19px 22px;border-radius:18px;display:flex;justify-content:space-between;align-items:center;font:500 16px ' + F + ';color:#f4f4f6;',
    'background:linear-gradient(135deg,rgba(var(--rgb),.5),rgba(var(--rgb2),.34))!important;border:1px solid color-mix(in srgb,var(--pri) 45%,transparent);box-shadow:none;transition:filter .2s,border-color .2s}',
    '.plan .btn.px-cta:hover{filter:brightness(1.2);border-color:var(--pri2)}',
    '.px-cl{display:flex;align-items:center;gap:12px}',
    '.px-cta .pixlogo{width:22px;height:22px;filter:brightness(0) invert(1)}',

    '@media(max-width:480px){.plans{grid-template-columns:1fr}.plan{border-radius:26px}}',
    '@media(prefers-reduced-motion:reduce){.px-tabs::before{transition:none}.px-busy .px-cl::before{animation:none}.px-big .char-reveal{animation:none;opacity:1;filter:none;transform:none}.plan .seg::before{transition:none}}'
  ].join('');
  var st = document.createElement('style'); st.id = 'px-css'; st.textContent = css; document.head.appendChild(st);

  run();
})();
