const { erro, fb, ms, rota, uidDoLogin, mush, sincronizar, publico } = require('../sms');

// GET /api/sms/status?id=...  -> o site chama a cada ~5s enquanto espera o código
module.exports = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  const id = String(req.query.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw erro(400, 'DADOS_INVALIDOS', 'Ativação inválida.');
  const { db } = fb();
  const ref = db.collection('sms_activations').doc(id);
  let snap = await ref.get();
  if (!snap.exists || snap.data().uid !== uid) throw erro(404, 'NAO_ENCONTRADO', 'Ativação não encontrada.');
  let d = snap.data();

  // Rede de segurança: se o aviso (webhook) não chegou, confere direto na MushSMS a cada 30s.
  if (d.status === 'waiting' && d.mushId) {
    const ultima = ms(d.checkedAt) || ms(d.createdAt) || 0;
    if (Date.now() - ultima > 30000) {
      try {
        const m = (await mush('GET', '/activations/' + encodeURIComponent(d.mushId))).data;
        await sincronizar(ref, d, m);
        d = (await ref.get()).data();
      } catch (e) { console.error('status: falha ao conferir na MushSMS', e.code || e.message); }
    }
  }
  return res.json({ data: publico(id, d) });
});
