// site-extras.js — Seção de Atualizações + toast + planos dinâmicos + registro de contas (Firebase)
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, onSnapshot, query, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDMLR2LZVvCTKfuyFUnjqo6fWaZxiO1NFA",
  authDomain: "sashiro-bot.firebaseapp.com",
  projectId: "sashiro-bot",
  storageBucket: "sashiro-bot.firebasestorage.app",
  messagingSenderId: "38179618790",
  appId: "1:38179618790:web:c9f40daa3f6a198468a027"
};
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const TYPES = { novidade:'Novidade', aviso:'Aviso', manutencao:'Manutenção', promocao:'Promoção' };
const SEEN_KEY = 'sashiro-upd-seen';

/* ---------- CSS ---------- */
const st = document.createElement('style');
st.textContent = `
#updates .upd-list{display:flex;flex-direction:column;gap:14px;max-width:820px;max-height:560px;overflow-y:auto;padding-right:4px}
.upd-item{padding:20px 22px}
.upd-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;position:relative;z-index:2}
.upd-head h3{font-size:16.5px;font-weight:700;flex:1;min-width:140px}
.upd-date{font-size:11.5px;color:var(--text-faint);white-space:nowrap}
.upd-tag{font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:700;letter-spacing:.05em;padding:4px 10px;border-radius:100px;background:var(--surface-strong);border:1px solid var(--border);color:var(--blue-300);text-transform:uppercase}
.upd-tag.novidade{background:linear-gradient(135deg,var(--cyan),var(--blue-600));color:#08101f;border-color:transparent}
.upd-tag.aviso{background:var(--warn);color:#2a1d00;border-color:transparent}
.upd-tag.manutencao{background:#ef4444;color:#fff;border-color:transparent}
.upd-tag.promocao{background:var(--success);color:#04261a;border-color:transparent}
.upd-item p{font-size:14px;color:var(--text-dim);line-height:1.65;white-space:pre-line;position:relative;z-index:2;word-break:break-word}
.upd-pin{font-size:11px;color:var(--text-faint)}
.upd-toast{position:fixed;top:86px;right:18px;z-index:1100;width:min(340px,calc(100vw - 28px));padding:16px 18px;transform:translateX(120%);opacity:0;transition:transform .6s var(--spring),opacity .4s var(--liquid)}
.upd-toast.show{transform:none;opacity:1}
.upd-toast .ut-top{display:flex;align-items:center;gap:8px;margin-bottom:6px;position:relative;z-index:2}
.upd-toast .ut-title{font-weight:800;font-size:14px;position:relative;z-index:2}
.upd-toast .ut-text{font-size:12.8px;color:var(--text-dim);line-height:1.55;margin:4px 0 12px;position:relative;z-index:2;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.upd-toast .ut-x{margin-left:auto;font-size:18px;line-height:1;color:var(--text-faint)}
.upd-toast .ut-acts{display:flex;gap:8px;position:relative;z-index:2}
#updBell{position:relative}
#updBell .dot{position:absolute;top:5px;right:5px;width:9px;height:9px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px var(--bg);display:none}
#updBell.has-new .dot{display:block}
@media(max-width:640px){.upd-toast{top:74px;right:14px}}
`;
document.head.appendChild(st);

/* ---------- Seção Atualizações ---------- */
const sec = document.createElement('section');
sec.id = 'updates';
sec.innerHTML = `<div class="wrap">
  <div class="section-head reveal in">
    <div><div class="eyebrow">// Atualizações</div><h2 class="section-title">Novidades e avisos.</h2></div>
    <p class="section-sub">Tudo o que mudou no Sashiro: comandos novos, avisos de manutenção e promoções.</p>
  </div>
  <div class="upd-list" id="updList"><div class="reviews-empty glass">Carregando…</div></div>
</div>`;
const anchor = document.getElementById('avaliacoes');
anchor ? anchor.before(sec) : document.body.appendChild(sec);

