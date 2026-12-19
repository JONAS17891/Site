import { getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const app = getApp(), auth = getAuth(app), db = getFirestore(app);
const host = document.querySelector('#pl-plano');
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

if (host) {
  const st = document.createElement('style');
  st.textContent = `
  #botNum{margin-top:14px}
  #botNum .bn-row{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:12px}
  #botNum .bn-flag{font-size:34px;line-height:1}
  #botNum .bn-tel{font:500 clamp(22px,4vw,32px) 'JetBrains Mono',monospace;color:var(--ok);word-break:break-all}
  #botNum .bn-sub{color:var(--faint);font-size:12.5px}
  #botNum .bn-lock{display:flex;align-items:center;gap:12px;color:var(--dim);margin-top:10px}
  #botNum .bn-act{display:flex;gap:10px;flex-wrap:wrap;margin-left:auto}`;
  document.head.appendChild(st);

  const card = document.createElement('div');
  card.className = 'card top-a'; card.id = 'botNum'; card.hidden = true;
  host.appendChild(card);

  let unsubUser = null, unsubNum = null, ud = {};
  const stop = () => { unsubUser && unsubUser(); unsubNum && unsubNum(); unsubUser = unsubNum = null; };
  const ativo = () => {
    const perm = ud.planPermanent === true, exp = Number(ud.planExpiresAt) || 0;
    return !!ud.plan && (perm || exp > Date.now());
  };
  const locked = msg => {
    card.innerHTML = `<span class="lbl" style="color:var(--pri2)">Número do bot</span>
      <div class="bn-lock"><svg class="ic"><use href="#i-lock"/></svg><span>${esc(msg)}</span></div>`;
  };
  const show = d => {
    const full = String(d.full || '').replace(/\D/g, '');
    const quando = d.updatedAt?.toMillis ? new Date(d.updatedAt.toMillis()).toLocaleString('pt-BR') : '';
    card.innerHTML = `<span class="lbl" style="color:var(--pri2)">Número do bot · ativo agora</span>
      <div class="bn-row">
        <span class="bn-flag">${/^[A-Za-z]{2}$/.test(d.iso || '') ? `<img alt="${esc(d.iso)}" src="https://flagcdn.com/w80/${d.iso.toLowerCase()}.png" width="48" height="34" style="border-radius:5px;object-fit:cover;display:block;box-shadow:0 0 0 1px rgba(255,255,255,.15)">` : '📱'}</span>
        <div><div class="bn-tel">${esc(d.display || '+' + full)}</div>
        <div class="bn-sub">${esc(d.country || '')}${quando ? ' · atualizado em ' + esc(quando) : ''}</div></div>
        <div class="bn-act">
          <button class="btn ghost" id="bnCopy" type="button">Copiar número</button>
          <a class="btn" target="_blank" rel="noopener" href="https://wa.me/${full}">Abrir no WhatsApp</a>
        </div>
      </div>
      <div class="bn-sub" style="margin-top:12px">Se o bot não responder, confira se está usando este número. Ele pode mudar.</div>`;
    card.querySelector('#bnCopy').onclick = async e => {
      try { await navigator.clipboard.writeText('+' + full); e.target.textContent = 'Copiado!'; setTimeout(() => e.target.textContent = 'Copiar número', 1500); } catch (x) {}
    };
  };
  const listenNum = () => {
    if (unsubNum) return;
    unsubNum = onSnapshot(doc(db, 'config', 'botNumber'),
      s => s.exists() ? show(s.data()) : locked('O número do bot ainda não foi cadastrado.'),
      () => { unsubNum = null; locked('Disponível só para quem tem plano ativo.'); });
  };

  onAuthStateChanged(auth, u => {
    stop(); ud = {};
    card.hidden = !u;
    if (!u) return;
    locked('Carregando…');
    unsubUser = onSnapshot(doc(db, 'users', u.uid), s => {
      ud = s.exists() ? s.data() : {};
      if (ativo()) listenNum();
      else { unsubNum && unsubNum(); unsubNum = null; locked('O número do bot aparece aqui para quem tem plano ativo.'); }
    }, () => locked('Não consegui carregar agora.'));
  });
}
