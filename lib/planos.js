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

module.exports = { getPlans, DEFAULT_PLANS };
