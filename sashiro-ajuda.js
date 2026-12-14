/* Bolinha de ajuda do Sashiro. Aparece só para quem está logado.
   No index.html, depois do script principal:
   <script type="module" src="/sashiro-ajuda.js"></script> */
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

const auth = getAuth(getApp());
const API = (window.SASHIRO_API || '').replace(/\/$/, '');
const ZAP = 'https://wa.me/5511962201934?text=' + encodeURIComponent('Olá! Preciso de ajuda com o Sashiro.');

/* Perguntas prontas: resposta fixa, sem gastar a cota do Groq */
const PRONTAS = [
  ['Como pago?', 'Vá em Planos, na aba Planos (barra de baixo). Escolha o plano, o tamanho do grupo e o período, toque em Pagar e gere o Pix. A ativação é automática.'],
  ['Como adiciono meu grupo?', 'Com o plano ativo, vá em Planos, na aba Meus grupos. Cole o link de convite do grupo e toque em Adicionar grupo. O bot entra sozinho.'],
  ['Tem reembolso?', 'Sim, até 14 dias depois da confirmação do pagamento, descontando o tempo usado. Para pedir, chame a gente no WhatsApp.'],
  ['O SMS não chegou', 'Se o código não chegar, o valor volta para o seu saldo. Enquanto estiver aguardando, você também pode tocar em "Cancelar e estornar" na aba Histórico.']
];

const css = document.createElement('style');
css.textContent = `
#ajBtn[hidden],#ajBox[hidden]{display:none!important}
#ajBtn{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:44;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,var(--pri),var(--sec));box-shadow:0 14px 30px -10px rgba(0,0,0,.7);transition:bottom .35s var(--ease),transform .25s}
#ajBtn:hover{transform:scale(1.06)}
#ajBtn svg,#ajBox svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
#ajBtn svg{width:27px;height:27px}
#ajBox{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:60;width:370px;height:min(560px,calc(100dvh - 40px));display:flex;flex-direction:column;background:var(--s1);border:1px solid var(--line);border-top:2px solid var(--pri);border-radius:16px;overflow:hidden;box-shadow:0 30px 70px -20px rgba(0,0,0,.85)}
.aj-hd{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-bottom:1px solid var(--line)}
.aj-hd div{flex:1;min-width:0}.aj-hd b{display:block;font-size:14.5px}.aj-hd small{color:var(--faint);font-size:11.5px}
.aj-x{width:36px;height:36px;border-radius:50%;display:grid;place-items:center}.aj-x:hover{background:var(--s2)}.aj-x svg{width:17px;height:17px}
.aj-log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:8px}
.aj-m{max-width:86%;padding:9px 12px;border-radius:14px;font-size:13.5px;white-space:pre-wrap;overflow-wrap:anywhere}
.aj-m.bot{align-self:flex-start;background:var(--s2);border-bottom-left-radius:4px}
.aj-m.eu{align-self:flex-end;background:rgba(var(--rgb),.3);border-bottom-right-radius:4px}
.aj-m.wait{color:var(--faint)}
.aj-chips{display:flex;flex-wrap:wrap;gap:6px}
.aj-chips button{padding:7px 11px;border:1px solid var(--line);border-radius:99px;font-size:12px;font-weight:600;color:var(--dim)}
.aj-chips button:hover{border-color:var(--pri);color:var(--tx)}
.aj-zap{align-self:flex-start;padding:8px 13px;border:1px solid var(--ok);border-radius:99px;color:var(--ok);font-size:12.5px;font-weight:700}
.aj-ft{border-top:1px solid var(--line);padding:10px}
.aj-ft form{display:flex;gap:8px}
.aj-ft input{flex:1;min-width:0;background:var(--bg);border:1px solid var(--line);border-radius:99px;padding:10px 14px;font-size:16px}
.aj-ft input:focus{outline:0;border-color:var(--pri)}
.aj-send{width:44px;height:44px;border-radius:50%;flex-shrink:0;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,var(--pri),var(--sec))}
.aj-send:disabled{opacity:.5}.aj-send svg{width:19px;height:19px}
.aj-ft a{display:block;text-align:center;margin-top:8px;font-size:12px;color:var(--dim);text-decoration:underline}
html.natal #ajBtn,html.natal .aj-send{background:#DC2626}
@media(max-width:980px){body:has(.dock.show) #ajBtn{bottom:calc(96px + env(safe-area-inset-bottom))}}
@media(max-width:600px){#ajBtn{right:14px}#ajBox{left:0;right:0;bottom:0;width:auto;height:85dvh;border-radius:18px 18px 0 0;padding-bottom:env(safe-area-inset-bottom)}}
`;
document.head.appendChild(css);

