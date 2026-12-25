const { getAdmin } = require('../../lib/firebase');
const { enviarParaTodos } = require('../../lib/push');

// O painel admin chama esta rota logo depois de publicar uma Atualização, para mandar o push na hora.
// Só o dono (mesmo UID das regras do Firestore) pode usar.
//   POST /api/avisar   Authorization: Bearer <token do login>   corpo: { "id": "<id do documento em updates>" }
const ADMIN_UID = 'hkwwCZqku0co3L3zs0yLenKOaSf2';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  try {
    const admin = getAdmin(), db = admin.firestore();
    const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
    if (!m) return res.status(401).json({ error: 'Faça login' });
    let user;
    try { user = await admin.auth().verifyIdToken(m[1]); } catch (e) { return res.status(401).json({ error: 'Sessão inválida' }); }
    if (user.uid !== ADMIN_UID) return res.status(403).json({ error: 'Sem permissão' });

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    const id = String(body?.id || '');
    if (!id) return res.status(400).json({ error: 'Aviso não informado' });

    const ref = db.collection('updates').doc(id), snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Aviso não encontrado' });
    const u = snap.data();
    if (u.pushedAt) return res.status(200).json({ enviados: 0, aviso: 'ja-enviado' });

    // marca antes de enviar, para um clique duplo não mandar duas vezes
    await ref.update({ pushedAt: admin.firestore.FieldValue.serverTimestamp() });
    const enviados = await enviarParaTodos('novidades', {
      title: u.title || 'Novidade no Sashiro',
      body: String(u.text || '').slice(0, 120),
      url: '/#updates',
      tag: 'upd-' + id
    });
    return res.status(200).json({ enviados });
  } catch (e) {
    console.error('avisar', e && e.code, e && e.message);
    const motivo = (e && (e.code || e.message)) ? String(e.code || e.message).slice(0, 120) : 'desconhecido';
    return res.status(500).json({ error: 'Não consegui enviar agora (' + motivo + ')' });
  }
};
