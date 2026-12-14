// Regras dos "slots" de plano. Cada fatura de plano paga vira 1 slot = 1 grupo,
// com vencimento próprio. O VIP do bot (botVip) vale por slot e é independente
// do VIP de perfil (campo `vip` do usuário, que é só personalização).

const EM_USO = ['pending', 'joining', 'active', 'removing'];

function slotValido(s, agora) {
  return !!s && (s.perm === true || Number(s.expiresAt) > agora);
}

// Todos os slots do usuário. Contas antigas (sem `slots`) viram 1 slot "legado"
// a partir dos campos antigos plan / planExpiresAt / planPermanent.
function todosOsSlots(u, agora) {
  u = u || {};
  if (Array.isArray(u.slots)) return u.slots;
  const lista = [];
  const perm = u.planPermanent === true;
  if (u.plan && (perm || Number(u.planExpiresAt) > agora)) {
    lista.push({
      id: 'legado',
      label: String(u.plan),
      botVip: /vip/i.test(String(u.plan)),
      perm,
      expiresAt: perm ? null : Number(u.planExpiresAt),
    });
  }
  return lista;
}

function slotsValidos(u, agora = Date.now()) {
  return todosOsSlots(u, agora).filter((s) => slotValido(s, agora));
}

// Escolhe um slot válido que ainda não está ocupado por um grupo.
// Usa primeiro o que vence antes (permanente fica por último).
function escolherSlotLivre(validos, emUso) {
  const usados = new Set(emUso.map((g) => g.slotId || 'legado'));
  const livres = validos.filter((s) => !usados.has(s.id));
  const chave = (s) => (s.perm === true ? Number.MAX_SAFE_INTEGER : Number(s.expiresAt));
  livres.sort((a, b) => chave(a) - chave(b));
  return livres[0] || null;
}

// O plano de um grupo é o do slot em que ele foi colocado.
// Grupo antigo (sem slotId) usa os slots válidos do usuário.
function planoDoGrupo(g, u, agora = Date.now()) {
  if (g && g.slotId) {
    return {
      valido: g.planPermanent === true || Number(g.planExpiresAt) > agora,
      botVip: g.botVip === true,
    };
  }
  const validos = slotsValidos(u, agora);
  return { valido: validos.length > 0, botVip: validos.some((s) => s.botVip === true) };
}

// Tabela de preços do SERVIDOR. O valor cobrado nunca vem do navegador.
// Se existir config/plans no Firestore (a mesma que o painel lê), ela tem prioridade,
// assim painel e cobrança sempre mostram o mesmo preço.
const P = (label, days, p99, p100) => ({ label, days, p99, p100 });

const DEFAULT_PLANS = [
  { id: 'base', vip: false, badge: 'Base', title: 'Sashiro Base',
    periods: [P('1 dia', 1, 1, 1.5), P('7 dias', 7, 5, 7), P('15 dias', 15, 10, 14), P('30 dias', 30, 18, 25), P('Permanente', 'perm', 90, 130)] },
  { id: 'vip', vip: true, badge: 'VIP', title: 'Sashiro VIP',
    periods: [P('1 dia', 1, 2, 3), P('7 dias', 7, 9, 13), P('15 dias', 15, 18, 25), P('30 dias', 30, 32, 45), P('Permanente', 'perm', 160, 220)] }
];

function valid(list) {
  return Array.isArray(list) && list.length > 0 && list.every(p =>
    p && typeof p.title === 'string' && Array.isArray(p.periods) && p.periods.length &&
    p.periods.every(x => x && (x.days === 'perm' || Number(x.days) > 0) && Number(x.p99) > 0 && Number(x.p100) > 0));
}

// Cache em memória: guarda os preços por 10 minutos.
let cache = null;
let cacheEm = 0;
const TTL = 10 * 60 * 1000;

async function getPlans(db) {
  const agora = Date.now();
  if (cache && agora - cacheEm < TTL) return cache;
  try {
    const s = await db.collection('config').doc('plans').get();
    cache = (s.exists && valid(s.data().list)) ? s.data().list : DEFAULT_PLANS;
    cacheEm = agora;
    return cache;
  } catch (e) {
    console.warn('config/plans ilegível', e.message);
    return cache || DEFAULT_PLANS; // mantém o último preço bom
  }
}

module.exports = {
  getPlans, DEFAULT_PLANS,
  EM_USO, slotValido, slotsValidos, escolherSlotLivre, planoDoGrupo,
};
