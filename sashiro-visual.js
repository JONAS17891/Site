/* =========================================================
   Sashiro · visual novo
   1) Dashboard reorganizado
   2) Tela inicial para quem ainda não entrou
   3) Cartão de login (Google)
   4) Login que funciona no iPhone
   Este arquivo é carregado depois do script principal do index.html.
   ========================================================= */
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

const auth = getAuth(getApp());
const root = document.documentElement;
const $ = s => document.querySelector(s);
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const WA = '5511962201934';
const SEEN = 'sashiro-lp-seen';

const UA = navigator.userAgent;
const IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const INAPP = /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|MicroMessenger|WhatsApp|; wv\)/i.test(UA);

let seenMem = false, resolved = false, user = null, lpTimer = null;
const seen = () => seenMem || (() => { try { return sessionStorage.getItem(SEEN) === '1'; } catch (e) { return false; } })();
const mark = on => { seenMem = on; try { on ? sessionStorage.setItem(SEEN, '1') : sessionStorage.removeItem(SEEN); } catch (e) {} };

/* =========================================================
   1) DASHBOARD
   Mantém a parte de cima (boas-vindas) e refaz o resto.
   Os ids que o script principal usa continuam todos aqui.
   ========================================================= */
function buildDash() {
  const v = $('#v-dashboard'), hero = v && v.querySelector('.hero2');
  if (!v || !hero || v.dataset.dbx) return;
  v.dataset.dbx = '1';
  const keep = id => { const el = document.getElementById(id); return el ? el.textContent : ''; };
  const avg = keep('stAvg') || '5.0', cnt = keep('stCnt') || '0';
  const banT = keep('banT') || 'Sem novidades por enquanto';
  const banS = keep('banS') || 'Quando algo mudar no Sashiro, aparece aqui.';
  [...v.children].forEach(c => { if (c !== hero) c.remove(); });
  v.insertAdjacentHTML('beforeend', `
    <div class="dbx-sec"><h3>O que você quer fazer?</h3></div>
    <div class="dbx-quick">
      <a class="dbx-q" href="#planos"><span class="qi">${ic('plan')}</span><span><b>Planos</b><small>Alugue ou renove o bot</small></span></a>
      <a class="dbx-q" href="#planos" data-dbx-tab="grupos"><span class="qi">${ic('users')}</span><span><b>Meus grupos</b><small>Adicione o link do seu grupo</small></span></a>
      <a class="dbx-q" href="#numeros"><span class="qi">${ic('phone')}</span><span><b>Números virtuais</b><small>Compre e receba códigos</small></span></a>
      <a class="dbx-q" href="#comandos"><span class="qi">${ic('cmd')}</span><span><b>Comandos</b><small>Veja tudo que o bot faz</small></span></a>
    </div>

    <div class="dbx-sec"><h3>Sua conta</h3></div>
    <div class="dbx-stats">
      <div class="card stat al-stat"><span class="lbl">Plano</span><b>—</b><span class="dt">Entre para ver</span></div>
      <div class="card stat al-stat"><span class="lbl">Dias restantes</span><b>—</b><span class="dt"></span></div>
      <div class="card stat al-stat"><span class="lbl">Última movimentação</span><b>—</b><span class="dt">Nenhuma fatura</span></div>
      <div class="card stat"><span class="lbl">Nota dos clientes</span><b id="stAvg">${avg}</b><span class="dt"><span id="stCnt">${cnt}</span> avaliações</span></div>
    </div>
    <span id="stPlan" hidden></span>

    <div class="dbx-sec"><h3>Novidades e primeiros passos</h3></div>
    <div class="dbx-two">
      <div class="card dbx-news">
        <span class="lbl">Última novidade</span>
        <b id="banT"></b>
        <span class="s" id="banS"></span>
        <a class="btn ghost" href="#updates">Ver atualizações</a>
      </div>
      <div class="card dbx-steps">
        <span class="lbl">Como começar</span>
        <ol>
          <li><b>1</b><div><a href="#planos">Escolha um plano</a><small>Pague por Pix e ele ativa sozinho.</small></div></li>
          <li><b>2</b><div><a href="#planos" data-dbx-tab="grupos">Adicione seu grupo</a><small>Cole o link de convite e o bot entra.</small></div></li>
          <li><b>3</b><div><a href="#comandos">Veja os comandos</a><small>Mais de 200 comandos em 10 menus.</small></div></li>
        </ol>
      </div>
    </div>

    <div class="dbx-sec"><h3>O que os clientes dizem</h3><a href="#avaliacoes">Ver todas</a></div>
    <div class="dbx-rvs" id="dbxRv"><div class="card empty" style="grid-column:1/-1">Carregando…</div></div>

    <p class="dbx-foot">O Sashiro é um bot de WhatsApp para aluguel em grupos: downloads, moderação, figurinhas e brincadeiras.
      <a href="/planos/">Planos e preços</a> · <a href="/comandos/">Lista de comandos</a></p>`);
  $('#banT').textContent = banT; $('#banS').textContent = banS;

  /* "Adicione seu grupo" abre direto a aba Meus grupos */
  v.addEventListener('click', e => {
    const a = e.target.closest('[data-dbx-tab]'); if (!a) return;
    setTimeout(() => { const b = document.querySelector('#dkNavP .dk-b[data-t="' + a.dataset.dbxTab + '"]'); b && b.click(); }, 0);
  });

  syncRv();
  const list = $('#rvList'); if (list) new MutationObserver(syncRv).observe(list, { childList: true });
}
/* mostra as 3 avaliações mais novas, direto da lista de Avaliações */
function syncRv() {
  const box = $('#dbxRv'); if (!box) return;
  const items = [...document.querySelectorAll('#rvList .item.it')].slice(0, 3);
  box.replaceChildren();
  if (!items.length) {
    const d = document.createElement('div'); d.className = 'card empty'; d.style.gridColumn = '1/-1';
    d.textContent = 'Ainda não há avaliações. Seja a primeira pessoa a avaliar!'; box.append(d); return;
  }
  items.forEach(it => {
    const n = it.querySelectorAll('.stars svg:not(.e)').length;
    const card = document.createElement('div'); card.className = 'card dbx-rv';
    const h = document.createElement('div'); h.className = 'h';
    const b = document.createElement('b'); b.textContent = (it.querySelector('.who b') || {}).textContent || '';
    const st = document.createElement('span'); st.className = 'st'; st.textContent = '★'.repeat(n) + '☆'.repeat(5 - n);
    const p = document.createElement('p'); p.textContent = (it.querySelector('p') || {}).textContent || '';
    h.append(b, st); card.append(h, p); box.append(card);
  });
}
buildDash();

