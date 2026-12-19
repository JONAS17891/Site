import { getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, doc, setDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const app = getApp(), auth = getAuth(app), db = getFirestore(app);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

const C = [['BR','Brasil',55],['CA','Canadá',1],['US','Estados Unidos',1],['PT','Portugal',351],['AR','Argentina',54],['MX','México',52],['CO','Colômbia',57],['CL','Chile',56],['PE','Peru',51],['UY','Uruguai',598],['PY','Paraguai',595],['BO','Bolívia',591],['EC','Equador',593],['VE','Venezuela',58],['GB','Reino Unido',44],['ES','Espanha',34],['FR','França',33],['DE','Alemanha',49],['IT','Itália',39],['NL','Países Baixos',31],['SE','Suécia',46],['PL','Polônia',48],['UA','Ucrânia',380],['RU','Rússia',7],['TR','Turquia',90],['IN','Índia',91],['ID','Indonésia',62],['PH','Filipinas',63],['VN','Vietnã',84],['TH','Tailândia',66],['MY','Malásia',60],['JP','Japão',81],['KR','Coreia do Sul',82],['CN','China',86],['HK','Hong Kong',852],['AU','Austrália',61],['NZ','Nova Zelândia',64],['ZA','África do Sul',27],['NG','Nigéria',234],['EG','Egito',20],['MA','Marrocos',212],['KE','Quênia',254],['IL','Israel',972],['SA','Arábia Saudita',966],['AE','Emirados Árabes',971],['PK','Paquistão',92],['BD','Bangladesh',880],['DO','Rep. Dominicana',1809],['CR','Costa Rica',506],['PA','Panamá',507],['GT','Guatemala',502]];
const flag = iso => [...iso].map(c => String.fromCodePoint(127397 + c.charCodeAt(0))).join('');
const flagImg = iso => `<img alt="${iso}" src="https://flagcdn.com/w40/${iso.toLowerCase()}.png" width="24" height="17" style="border-radius:3px;vertical-align:-3px;margin-right:6px;object-fit:cover">`;
const fmt = (ddi, n) => {
  if (ddi === 55 && n.length === 11) return `+55 (${n.slice(0,2)}) ${n.slice(2,7)}-${n.slice(7)}`;
  if (ddi === 55 && n.length === 10) return `+55 (${n.slice(0,2)}) ${n.slice(2,6)}-${n.slice(6)}`;
  if (ddi === 1 && n.length === 10) return `+1 (${n.slice(0,3)}) ${n.slice(3,6)}-${n.slice(6)}`;
  return `+${ddi} ${n.replace(/(\d{3,4})(?=\d)/g, '$1 ')}`;
};

const pane = $('#t-updates');
const card = document.createElement('div');
card.className = 'card';
card.innerHTML = `<h2>Número do bot</h2>
  <div class="sm" style="margin-bottom:14px">Só clientes com plano ativo veem este número. Ao salvar, quem ativou as notificações recebe o aviso com o número novo.</div>
  <div class="row" style="padding-top:0;margin-bottom:14px"><div><span class="lbl">Ativo agora</span><div id="nbNow" style="font:800 30px 'Barlow Condensed',sans-serif;margin-top:4px">—</div><div class="sm" id="nbWhen"></div></div></div>
  <div class="grid">
    <label>Buscar país<input id="nbQ" placeholder="Ex.: canada, brasil, +1…" autocomplete="off"></label>
    <label>País<select id="nbC"></select></label>
    <label>Número (sem o código do país)<input id="nbN" inputmode="numeric" placeholder="4165551234" maxlength="15"></label>
  </div>
  <div class="sm" id="nbPrev" style="margin:-4px 0 14px"></div>
  <div class="inline" style="justify-content:space-between">
    <label class="inline" style="margin:0;text-transform:none;letter-spacing:0;font-size:13px"><input type="checkbox" id="nbPush" checked> Avisar clientes por notificação</label>
    <button class="btn" id="nbSave" type="button">Salvar número</button>
  </div>`;
pane.prepend(card);

const sel = $('#nbC');
const fillSel = q => {
  const t = (q || '').toLowerCase().replace('+', '');
  const keep = sel.value;
  const list = C.filter(c => !t || c[1].toLowerCase().includes(t) || String(c[2]).startsWith(t) || c[0].toLowerCase() === t);
  sel.innerHTML = list.map(c => `<option value="${c[0]}">${c[0]} · ${esc(c[1])} (+${c[2]})</option>`).join('');
  if (list.some(c => c[0] === keep)) sel.value = keep;
  prev();
};
const cur = () => C.find(c => c[0] === sel.value);
const digits = () => $('#nbN').value.replace(/\D/g, '');
function prev() {
  const c = cur(), n = digits();
  $('#nbPrev').innerHTML = c && n ? 'Vai aparecer assim: ' + flagImg(c[0]) + esc(fmt(c[2], n)) : (c ? 'País: ' + flagImg(c[0]) + esc(c[1]) : '');
}
$('#nbQ').oninput = e => fillSel(e.target.value);
sel.onchange = prev;
$('#nbN').oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); prev(); };
fillSel('');

const toast = (t, bad) => { const m = $('#toast'); m.textContent = t; m.className = (bad ? 'err ' : '') + 'show'; setTimeout(() => m.classList.remove('show'), 4500); };

$('#nbSave').onclick = async () => {
  const c = cur(), n = digits();
  if (!c) return toast('Escolha o país.', true);
  if (n.length < 7 || n.length > 13) return toast('Confira o número: use só DDD e número.', true);
  const display = fmt(c[2], n), push = $('#nbPush').checked;
  if (!confirm(`Trocar o número do bot para ${display}?` + (push ? '\nOs clientes serão avisados.' : ''))) return;
  const b = $('#nbSave'); b.disabled = true;
  try {
    await setDoc(doc(db, 'config', 'botNumber'), {
      iso: c[0], country: c[1], flag: flag(c[0]), ddi: c[2], national: n,
      full: String(c[2]) + n, display, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.uid || ''
    });
    $('#nbN').value = ''; prev();
    if (!push) { toast('Número salvo.'); }
    else {
      toast('Número salvo. Enviando avisos…');
      const t = await auth.currentUser.getIdToken();
      const r = await fetch('/api/avisar-numero', { method: 'POST', headers: { Authorization: 'Bearer ' + t } });
      const d = await r.json().catch(() => ({}));
      r.ok ? toast('Número salvo e avisado para ' + (d.enviados || 0) + (d.enviados === 1 ? ' aparelho.' : ' aparelhos.'))
           : toast('Número salvo, mas o aviso falhou: ' + (d.error || r.status), true);
    }
  } catch (e) { console.error(e); toast('Erro: ' + (e.message || e), true); }
  b.disabled = false;
};

let unsub = null;
onAuthStateChanged(auth, u => {
  unsub && unsub(); unsub = null;
  if (!u) return;
  unsub = onSnapshot(doc(db, 'config', 'botNumber'), s => {
    const d = s.data();
    $('#nbNow').innerHTML = d ? (/^[A-Za-z]{2}$/.test(d.iso || '') ? flagImg(d.iso) : '') + esc(d.display || '+' + d.full) : 'Nenhum cadastrado';
    $('#nbWhen').textContent = d?.updatedAt?.toMillis ? 'Atualizado em ' + new Date(d.updatedAt.toMillis()).toLocaleString('pt-BR') : '';
  }, () => {});
});
