const { erro, fb, rota, uidDoLogin, consultar, normalizar, sincronizar, publico, ehKdefy } = require('../sms');

// GET /api/sms/status?id=...  -> o site chama a cada ~5s enquanto espera o código
// A Kdefy não avisa por webhook, então é aqui que o código é buscado. Não adianta consultar mais rápido que 5s.
module.exports = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  const id = String(req.query.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw erro(400, 'DADOS_INVALIDOS', 'Ativação inválida.');
  const { db } = fb();
  const ref = db.collection('sms_activations').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().uid !== uid) throw erro(404, 'NAO_ENCONTRADO', 'Ativação não encontrada.');
  let d = snap.data();

  if (d.status === 'waiting' && d.mushId && ehKdefy(d)) {
    try {
      const k = await consultar(d.mushId); // usa a lista de ativas (1 chamada serve todos os clientes)
      await sincronizar(ref, d, normalizar(k));
      d = (await ref.get()).data();
    } catch (e) { console.error('status: falha ao conferir na Kdefy', e.code || e.message); }
  }
  return res.json({ data: publico(id, d) });
});