/* =========================================================
   2) TELA INICIAL
   ========================================================= */
const FEATS = [
  ['down', 'Downloads', 'Músicas, vídeos e reels do YouTube, TikTok, Instagram e outros direto no grupo.'],
  ['shieldck', 'Moderação', 'Banir, avisar, silenciar e mais de 15 proteções automáticas contra spam e links.'],
  ['star', 'Figurinhas e IA', 'Crie figurinhas na hora e converse com inteligência artificial sem sair do WhatsApp.'],
  ['trophy', 'RPG e Coins', 'Level, pets, Pokémon e uma economia própria para animar o grupo.'],
  ['chat', 'Brincadeiras', 'Jogos, rankings, casal-web e interações para o grupo não parar de falar.'],
  ['phone', 'Números virtuais', 'Compre números para receber códigos de verificação, com saldo por Pix.']
];
document.body.insertAdjacentHTML('beforeend', `
<div id="lp" class="boot">
  <div class="lp-boot"><span class="lp-logo">${ic('bot')}</span></div>
  <div class="lp-page">
    <header class="lp-nav">
      <div class="lp-brand"><span class="lp-logo">${ic('bot')}</span><div><b>Sashiro</b><small>Bot de WhatsApp</small></div></div>
      <nav class="lp-links" aria-label="Seções">
        <button type="button" data-lp-go="lp-top">Início</button>
        <button type="button" data-lp-go="lp-recursos">Recursos</button>
        <button type="button" data-lp-explore="planos">Planos</button>
        <button type="button" data-lp-explore="comandos">Comandos</button>
        <button type="button" data-lp-explore="parcerias">Parcerias</button>
      </nav>
      <div class="lp-cta">
        <button class="btn ghost" type="button" data-lp-login="in">Entrar</button>
        <button class="btn" type="button" data-lp-login="up">Criar conta</button>
      </div>
    </header>

    <section class="lp-hero" id="lp-top">
      <div>
        <h2 class="lp-h1">Seu grupo merece um bot que <span>faz tudo.</span></h2>
        <p class="lp-p">Downloads, moderação, figurinhas, RPG e brincadeiras no WhatsApp. Você aluga por Pix, o plano ativa sozinho e o bot entra no seu grupo em minutos.</p>
        <div class="lp-btns">
          <button class="btn" type="button" data-lp-login="up">Começar agora</button>
          <button class="btn ghost" type="button" data-lp-explore="comandos">Ver os comandos</button>
        </div>
        <div class="lp-chips">
          <span class="lp-chip">${ic('star')}<span id="lpRate">Avaliações de clientes</span></span>
          <span class="lp-chip">${ic('cmd')}Mais de 200 comandos</span>
          <span class="lp-chip">${ic('bolt')}Pix com ativação automática</span>
        </div>
      </div>
      <div class="lp-stage" aria-hidden="true">
        <div class="lp-mock">
          <div class="bar"><i></i><i></i><i></i><span>sashirobot.site</span></div>
          <div class="body">
            <small class="k">Bem-vindo de volta</small>
            <h3>Seu espaço no Sashiro</h3>
            <div class="big"><b>Controle tudo sem complicação.</b><span>Plano, grupos e números virtuais no mesmo painel.</span></div>
            <div class="tiles">
              <div>${ic('down')}<small>Downloads</small><b>Rápidos</b></div>
              <div>${ic('shieldck')}<small>Moderação</small><b>Automática</b></div>
              <div>${ic('wallet')}<small>Pagamento</small><b>Por Pix</b></div>
            </div>
            <div class="foot"><span>Serviços operacionais</span><em><i style="height:6px"></i><i style="height:12px"></i><i style="height:9px"></i><i style="height:16px"></i><i style="height:11px"></i><i style="height:18px"></i><i style="height:13px"></i><i style="height:17px"></i></em></div>
          </div>
        </div>
        <span class="lp-tag a">${ic('spark')}Tudo em um lugar</span>
        <span class="lp-tag b">${ic('shieldck')}Ambiente protegido</span>
      </div>
    </section>

    <section class="lp-sec" id="lp-recursos">
      <h2 class="t">Tudo que seu grupo precisa</h2>
      <p class="s">Os 10 menus do Sashiro já vêm liberados em qualquer plano. É só alugar e usar.</p>
      <div class="lp-feats">${FEATS.map(f => `<div class="lp-f"><span class="qi">${ic(f[0])}</span><h3>${f[1]}</h3><p>${f[2]}</p></div>`).join('')}</div>
    </section>

    <section class="lp-end">
      <h2>Pronto para colocar o Sashiro no seu grupo?</h2>
      <p>Planos de 1 dia até permanente. Pagamento por Pix, sem cobrança recorrente.</p>
      <div class="row"><button class="btn" type="button" data-lp-login="up">Criar minha conta</button><button class="btn ghost" type="button" data-lp-explore="planos">Ver planos</button></div>
    </section>

    <footer class="lp-foot">
      <span>© Sashiro Bot</span>
      <button type="button" data-lp-explore="termos">Termos</button>
      <button type="button" data-lp-explore="">Explorar o painel</button>
      <a href="https://wa.me/${WA}" target="_blank" rel="noopener">WhatsApp</a>
    </footer>
  </div>
</div>`);
const lp = $('#lp');
root.classList.add('lp-on');

