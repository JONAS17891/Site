const { getAdmin } = require('../../lib/firebase');

function planoAtivo(u) {
  return !!u.plan && (u.planPermanent === true || Number(u.planExpiresAt) > Date.now());
}

// action "set":     muda uma função do grupo (valida contra o catálogo config/botFeatures)
// action "refresh": pede ao bot para atualizar nome, membros e foto
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  let admin, db;
  try { admin = getAdmin(); db = admin.firestore(); }
  catch (e) { console.error(e); return res.status(500).json({ error: 'Servidor mal configurado' }); }

  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return res.status(401).json({ error: 'Faça login para continuar' });
  let user;
  try { user = await admin.auth().verifyIdToken(m[1]); }
  catch (e) { return res.status(401).json({ error: 'Sessão inválida. Entre de novo.' }); }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const FV = admin.firestore.FieldValue;

  try {
    const ref = db.collection('groups').doc(String(body.id || ''));
    const gs = await ref.get();
    if (!gs.exists || gs.data().uid !== user.uid) return res.status(404).json({ error: 'Grupo não encontrado' });
    const g = gs.data();
    if (g.status !== 'active') return res.status(409).json({ error: 'O bot ainda não está nesse grupo.' });

    const us = await db.collection('users').doc(user.uid).get();
    const u = us.exists ? us.data() : {};
    if (!planoAtivo(u)) return res.status(403).json({ error: 'Seu plano não está ativo.' });

    if (body.action === 'refresh') {
      const last = g.refreshRequestedAt?.toMillis?.() || 0;
      if (Date.now() - last < 30000) return res.status(429).json({ error: 'Aguarde alguns segundos para atualizar de novo.' });
      await ref.update({ refreshRequestedAt: FV.serverTimestamp() });
      return res.status(200).json({ ok: true });
    }

    if (body.action === 'set') {
      const key = String(body.key || '');
      if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) return res.status(400).json({ error: 'Função inválida' });

      const cat = await db.collection('config').doc('botFeatures').get();
      const list = cat.exists && Array.isArray(cat.data().list) ? cat.data().list : [];
      const f = list.find(x => x && x.id === key);
      if (!f) return res.status(400).json({ error: 'Essa função não existe.' });
      if (f.vipOnly === true && u.vip !== true) return res.status(403).json({ error: 'Essa função é exclusiva do plano VIP.' });

      let val;
      if (f.type === 'select') {
        const op = (f.options || []).find(o => String(o.value) === String(body.value));
        if (!op) return res.status(400).json({ error: 'Opção inválida' });
        val = op.value;
      } else {
        if (typeof body.value !== 'boolean') return res.status(400).json({ error: 'Valor inválido' });
        val = body.value;
      }

      await ref.update({
        ['settings.' + key]: val,
        settingsUpdatedAt: FV.serverTimestamp(),
        settingsError: FV.delete()
      });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ação inválida' });
  } catch (e) {
    console.error('grupo-config', e);
    return res.status(500).json({ error: 'Erro interno' });
  }
};