document.body.insertAdjacentHTML('beforeend', `
<button id="ajBtn" type="button" aria-label="Abrir ajuda" hidden><svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20l1.1-5.4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .7-1 1.4M12 15.8h.01"/></svg></button>
<div id="ajBox" role="dialog" aria-label="Assistente do Sashiro" hidden>
  <div class="aj-hd"><div><b>Assistente Sashiro</b><small>Respostas automáticas, pode errar</small></div><button class="aj-x" id="ajX" type="button" aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
  <div class="aj-log" id="ajLog" aria-live="polite"></div>
  <div class="aj-ft">
    <form id="ajForm"><input id="ajInp" maxlength="400" placeholder="Digite sua dúvida…" autocomplete="off" aria-label="Sua dúvida"><button class="aj-send" id="ajSend" type="submit" aria-label="Enviar"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
    <a href="${ZAP}" target="_blank" rel="noopener">Falar com uma pessoa no WhatsApp</a>
  </div>
</div>`);

const $ = s => document.querySelector(s);
const btn = $('#ajBtn'), box = $('#ajBox'), log = $('#ajLog'), inp = $('#ajInp'), send = $('#ajSend');
let hist = [], busy = false, sessao = 0;

const rolar = () => { log.scrollTop = log.scrollHeight; };
function bolha(texto, quem) {
  const d = document.createElement('div'); d.className = 'aj-m ' + quem; d.textContent = texto;  /* textContent: nada vira HTML */
  log.appendChild(d); rolar(); return d;
}
function botaoZap() {
  const a = document.createElement('a'); a.className = 'aj-zap'; a.href = ZAP; a.target = '_blank'; a.rel = 'noopener';
  a.textContent = 'Chamar no WhatsApp'; log.appendChild(a); rolar();
}
function inicio() {
  sessao++; hist = []; busy = false; send.disabled = false; log.innerHTML = ''; inp.value = '';
  bolha('Oi! Posso tirar dúvidas sobre o Sashiro. Escolha uma pergunta ou escreva a sua.', 'bot');
  const c = document.createElement('div'); c.className = 'aj-chips';
  PRONTAS.forEach(([q, r]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = q;
    b.onclick = () => {
      if (busy) return;
      bolha(q, 'eu'); bolha(r, 'bot'); hist.push({ role: 'user', content: q }, { role: 'assistant', content: r });
    };
    c.appendChild(b);
  });
  log.appendChild(c);
}

const abrir = sim => { box.hidden = !sim; btn.hidden = sim || !auth.currentUser; if (sim) { rolar(); if (matchMedia('(pointer:fine)').matches) inp.focus(); } };
btn.onclick = () => abrir(true);
$('#ajX').onclick = () => { abrir(false); btn.focus(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { abrir(false); btn.focus(); } });

$('#ajForm').onsubmit = async e => {
  e.preventDefault();
  const q = inp.value.trim(); if (!q || busy || !auth.currentUser) return;
  const minha = sessao;
  busy = true; send.disabled = true; inp.value = '';
  bolha(q, 'eu'); hist.push({ role: 'user', content: q });
  const espera = bolha('Pensando…', 'bot wait');
  try {
    const t = await auth.currentUser.getIdToken();
    const r = await fetch(API + '/api/ajuda', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ mensagens: hist.slice(-6) }) });
    const d = await r.json().catch(() => ({}));
    if (minha !== sessao) return;  /* trocou de conta no meio */
    if (!r.ok) throw new Error(d.error || '');
    espera.remove(); bolha(d.resposta, 'bot'); hist.push({ role: 'assistant', content: d.resposta });
    if (d.humano) botaoZap();
  } catch (err) {
    if (minha !== sessao) return;
    hist.pop(); espera.remove(); inp.value = q;
    bolha(err instanceof TypeError || !err.message ? 'Não consegui responder agora.' : err.message, 'bot'); botaoZap();
  }
  busy = false; send.disabled = false;
  if (!box.hidden && matchMedia('(pointer:fine)').matches) inp.focus();
};

onAuthStateChanged(auth, u => { inicio(); box.hidden = true; btn.hidden = !u; });