function showLp() {
  clearTimeout(lpTimer); lp.hidden = false; lp.classList.remove('boot');
  requestAnimationFrame(() => lp.classList.remove('hide')); root.classList.add('lp-on');
}
function hideLp() {
  lp.classList.remove('boot'); lp.classList.add('hide'); root.classList.remove('lp-on');
  clearTimeout(lpTimer); lpTimer = setTimeout(() => { lp.hidden = true; }, 520);
}
function explore(hash) { mark(true); hideLp(); if (hash) location.hash = '#' + hash; }

lp.addEventListener('click', e => {
  const b = e.target.closest('[data-lp-login],[data-lp-go],[data-lp-explore]'); if (!b) return;
  if (b.dataset.lpLogin) return openLogin(b.dataset.lpLogin);
  if (b.dataset.lpGo) { const el = document.getElementById(b.dataset.lpGo); if (el) el.scrollIntoView({ behavior: 'smooth' }); return; }
  explore(b.dataset.lpExplore);
});

/* a nota e a quantidade de avaliações vêm da própria página de Avaliações */
function syncRate() {
  const a = ($('#rvAvg') || {}).textContent || '', c = ($('#rvCnt') || {}).textContent || '', el = $('#lpRate');
  if (el) el.textContent = /\d/.test(a) && /\d/.test(c) ? 'Nota ' + a + ' · ' + c : 'Avaliações de clientes';
}
['#rvAvg', '#rvCnt'].forEach(s => { const el = $(s); if (el) new MutationObserver(syncRate).observe(el, { childList: true, characterData: true, subtree: true }); });
syncRate();

