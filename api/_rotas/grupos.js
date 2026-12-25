const { getAdmin } = require('../../lib/firebase');
const { EM_USO, slotsValidos, escolherSlotLivre } = require('../../lib/planos');

function codigoConvite(link) {
  const m = String(link || '').trim().match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{16,32})(?:[/?#].*)?$/i);
  return m ? m[1] : null;
}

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
    /* ---------- adicionar grupo ---------- */
    if (body.action === 'add') {
      const code = codigoConvite(body.link);
      if (!code) return res.status(400).json({ error: 'Link inválido. Use o link de convite do grupo (chat.whatsapp.com/...).' });

      const us = await db.collection('users').doc(user.uid).get();
      const u = us.exists ? us.data() : {};

      // Cada plano pago (slot válido) permite 1 grupo, com vencimento próprio.
      const validos = slotsValidos(u, Date.now());
      if (!validos.length) return res.status(403).json({ error: 'Você precisa de um plano ativo para adicionar grupos.' });

      const meus = (await db.collection('groups').where('uid', '==', user.uid).get()).docs.map(d => d.data());
      const emUso = meus.filter(g => EM_USO.includes(g.status));
      const slot = escolherSlotLivre(validos, emUso);
      if (!slot)
        return res.status(409).json({ error: `Seus planos permitem ${validos.length} grupo${validos.length > 1 ? 's' : ''} por vez. Remova um grupo ou contrate outro plano para adicionar mais.` });

      const iguais = (await db.collection('groups').where('inviteCode', '==', code).get()).docs.map(d => d.data());
      if (iguais.some(g => EM_USO.includes(g.status)))
        return res.status(409).json({ error: 'Esse grupo já está cadastrado.' });

      const ref = db.collection('groups').doc();
      await ref.set({
        uid: user.uid, email: user.email || '', inviteCode: code,
        inviteLink: 'https://chat.whatsapp.com/' + code,
        // plano próprio do grupo (vem do slot): o bot deve olhar estes campos
        slotId: slot.id,
        botVip: slot.botVip === true,
        planPermanent: slot.perm === true,
        planExpiresAt: slot.perm === true ? null : Number(slot.expiresAt),
        status: 'pending', createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp()
      });
      return res.status(200).json({ id: ref.id, status: 'pending' });
    }

    /* ---------- remover grupo ---------- */
    if (body.action === 'remove') {
      const ref = db.collection('groups').doc(String(body.id || ''));
      const s = await ref.get();
      if (!s.exists || s.data().uid !== user.uid) return res.status(404).json({ error: 'Grupo não encontrado' });
      const st = s.data().status;
      if (st === 'pending' || st === 'failed') await ref.update({ status: 'removed', updatedAt: FV.serverTimestamp() });
      else if (st === 'joining' || st === 'active') await ref.update({ status: 'removing', updatedAt: FV.serverTimestamp() });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ação inválida' });
  } catch (e) {
    console.error('grupos', e);
    return res.status(500).json({ error: 'Erro interno' });
  }
};
