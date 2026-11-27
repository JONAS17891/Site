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

async function getPlans(db) {
  try {
    const s = await db.collection('config').doc('plans').get();
    if (s.exists && valid(s.data().list)) return s.data().list;
  } catch (e) { console.warn('config/plans ilegível, usando tabela padrão', e.message); }
  return DEFAULT_PLANS;
}

module.exports = { getPlans, DEFAULT_PLANS };
// pi