/* =========================================================
   3) CARTÃO DE LOGIN
   ========================================================= */
const GOOGLE = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const COPY = {
  in: { t: 'Bem-vindo de volta', s: 'Acesse seu painel e continue de onde parou.', q: 'Ainda não tem conta?', b: 'Criar conta grátis', next: 'up' },
  up: { t: 'Criar sua conta', s: 'Entre com o Google e sua conta é criada na hora.', q: 'Já tem conta?', b: 'Entrar', next: 'in' }
};
document.body.insertAdjacentHTML('beforeend', `
<div class="lg-bg" id="lg" hidden>
  <div class="lg-card" role="dialog" aria-modal="true" aria-labelledby="lgTitle">
    <button class="lg-x" type="button" data-lg-close aria-label="Fechar">${ic('x')}</button>
    <div class="lg-head"><span class="lp-logo">${ic('bot')}</span><div><small>Sashiro Bot</small><h2 id="lgTitle"></h2><p id="lgSub"></p></div></div>
    <div class="lg-warn" id="lgWarn" hidden>Você abriu o site <b>dentro de outro app</b> (Instagram, WhatsApp, TikTok…) e o Google não deixa entrar por aí. Toque nos três pontinhos e escolha <b>Abrir no navegador</b>, ou <button type="button" id="lgCopy">copie o link</button> e cole no Safari ou no Chrome.</div>
    <button class="lg-g" id="lgGo" type="button">${GOOGLE}<span id="lgGoT">Continuar com Google</span></button>
    <div class="lg-err" id="lgErr" role="alert"></div>
    <ul class="lg-perks"><li>${ic('shield')}Dados protegidos</li><li>${ic('bolt')}Sem senha para decorar</li><li>${ic('ok')}Conta criada na hora</li></ul>
    <p class="lg-sw"><span id="lgQ"></span> <button type="button" id="lgSw"></button></p>
    <p class="lg-terms">Ao continuar, você concorda com os <a href="#termos" data-lg-close>Termos</a> do Sashiro.</p>
  </div>
</div>`);
const lg = $('#lg');
let lgMode = 'in';
function setMode(m) {
  lgMode = m; const c = COPY[m];
  $('#lgTitle').textContent = c.t; $('#lgSub').textContent = c.s; $('#lgQ').textContent = c.q; $('#lgSw').textContent = c.b;
}
function showErr(m) { $('#lgErr').textContent = m || ''; }
function busy(on) {
  const b = $('#lgGo'); b.disabled = on;
  b.querySelector('svg, .spin').outerHTML = on ? '<i class="spin"></i>' : GOOGLE;
  $('#lgGoT').textContent = on ? 'Abrindo o Google…' : 'Continuar com Google';
}
function openLogin(mode) {
  setMode(mode || 'in'); showErr(''); busy(false);
  $('#lgWarn').hidden = !INAPP;
  lg.hidden = false; setTimeout(() => $('#lgGo').focus(), 50);
}
function closeLogin() { lg.hidden = true; }
lg.addEventListener('click', async e => {
  if (e.target === lg || e.target.closest('[data-lg-close]')) return closeLogin();
  if (e.target.id === 'lgSw') return setMode(COPY[lgMode].next);
  if (e.target.id === 'lgCopy') { try { await navigator.clipboard.writeText(location.origin + '/'); e.target.textContent = 'link copiado!'; } catch (x) {} return; }
  if (e.target.closest('#lgGo')) {
    showErr(''); busy(true);
    try { await window.sashiroLogin(); } catch (err) { showErr(err.message); }
    busy(false);
  }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !lg.hidden) closeLogin(); });