/* ---------- Sininho no header ---------- */
const bell = document.createElement('a');
bell.href = '#updates';
bell.id = 'updBell';
bell.className = 'theme-btn';
bell.setAttribute('aria-label', 'Atualizações');
bell.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg><span class="dot"></span>`;
const themeBtn = document.getElementById('themeBtn');
themeBtn && themeBtn.before(bell);

/* ---------- Toast ---------- */
const toast = document.createElement('div');
toast.className = 'upd-toast glass';
document.body.appendChild(toast);

let newestMs = 0;
const getSeen = () => Number(localStorage.getItem(SEEN_KEY) || 0);
const markSeen = () => {
  try { localStorage.setItem(SEEN_KEY, String(newestMs)); } catch (e) {}
  bell.classList.remove('has-new');
  toast.classList.remove('show');
};

function showToast(u) {
  toast.innerHTML = `
    <div class="ut-top"><span class="upd-tag ${esc(u.type)}">${esc(TYPES[u.type] || 'Aviso')}</span><button class="ut-x" aria-label="Fechar">×</button></div>
    <div class="ut-title">${esc(u.title)}</div>
    <div class="ut-text">${esc(u.text)}</div>
    <div class="ut-acts"><a href="#updates" class="btn btn-primary btn-sm ut-see"><span>Ver updates</span></a></div>`;
  toast.querySelector('.ut-x').onclick = markSeen;
  toast.querySelector('.ut-see').onclick = markSeen;
  setTimeout(() => toast.classList.add('show'), 600);
  setTimeout(() => toast.classList.remove('show'), 14000);
}

/* ---------- Lista em tempo real ---------- */
const listEl = document.getElementById('updList');
onSnapshot(query(collection(db, 'updates'), orderBy('createdAt', 'desc'), limit(40)), snap => {
  const items = snap.docs.map(d => {
    const x = d.data();
    return { ...x, ms: x.createdAt?.toMillis?.() || 0 };
  }).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.ms - a.ms);

  if (!items.length) {
    listEl.innerHTML = '<div class="reviews-empty glass">Nenhuma atualização por enquanto.</div>';
    return;
  }
  listEl.innerHTML = items.map(u => `
    <div class="upd-item glass in">
      <div class="upd-head">
        <span class="upd-tag ${esc(u.type)}">${esc(TYPES[u.type] || 'Aviso')}</span>
        <h3>${esc(u.title)}</h3>
        ${u.pinned ? '<span class="upd-pin">📌 fixado</span>' : ''}
        <span class="upd-date">${u.ms ? new Date(u.ms).toLocaleDateString('pt-BR') : ''}</span>
      </div>
      <p>${esc(u.text)}</p>
    </div>`).join('');

  newestMs = Math.max(...items.map(i => i.ms));
  const seen = getSeen();
  const newest = items.slice().sort((a, b) => b.ms - a.ms)[0];
  const recent = Date.now() - newest.ms < 14 * 864e5;
  if (newest.ms > seen && recent) {
    bell.classList.add('has-new');
    showToast(newest);
  }
});

new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && newestMs) markSeen(); }, { threshold: .3 }).observe(sec);

/* ---------- Planos vindos do Firestore (config/plans) ---------- */
getDoc(doc(db, 'config', 'plans')).then(s => {
  if (s.exists() && Array.isArray(s.data().list) && s.data().list.length && window.renderPlans) {
    window.renderPlans(s.data().list);
  }
}).catch(e => console.warn('Planos do Firestore indisponíveis, usando os padrões.', e));

/* ---------- Registro de contas (coleção users) ---------- */
onAuthStateChanged(auth, user => {
  if (!user) return;
  setDoc(doc(db, 'users', user.uid), {
    name: user.displayName || '',
    email: user.email || '',
    photo: user.photoURL || '',
    createdAt: user.metadata?.creationTime || '',
    lastLogin: serverTimestamp()
  }, { merge: true }).catch(e => console.warn('Não foi possível registrar a conta:', e));
});
