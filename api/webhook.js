const crypto = require('crypto');
const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');
const { creditarRecarga } = require('../lib/sms');
const { creditarPacote } = require('../lib/creditos');

// Confere a assinatura do Mercado Pago (guarde a chave em MP_WEBHOOK_SECRET)
function assinaturaOk(req, dataId) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) {
    console.warn('MP_WEBHOOK_SECRET não definido: assinatura NÃO está sendo conferida');
    return true;
  }

  const sig = String(req.headers['x-signature'] || '');
  const reqId = String(req.headers['x-request-id'] || '');
  const ts = (sig.match(/ts=([^,]+)/) || [])[1];
  const v1 = (sig.match(/v1=([^,]+)/) || [])[1];

  if (!ts || !v1 || !dataId) return false;

  const manifest = `id:${String(dataId).toLowerCase()};request-id:${reqId};ts:${ts};`;
  const calc = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const a = Buffer.from(calc);
  const b = Buffer.from(v1);

  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Livro de vendas (só registro, não mexe em dinheiro nem em plano) ----------
const centavos = v => Math.round(Number(v || 0) * 100);

// Grava/atualiza a venda em "sales".
async function registrarVenda(admin, db, pay, invoiceId) {
  const inv = (await db.collection('invoices').doc(String(invoiceId)).get()).data() || {};

  const bruto = centavos(pay.transaction_amount);
  const liquidoMp = pay.transaction_details && pay.transaction_details.net_received_amount;
  const liquido = liquidoMp != null ? centavos(liquidoMp) : bruto;
  const reembolsado = centavos(pay.transaction_amount_refunded);
  const pagoEm = pay.date_approved ? new Date(pay.date_approved) : new Date();

  await db.collection('sales').doc(String(pay.id)).set({
    source: 'mercadopago',
    paymentId: String(pay.id),
    invoiceId: String(invoiceId),
    uid: String(inv.uid || ''),
    email: String(inv.email || (pay.payer && pay.payer.email) || ''),
    plan: String(inv.plan || inv.planName || inv.planId || ''),
    period: String(inv.period || inv.periodLabel || inv.label || ''),
    description: String(pay.description || ''),
    method: String(pay.payment_method_id || ''),
    status: bruto > 0 && reembolsado >= bruto ? 'refunded' : 'paid',
    amountCents: bruto,
    netCents: liquido,
    refundedCents: reembolsado,
    paidAt: admin.firestore.Timestamp.fromDate(pagoEm),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });
}

// Reembolso/estorno total: marca a venda como reembolsada.
async function registrarEstorno(admin, db, pay) {
  const sref = db.collection('sales').doc(String(pay.id));
  const s = await sref.get();

  if (!s.exists) return;

  await sref.update({
    status: 'refunded',
    refundedCents: centavos(pay.transaction_amount_refunded) || s.data().amountCents || 0,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(200).send('ok');

  let body = req.body;

  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      body = {};
    }
  }

  body = body || {};

  const type = req.query.type || req.query.topic || body.type || body.topic;
  const dataId = req.query['data.id'] || body?.data?.id || req.query.id;

  console.log('webhook recebido', type, dataId);

  if (type !== 'payment' || !dataId) {
    return res.status(200).send('ignorado');
  }

  if (!assinaturaOk(req, dataId)) {
    console.warn('webhook: assinatura inválida', dataId);
    return res.status(401).send('assinatura inválida');
  }

  try {
    const admin = getAdmin();
    const db = admin.firestore();

    const pay = await mpFetch(`/v1/payments/${encodeURIComponent(dataId)}`);
    const invoiceId = pay.external_reference;

    if (!invoiceId) return res.status(200).send('sem referência');

    const iref = db.collection('invoices').doc(String(invoiceId));

    if (pay.status === 'approved') {
      const inv = (await iref.get()).data() || {};

      if (inv.kind === 'saldo') {
        // Recarga de saldo do /sms.
        // O ID do pagamento impede creditar duas vezes.
        const r = await creditarRecarga(pay, inv);

        await iref.update({
          status: 'paid',
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        });

        console.log('recarga', dataId, invoiceId, r);

      } else if (inv.kind === 'creditos') {
        // Pacote de requisições da API: o ID do pagamento impede somar duas vezes.
        const r = await creditarPacote(pay, inv);

        await iref.update({
          status: 'paid',
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        });

        console.log('pacote', dataId, invoiceId, r);

      } else {
        // Pagamento de plano.
        const r = await ativar(admin, db, String(invoiceId), pay);

        console.log('webhook', dataId, invoiceId, r);
      }

      // Registrar a venda nunca pode atrapalhar a ativação do plano.
      try {
        await registrarVenda(admin, db, pay, invoiceId);
      } catch (e) {
        console.error(
          'Falha ao registrar a venda (o plano foi ativado normalmente):',
          e.message
        );
      }

    } else if (['cancelled', 'rejected'].includes(pay.status)) {

      const s = await iref.get();

      if (s.exists && s.data().status === 'pending') {
        await iref.update({
          status: pay.status_detail === 'expired' ? 'expired' : 'cancelled'
        });
      }

    } else if (['refunded', 'charged_back'].includes(pay.status)) {

      try {
        await registrarEstorno(admin, db, pay);
      } catch (e) {
        console.error(
          'Falha ao registrar o reembolso no livro de vendas:',
          e.message
        );
      }

      const s = await iref.get();

      if (s.exists && s.data().status === 'paid') {
        await iref.update({
          status: 'refunded',
          needsReview: true
        });
      }
    }

    return res.status(200).send('ok');

  } catch (e) {
    console.error(
      'Erro no webhook',
      e.status || '',
      JSON.stringify(e.data || e.message)
    );

    return res.status(500).send('erro');
  }
};
