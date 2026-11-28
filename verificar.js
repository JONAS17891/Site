const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');

// O painel chama esta rota para perguntar ao Mercado Pago se o Pix daquela fatura foi pago.
// Não depende do webhook. Só funciona para o dono da fatura.
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  let admin, db;
  try { admin = getAdmin(); db = admin.firestore(); }
  catch (e) { console.error(e); return res.status(500).json({ error: 'Servidor mal configurado' }); }

  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return res.status(401).json({ error: 'Faça login' });
  let user;
  try { user = await admin.auth().verifyIdToken(m[1]); }
  catch (e) { return res.status(401).json({ error: 'Sessão inválida' }); }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const invoiceId = String(body?.invoiceId || '');
  if (!invoiceId) return res.status(400).json({ error: 'Fatura não informada' });

  try {
    const iref = db.collection('invoices').doc(invoiceId);
    const snap = await iref.get();
    if (!snap.exists || snap.data().uid !== user.uid) return res.status(404).json({ error: 'Fatura não encontrada' });
    const inv = snap.data();
    if (inv.status === 'paid') return res.status(200).json({ status: 'paid' });
    if (inv.status !== 'pending' || !inv.paymentId) return res.status(200).json({ status: inv.status });

    const pay = await mpFetch(`/v1/payments/${encodeURIComponent(inv.paymentId)}`);
    if (pay.status === 'approved') {
      const r = await ativar(admin, db, invoiceId, pay);
      console.log('verificar', inv.paymentId, invoiceId, r);
      return res.status(200).json({ status: r === 'ativado' || r === 'ja-paga' ? 'paid' : r });
    }
    if (['cancelled', 'rejected'].includes(pay.status)) {
      await iref.update({ status: pay.status_detail === 'expired' ? 'expired' : 'cancelled' });
    }
    return res.status(200).json({ status: pay.status });
  } catch (e) {
    console.error('Erro ao verificar', e.status || '', JSON.stringify(e.data || e.message));
    return res.status(500).json({ error: 'Não consegui verificar agora' });
  }
};
