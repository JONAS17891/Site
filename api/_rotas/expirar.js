const { getAdmin } = require('../../lib/firebase');
const { enviarPush, enviarParaTodos } = require('../../lib/push');

// Rodado todo dia pelo cron da Vercel (vercel.json).
//  1) tira plano/VIP de quem venceu (como antes) e avisa;
//  2) avisa quem vence em 1 e em 3 dias;
//  3) manda push dos avisos (Atualizações) publicados nas últimas 26 horas.
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).send('não autorizado');
  try {
    const admin = getAdmin(), db = admin.firestore(), DIA = 864e5, agora = Date.now();
    const out = { expirados: 0, avisos1d: 0, avisos3d: 0, novidades: 0 };

    // 1) vencidos
    const snap = await db.collection('users').where('planExpiresAt', '<=', agora).get();
    for (const d of snap.docs) {
      const u = d.data();
      if (u.planPermanent === true || typeof u.planExpiresAt !== 'number') continue;
      await d.ref.update({
        plan: '', vip: false, planPermanent: false,
        planExpiresAt: admin.firestore.FieldValue.delete(),
        planExpiredAt: admin.firestore.FieldValue.serverTimestamp()
      });
      out.expirados++;
      if (u.plan && u.planExpiresAt > 0) { // só avisa quem realmente tinha plano (e não já estava sem)
        await enviarPush(d.id, 'vencimento', { title: 'Seu plano venceu', body: `O plano ${u.plan} acabou. Renove para continuar usando o Sashiro.`, url: '/#planos', tag: 'venceu' });
      }
    }

    // 2) vencendo em 1 e em 3 dias (cada pessoa cai uma única vez em cada janela)
    for (const [de, ate, dias] of [[agora, agora + DIA, 1], [agora + 2 * DIA, agora + 3 * DIA, 3]]) {
      const s = await db.collection('users').where('planExpiresAt', '>', de).where('planExpiresAt', '<=', ate).get();
      for (const d of s.docs) {
        const u = d.data();
        if (!u.plan || u.planPermanent === true) continue;
        await enviarPush(d.id, 'vencimento', {
          title: dias === 1 ? 'Seu plano vence amanhã' : 'Seu plano vence em 3 dias',
          body: `O plano ${u.plan} termina em ${new Date(u.planExpiresAt).toLocaleDateString('pt-BR')}. Renove para não ficar sem o bot.`,
          url: '/#planos', tag: 'vence-' + dias
        });
        out['avisos' + dias + 'd']++;
      }
    }

    // 3) novidades (os avisos são publicados pelo painel admin direto no Firestore; aqui eles viram push uma vez)
    const desde = admin.firestore.Timestamp.fromMillis(agora - 26 * 36e5);
    const ups = await db.collection('updates').where('createdAt', '>=', desde).get();
    for (const d of ups.docs) {
      const u = d.data();
      if (u.pushedAt) continue;
      await enviarParaTodos('novidades', { title: u.title || 'Novidade no Sashiro', body: String(u.text || '').slice(0, 120), url: '/#updates', tag: 'upd-' + d.id });
      await d.ref.update({ pushedAt: admin.firestore.FieldValue.serverTimestamp() });
      out.novidades++;
    }

    return res.status(200).json(out);
  } catch (e) {
    console.error(e);
    return res.status(500).send('erro');
  }
};
