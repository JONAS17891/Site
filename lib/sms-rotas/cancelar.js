const { erro, fb, ms, corpo, rota, uidDoLogin, kdefy, traduzir, normalizar, sincronizar, publico, ehKdefy } = require('../sms');

// POST /api/sms/cancelar  { id }  -> cancela e devolve o saldo (só depois de ~2 min da compra)
module.exports = rota('POST', async (req, res) => {
  const uid = await uidDoLogin(req);
  const id = String(corpo(req).id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw erro(400, 'DADOS_INVALIDOS', 'Ativação inválida.');
  const { db } = fb();
  const ref = db.collection('sms_activations').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().uid !== uid) throw erro(404, 'NAO_ENCONTRADO', 'Ativação não encontrada.');
  const d = snap.data();
  if (d.status !== 'waiting' || !d.mushId || !ehKdefy(d)) throw erro(409, 'NAO_CANCELAVEL', 'Este número não pode mais ser cancelado.');

  const falta = Math.ceil(((ms(d.cancelableAt) || 0) - Date.now()) / 1000);
  if (falta > 0) throw erro(422, 'AGUARDE', 'Você poderá cancelar em ' + falta + ' segundos.', { segundos: falta });

  try { await kdefy('/number/cancel', { id: d.mushId }); }
  catch (e) {
    if (e.code === 'ativacao_nao_cancelavel') { // provavelmente o SMS acabou de chegar
      const k = await kdefy('/number/status', { id: d.mushId });
      await sincronizar(ref, d, normalizar(k));
      return res.json({ data: publico(id, (await ref.get()).data()) });
    }
    if (e.code === 'cancelamento_muito_cedo')
      throw erro(422, 'AGUARDE', 'Ainda não dá para cancelar. Tente em instantes.', e.retryIn ? { segundos: Number(e.retryIn) } : {});
    throw traduzir(e);
  }
  await sincronizar(ref, d, { status: 'canceled' });
  return res.json({ data: publico(id, (await ref.get()).data()) });
});
