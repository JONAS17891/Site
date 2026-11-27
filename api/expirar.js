const { getAdmin } = require('../lib/firebase');

// Rodado todo dia pelo cron da Vercel (vercel.json). Tira plano/VIP de quem venceu.
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('não autorizado');
  try {
    const admin = getAdmin(), db = admin.firestore();
    const snap = await db.collection('users').where('planExpiresAt', '<=', Date.now()).get();
    let n = 0;
    for (const d of snap.docs) {
      const u = d.data();
      if (u.planPermanent === true || typeof u.planExpiresAt !== 'number') continue;
      await d.ref.update({
        plan: '', vip: false, planPermanent: false,
        planExpiresAt: admin.firestore.FieldValue.delete(),
        planExpiredAt: admin.firestore.FieldValue.serverTimestamp()
      });
      n++;
    }
    return res.status(200).json({ expirados: n });
  } catch (e) {
    console.error(e);
    return res.status(500).send('erro');
  }
};
