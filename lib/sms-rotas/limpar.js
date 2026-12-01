const { fb, ms, agora, mover, mush, sincronizar } = require('../sms');

// Roda sozinho (vercel.json -> crons). Devolve o saldo de quem comprou e sumiu da tela.
module.exports = async (req, res) => {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.authorization !== 'Bearer ' + segredo) return res.status(401).send('não autorizado');
  const { db } = fb();
  let acertadas = 0;

  const esperando = await db.collection('sms_activations').where('status', '==', 'waiting').limit(100).get();
  for (const doc of esperando.docs) {
    const d = doc.data();
    if (!d.mushId || (ms(d.expiresAt) || 0) > Date.now()) continue;
    try { const m = (await mush('GET', '/activations/' + encodeURIComponent(d.mushId))).data; await sincronizar(doc.ref, d, m); acertadas++; }
    catch (e) { console.error('limpar: falha', doc.id, e.code || e.message); }
  }

  // compras que travaram antes de chegar na MushSMS (mais de 10 min em "buying"): devolve o saldo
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
