const { fb, ms, agora, mover, kdefy, normalizar, sincronizar, ehKdefy } = require('../sms');

// Roda sozinho (vercel.json -> crons). Devolve o saldo de quem comprou e sumiu da tela.
module.exports = async (req, res) => {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.authorization !== 'Bearer ' + segredo) return res.status(401).send('não autorizado');
  const { db } = fb();
  let acertadas = 0;

  const esperando = await db.collection('sms_activations').where('status', '==', 'waiting').limit(100).get();
  for (const doc of esperando.docs) {
    const d = doc.data();
    if (!d.mushId) continue;
    const exp = ms(d.expiresAt) || 0;

    // Compra feita ainda na MushSMS (antes da migração): a MushSMS já expirou e devolveu o valor dela.
    // Passou do prazo + 5 min sem código -> devolve o saldo do cliente.
    if (!ehKdefy(d)) {
      if (exp + 300000 > Date.now()) continue;
      try { await sincronizar(doc.ref, d, { status: 'expired' }); acertadas++; }
      catch (e) { console.error('limpar: falha (antiga)', doc.id, e.code || e.message); }
      continue;
    }

    if (exp > Date.now()) continue;
    try {
      const k = await kdefy('/number/status', { id: d.mushId });
      await sincronizar(doc.ref, d, normalizar(k));
      acertadas++;
    } catch (e) {
      console.error('limpar: falha', doc.id, e.code || e.message);
      if (e.code === 'limite_de_requisicoes') break; // passou de 120/min: o próximo cron continua
    }
  }

  // compras que travaram antes de chegar na Kdefy (mais de 10 min em "buying"): devolve o saldo
  const travadas = await db.collection('sms_activations').where('status', '==', 'buying').limit(50).get();
  for (const doc of travadas.docs) {
    const d = doc.data();
    if (Date.now() - (ms(d.createdAt) || 0) < 600000) continue;
    try {
      await mover({ uid: d.uid, delta: d.priceCents, txId: 'estorno_' + doc.id, tipo: 'estorno', ref: doc.id });
      await doc.ref.update({ status: 'failed', failReason: 'travada', checkedAt: agora() });
      acertadas++;
    } catch (e) { console.error('limpar: falha', doc.id, e.message); }
  }
  return res.status(200).json({ acertadas });
};
