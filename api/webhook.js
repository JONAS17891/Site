const crypto = require('crypto');
const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');

const DAY = 86400000;

// Confere a assinatura do Mercado Pago (ative em Suas integrações > Webhooks e guarde a chave em MP_WEBHOOK_SECRET)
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

async function ativar(admin, db, invoiceId, pay) {
  const FV = admin.firestore.FieldValue;
  return db.runTransaction(async t => {
    const iref = db.collection('invoices').doc(invoiceId);
    const isnap = await t.get(iref);
    if (!isnap.exists) return 'fatura-inexistente';
    const inv = isnap.data();
    if (inv.status === 'paid') return 'ja-paga';
    if (inv.paymentId && String(inv.paymentId) !== String(pay.id)) return 'pagamento-diferente';
    if (pay.currency_id && pay.currency_id !== 'BRL') return 'moeda-invalida';
    if (Math.abs(Number(pay.transaction_amount) - Number(inv.amount)) > 0.009) {
      t.update(iref, { status: 'amount_mismatch', paymentId: String(pay.id) });
      return 'valor-diferente';
    }

    const uref = db.collection('users').doc(inv.uid);
    const usnap = await t.get(uref);
    const u = usnap.exists ? usnap.data() : {};
    const now = Date.now();
    const mesmoPlano = String(u.plan || '').toLowerCase() === String(inv.planLabel).toLowerCase();

    let perm = false, exp = null;
    if (inv.days === 'perm') perm = true;
    else if (mesmoPlano && u.planPermanent === true) perm = true;        // já é permanente, continua
    else {
      const inicio = mesmoPlano && Number(u.planExpiresAt) > now ? Number(u.planExpiresAt) : now; // renova a partir do vencimento
      exp = inicio + Number(inv.days) * DAY;
    }

    t.set(uref, {
      plan: inv.planLabel, vip: inv.vip === true,
      planPermanent: perm, planExpiresAt: perm ? null : exp,
      planUpdatedAt: FV.serverTimestamp()
    }, { merge: true });
    t.update(iref, { status: 'paid', paymentId: String(pay.id), paidAt: FV.serverTimestamp() });
    return 'ativado';
  });
}

module.exports = async (req, res) => {
  // O Mercado Pago só precisa de um 200 rápido. Erros reais devolvem 500 para ele tentar de novo.
  if (req.method !== 'POST') return res.status(200).send('ok');

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const type = req.query.type || req.query.topic || body.type || body.topic;
  const dataId = req.query['data.id'] || body?.data?.id || req.query.id;
  if (type !== 'payment' || !dataId) return res.status(200).send('ignorado');
  if (!assinaturaOk(req, dataId)) return res.status(401).send('assinatura inválida');

  try {
    const admin = getAdmin(), db = admin.firestore();
    // Nunca confia no corpo da notificação: pergunta o status real direto ao Mercado Pago.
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
        await iref.update({ status: 'refunded', needsReview: true }); // não revoga sozinho: confira o plano manualmente
    }
    return res.status(200).send('ok');
  } catch (e) {
    console.error('Erro no webhook', e.status || '', JSON.stringify(e.data || e.message));
    return res.status(500).send('erro');
  }
};
