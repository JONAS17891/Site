const { fb, brl, rota, uidDoLogin, publico, estadoFidelidade } = require('../sms');

const cache = new Map();
const TTL = 8000;

// GET /api/sms/minhas            -> usa cache de 8s
// GET /api/sms/minhas?fresh=1    -> ignora o cache (usado depois de comprar, cancelar ou pagar)
// Devolve saldo, os números e a fidelidade (nível, desconto, totais, metas e próximo reinício).
module.exports = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  const fresh = req.query.fresh === '1';

  const hit = cache.get(uid);
  if (!fresh && hit && Date.now() - hit.em < TTL) return res.json({ data: hit.data });

  const { db } = fb();
  const w = await db.collection('wallets').doc(uid).get();
  const wd = w.exists ? w.data() : {};
  const q = await db.collection('sms_activations')
    .where('uid', '==', uid).orderBy('createdAt', 'desc').limit(30).get();
  const itens = q.docs.map(x => publico(x.id, x.data())).filter(x => x.status !== 'buying');
  const data = { saldo: brl(wd.balanceCents), itens, fidelidade: estadoFidelidade(wd) };

  if (cache.size > 500) cache.clear();
  cache.set(uid, { em: Date.now(), data });
  return res.json({ data });
});