/* qualquer botão "Entrar com Google" do painel abre este cartão */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-login], #meBtn');
  if (!t || t.closest('#lg')) return;
  if (t.id === 'meBtn' && auth.currentUser) return; /* quem já entrou continua saindo normalmente */
  e.preventDefault(); e.stopPropagation(); openLogin('in');
}, true);

/* =========================================================
   4) LOGIN QUE FUNCIONA NO IPHONE
   No iPhone o Safari bloqueia o armazenamento entre sites diferentes, e é
   isso que causa o erro "missing initial state". Aqui o login usa
   redirecionamento no iPhone (mais estável) e traduz os erros.
   O principal da correção é o authDomain do index.html + vercel.json.
   ========================================================= */
function friendly(e) {
  const c = (e && e.code) || '', m = String((e && e.message) || '');
  if (/missing initial state/i.test(m) || c === 'auth/web-storage-unsupported')
    return 'O navegador bloqueou o armazenamento do login. Abra o site direto no Safari (não dentro de outro app), saia da aba privada e tente de novo.';
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return '';
  if (c === 'auth/network-request-failed') return 'Sem conexão. Confira a internet e tente de novo.';
  if (c === 'auth/unauthorized-domain') return 'Este endereço ainda não está liberado no Firebase (Domínios autorizados).';
  return 'Não consegui entrar agora. Tente de novo em instantes.';
}
window.sashiroLogin = async () => {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  try {
    if (IOS) { await signInWithRedirect(auth, p); return; }
    await signInWithPopup(auth, p);
  } catch (e) {
    if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
      try { await signInWithRedirect(auth, p); return; } catch (e2) { e = e2; }
    }
    const m = friendly(e);
    if (m) { console.error(e); throw new Error(m); }
  }
};
/* quando o Google volta para o site (redirecionamento), mostra o erro se houver */
getRedirectResult(auth).catch(e => { const m = friendly(e); if (m) { console.error(e); openLogin('in'); showErr(m); } });

/* =========================================================
   Quem decide se mostra a tela inicial
   ========================================================= */
onAuthStateChanged(auth, u => {
  const was = user; user = u; resolved = true;
  if (u) { closeLogin(); hideLp(); return; }
  if (was) mark(false); /* saiu da conta: volta a mostrar a tela inicial */
  seen() ? hideLp() : showLp();
});
setTimeout(() => { if (!resolved) hideLp(); }, 6000); /* segurança: nunca prende o site */
