const { fb, ms, brl, rota, uidDoLogin, publico } = require('../sms');

// GET /api/sms/minhas -> saldo do cliente + as últimas compras
module.exports = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  const { db } = fb();
  const w = await db.collection('wallets').doc(uid).get();
  const q = await db.collection('sms_activations').where('uid', '==', uid).limit(100).get();
  const itens = q.docs.map(x => publico(x.id, x.data()))
    .filter(x => x.status !== 'buying')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 30);
  return res.json({ data: { saldo: brl(w.exists ? w.data().balanceCents : 0), itens } });
});
