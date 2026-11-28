const crypto = require('crypto');
const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');

// Confere a assinatura do Mercado Pago (guarde a chave em MP_WEBHOOK_SECRET)
function assinaturaOk(req, dataId) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) { console.warn('MP_WEBHOOK_SECRET não definido: assinatura NÃO está sendo conferida'); return true; }
  const sig = String(req.headers['x-signature'] || '');
  const reqId = String(req.headers['x-request-id'] || '');
  const ts = (sig.match(/ts=([^,]+)/) || [])[1];
  const v1 = (sig.match(/v1=([^,]+)/) || [])[1];
  if (!ts || !v1 || !dataId) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${reqId};ts:${ts};`;
  const calc = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(calc), b = Buffer.from(v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(200).send('ok');

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const type = req.query.type || req.query.topic || body.type || body.topic;
  const dataId = req.query['data.id'] || body?.data?.id || req.query.id;
  console.log('webhook recebido', type, dataId);
  if (type !== 'payment' || !dataId) return res.status(200).send('ignorado');
  if (!assinaturaOk(req, dataId)) { console.warn('webhook: assinatura inválida', dataId); return res.status(401).send('assinatura inválida'); }

  try {
    const admin = getAdmin(), db = admin.firestore();
    const pay = await mpFetch(`/v1/payments/${encodeURIComponent(dataId)}`);
    const invoiceId = pay.external_reference;
    if (!invoiceId) return res.status(200).send('sem referência');
    const iref = db.collection('invoices').doc(String(invoiceId));

    if (pay.status === 'approved') {
      const r = await ativar(admin, db, String(invoiceId), pay);
      console.log('webhook', dataId, invoiceId, r);
    } else if (['cancelled', 'rejected'].includes(pay.status)) {
      const s = await iref.get();
      if (s.exists && s.data().status === 'pending')
        await iref.update({ status: pay.status_detail === 'expired' ? 'expired' : 'cancelled' });
    } else if (['refunded', 'charged_back'].includes(pay.status)) {
      const s = await iref.get();
      if (s.exists && s.data().status === 'paid')
        await iref.update({ status: 'refunded', needsReview: true });
    }
    return res.status(200).send('ok');
  } catch (e) {
    console.error('Erro no webhook', e.status || '', JSON.stringify(e.data || e.message));
    return res.status(500).send('erro');
  }
};
