/* Suporte do Sashiro (IA + atendente). Aparece só para quem está logado.
   No index.html, depois do script principal:
   <script type="module" src="/sashiro-ajuda.js"></script> */
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

import { getFirestore, collection, doc, query, orderBy, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const auth = getAuth(getApp()), db = getFirestore(getApp());
const API = (window.SASHIRO_API || '').replace(/\/$/, '');
const ZAP = 'https://wa.me/5511962201934?text=' + encodeURIComponent('Olá! Preciso de ajuda com o Sashiro.');

/* Perguntas prontas: resposta fixa, sem gastar a cota do Groq */
const PRONTAS = [
  ['Como pago?', 'Vá em Planos, na aba Planos (barra de baixo). Escolha o plano, o tamanho do grupo e o período, toque em Pagar e gere o Pix. A ativação é automática.'],
  ['Como adiciono meu grupo?', 'Com o plano ativo, vá em Planos, na aba Meus grupos. Cole o link de convite do grupo e toque em Adicionar grupo. O bot entra sozinho.'],
  ['Tem reembolso?', 'Sim, até 14 dias depois da confirmação do pagamento, descontando o tempo usado. Para pedir, toque em "Falar com atendente".'],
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
.aj-m.sis{align-self:center;text-align:center;color:var(--faint);font-size:12px}
.aj-m.adm{align-self:flex-start;background:var(--s2);border:1px solid var(--ok);border-bottom-left-radius:4px}
.aj-m small{display:block;font-size:11px;color:var(--ok);font-weight:700}
.aj-intro,.aj-msgs{display:flex;flex-direction:column;gap:8px}
#ajBtn.novo::after{content:"";position:absolute;top:2px;right:2px;width:13px;height:13px;border-radius:50%;background:var(--ok)}
.aj-links{display:flex;justify-content:center;gap:16px;margin-top:8px}
.aj-links button{font-size:12px;font-weight:700;color:var(--tx)}
.aj-ft a{display:block;text-align:center;font-size:12px;color:var(--dim);text-decoration:underline}
html.natal #ajBtn,html.natal .aj-send{background:#DC2626}
@media(max-width:980px){body:has(.dock.show) #ajBtn{bottom:calc(96px + env(safe-area-inset-bottom))}}
@media(max-width:600px){#ajBtn{right:14px}#ajBox{left:0;right:0;bottom:0;width:auto;height:85dvh;border-radius:18px 18px 0 0;padding-bottom:env(safe-area-inset-bottom)}}
`;
document.head.appendChild(css);

document.body.insertAdjacentHTML('beforeend', `
<button id="ajBtn" type="button" aria-label="Abrir ajuda" hidden><svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20l1.1-5.4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .7-1 1.4M12 15.8h.01"/></svg></button>
<div id="ajBox" role="dialog" aria-label="Assistente do Sashiro" hidden>
  <div class="aj-hd"><div><b>Suporte Sashiro</b><small id="ajSub"></small></div><button class="aj-x" id="ajX" type="button" aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
  <div class="aj-log" id="ajLog" aria-live="polite"></div>
  <div class="aj-ft">
    <form id="ajForm"><input id="ajInp" maxlength="400" placeholder="Digite sua dúvida…" autocomplete="off" aria-label="Sua dúvida"><button class="aj-send" id="ajSend" type="submit" aria-label="Enviar"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
    <div class="aj-links"><button id="ajHum" type="button">Falar com atendente</button><a href="${ZAP}" target="_blank" rel="noopener">WhatsApp</a></div>
  </div>
</div>`);

const $ = s => document.querySelector(s);
const btn = $('#ajBtn'), box = $('#ajBox'), log = $('#ajLog'), inp = $('#ajInp'), send = $('#ajSend');
let busy = false, parar = [], humano = false, ultimaAdm = 0, intro, msgs, pendente = null;

const rolar = () => { log.scrollTop = log.scrollHeight; };
function bolha(texto, quem, onde = msgs) {
  const d = document.createElement('div'); d.className = 'aj-m ' + quem; d.textContent = texto;  /* textContent: nada vira HTML */
  onde.appendChild(d); rolar(); return d;
}
const visto = () => { if (auth.currentUser && ultimaAdm) try { localStorage.setItem('aj_visto_' + auth.currentUser.uid, ultimaAdm); } catch (e) {} btn.classList.remove('novo'); };
function estado() {
  $('#ajSub').textContent = humano ? 'Aguardando ou falando com um atendente' : 'Respostas automáticas, pode errar';
  $('#ajHum').hidden = humano;
}
function inicio(u) {
  parar.forEach(f => f()); parar = []; busy = false; humano = false; ultimaAdm = 0; pendente = null;
  send.disabled = false; $('#ajHum').disabled = false; inp.value = ''; btn.classList.remove('novo');
  log.innerHTML = '<div class="aj-intro"></div><div class="aj-msgs"></div>';
  [intro, msgs] = log.children; estado();
  bolha('Oi! Posso tirar dúvidas sobre o Sashiro. Escolha uma pergunta ou escreva a sua.', 'bot', intro);
  const c = document.createElement('div'); c.className = 'aj-chips';
  PRONTAS.forEach(([q, r]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = q;
    b.onclick = () => { bolha(q, 'eu', intro); bolha(r, 'bot', intro); };
    c.appendChild(b);
  });
  intro.appendChild(c);
  if (!u) return;
  const ref = doc(db, 'suporte', u.uid);
  const falhou = e => console.warn('[suporte]', e.code || e);
  parar.push(onSnapshot(ref, s => { humano = !!s.data()?.humano; estado(); }, falhou));
  parar.push(onSnapshot(query(collection(ref, 'mensagens'), orderBy('em', 'desc'), limit(50)), s => {
    msgs.innerHTML = '';
    s.docs.map(d => d.data()).reverse().forEach(m => {
      const d = bolha(m.texto, { cliente: 'eu', atendente: 'adm', sistema: 'sis' }[m.de] || 'bot');
      if (m.de === 'atendente') { const n = document.createElement('small'); n.textContent = m.autor && m.autor !== 'Dono' ? m.autor + ' · Atendente' : 'Atendente'; d.prepend(n); ultimaAdm = m.em; }
    });
    if (pendente) msgs.appendChild(pendente);
    rolar();
    let lido = 0; try { lido = Number(localStorage.getItem('aj_visto_' + u.uid)) || 0; } catch (e) {}
    if (!box.hidden) visto(); else btn.classList.toggle('novo', ultimaAdm > lido);
  }, falhou));
}

async function chamar(dados) {
  const t = await auth.currentUser.getIdToken();
  const r = await fetch(API + '/api/ajuda', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Não consegui enviar agora.');
}

const abrir = sim => { box.hidden = !sim; btn.hidden = sim || !auth.currentUser; if (sim) { visto(); rolar(); if (matchMedia('(pointer:fine)').matches) inp.focus(); } };
btn.onclick = () => abrir(true);
$('#ajX').onclick = () => { abrir(false); btn.focus(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { abrir(false); btn.focus(); } });

async function enviar(dados, q) {
  if (busy || !auth.currentUser) return;
  const onde = msgs;
  busy = true; send.disabled = true; $('#ajHum').disabled = true; inp.value = '';
  pendente = bolha(q ? q : 'Chamando atendente…', q ? 'eu' : 'sis');
  const tirar = () => { pendente?.remove(); pendente = null; };
  try { await chamar(dados); if (onde !== msgs) return; tirar(); }
  catch (err) {
    if (onde !== msgs) return;  /* trocou de conta no meio */
    tirar(); if (q) inp.value = q;
    bolha(err instanceof TypeError ? 'Sem conexão. Tente de novo.' : err.message, 'sis');
  }
  busy = false; send.disabled = false; $('#ajHum').disabled = false;
}
$('#ajForm').onsubmit = e => { e.preventDefault(); const q = inp.value.trim(); if (q) enviar({ texto: q }, q); };
$('#ajHum').onclick = () => enviar({ acao: 'humano' });

const peloAviso = () => { if (location.hash === '#suporte' && auth.currentUser) abrir(true); };
addEventListener('hashchange', peloAviso);
onAuthStateChanged(auth, u => { box.hidden = true; btn.hidden = !u; inicio(u); peloAviso(); });
