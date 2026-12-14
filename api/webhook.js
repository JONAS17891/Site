const crypto = require('crypto');
const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');
const { creditarRecarga } = require('../lib/sms');
const { creditarPacote } = require('../lib/creditos');
const { ativarVip } = require('../lib/vip');

const DATA_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const HEX_RE = /^[0-9a-f]{64}$/i;

// Taxa do Pix do Mercado Pago descontada da recarga de saldo, em 1/10000 (99 = 0,99%).
// Precisa ser IGUAL ao TAXA_BP do site (bloco "Recarregar saldo" do index.html).
const TAXA_BP = 99;

// Valor que vira saldo: valor pago menos a taxa (a taxa é arredondada para cima, em centavos).
function creditoLiquido(valorReais) {
  const c = Math.round(Number(valorReais) * 100);
  const taxa = Math.ceil((c * TAXA_BP) / 10000);
  return (c - taxa) / 100;
}

// Confere a assinatura do Mercado Pago (guarde a chave em MP_WEBHOOK_SECRET)
function assinaturaOk(req, dataId) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) {
    console.warn('MP_WEBHOOK_SECRET não definido: assinatura NÃO está sendo conferida');
    return true;
  }

  const sig = String(req.headers['x-signature'] || '');
  const reqId = String(req.headers['x-request-id'] || '');
  const ts = (sig.match(/(?:^|,\s*)ts=([^,\s]+)/) || [])[1];
  const v1 = (sig.match(/(?:^|,\s*)v1=([^,\s]+)/) || [])[1];

  if (!ts || !v1 || !dataId) return false;
  if (!/^\d{1,15}$/.test(ts) || !HEX_RE.test(v1)) return false;

  const manifest = `id:${String(dataId).toLowerCase()};request-id:${reqId};ts:${ts};`;
  const calc = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const a = Buffer.from(calc.toLowerCase(), 'utf8');
  const b = Buffer.from(v1.toLowerCase(), 'utf8');

  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Livro de vendas (só registro, não mexe em dinheiro nem em plano) ----------
const centavos = (v) => Math.round(Number(v || 0) * 100);

// Grava/atualiza a venda em "sales".
async function registrarVenda(admin, db, pay, invoiceId) {
  const invSnap = await db.collection('invoices').doc(String(invoiceId)).get();
  const inv = invSnap.exists ? (invSnap.data() || {}) : {};

  const bruto = centavos(pay.transaction_amount);
  const liquidoMp = pay.transaction_details && pay.transaction_details.net_received_amount;
  const liquido = liquidoMp != null ? centavos(liquidoMp) : bruto;
  const reembolsado = centavos(pay.transaction_amount_refunded);
  const dataAprovacao = pay.date_approved ? new Date(pay.date_approved) : new Date();
  const pagoEm = Number.isNaN(dataAprovacao.getTime()) ? new Date() : dataAprovacao;

  await db
    .collection('sales')
    .doc(String(pay.id))
    .set(
      {
        source: 'mercadopago',
        paymentId: String(pay.id),
        invoiceId: String(invoiceId),
        uid: String(inv.uid || ''),
        email: String(inv.email || (pay.payer && pay.payer.email) || ''),
        plan: String(inv.plan || inv.planName || inv.planId || inv.planLabel || ''),
        period: String(inv.period || inv.periodLabel || inv.label || ''),
        description: String(pay.description || '').slice(0, 200),
        method: String(pay.payment_method_id || '').slice(0, 50),
        status: bruto > 0 && reembolsado >= bruto ? 'refunded' : 'paid',
        amountCents: bruto,
        netCents: liquido,
        refundedCents: reembolsado,
        paidAt: admin.firestore.Timestamp.fromDate(pagoEm),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
}

// Reembolso/estorno total: marca a venda como reembolsada.
async function registrarEstorno(admin, db, pay) {
  const sref = db.collection('sales').doc(String(pay.id));
  const s = await sref.get();

  if (!s.exists) return;

  await sref.update({
    status: 'refunded',
    refundedCents: centavos(pay.transaction_amount_refunded) || s.data().amountCents || 0,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

function pagamentoValidoParaFatura(pay, inv) {
  if (!pay || typeof pay !== 'object' || pay.id === undefined || pay.id === null) {
    return 'pagamento-invalido';
  }
  if (pay.currency_id && String(pay.currency_id).toUpperCase() !== 'BRL') {
    return 'moeda-invalida';
  }
  const esperado = Number(inv.amount);
  const pago = Number(pay.transaction_amount);
  if (!Number.isFinite(esperado) || esperado <= 0 || !Number.isFinite(pago)) {
    return 'valor-invalido';
  }
  if (Math.abs(pago - esperado) > 0.009) {
    return 'valor-diferente';
  }
  return null;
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

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    body = {};
  }

  const type = req.query?.type || req.query?.topic || body.type || body.topic;
  const rawDataId = String(req.query?.['data.id'] || body?.data?.id || req.query?.id || '').trim();

  console.log('webhook recebido', type, rawDataId);

  if (type !== 'payment' || !rawDataId) {
    return res.status(200).send('ignorado');
  }

  if (!DATA_ID_RE.test(rawDataId)) {
    return res.status(400).send('data.id inválido');
  }

  if (!assinaturaOk(req, rawDataId)) {
    console.warn('webhook: assinatura inválida', rawDataId);
    return res.status(401).send('assinatura inválida');
  }

  try {
    const admin = getAdmin();
    const db = admin.firestore();

    const pay = await mpFetch(`/v1/payments/${encodeURIComponent(rawDataId)}`);
    const invoiceId = String(pay?.external_reference || '').trim();

    if (!invoiceId || invoiceId.includes('/')) {
      return res.status(200).send('sem referência');
    }

    const iref = db.collection('invoices').doc(invoiceId);

    if (pay.status === 'approved') {
      const isnap = await iref.get();
      if (!isnap.exists) {
        return res.status(200).send('fatura inexistente');
      }
      const inv = isnap.data() || {};

      if (inv.status === 'paid') {
        await registrarVenda(admin, db, pay, invoiceId).catch((e) =>
          console.error('Falha ao atualizar venda já paga:', e.message)
        );
        return res.status(200).send('ok');
      }

      const erroPgto = pagamentoValidoParaFatura(pay, inv);
      if (erroPgto) {
        console.warn('webhook: pagamento divergente', rawDataId, invoiceId, erroPgto);
        if (erroPgto === 'valor-diferente') {
          await iref.update({
            status: 'amount_mismatch',
            paymentId: String(pay.id),
            mismatchAmount: Number(pay.transaction_amount),
            mismatchAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
        return res.status(200).send('divergente');
      }

      if (inv.kind === 'saldo') {
        // Recarga de saldo do /sms, com a taxa do Mercado Pago já descontada.
        // A validação acima usou o valor cheio pago; aqui o saldo recebe só o líquido.
        // O ID do pagamento (que não muda) continua impedindo creditar duas vezes.
        const credito = creditoLiquido(inv.amount);
        const r = await creditarRecarga(
          { ...pay, transaction_amount: credito },
          { ...inv, amount: credito }
        );

        await iref.update({
          status: 'paid',
          paymentId: String(pay.id),
          creditedAmount: credito,
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        console.log('recarga', rawDataId, invoiceId, 'pago', inv.amount, 'creditado', credito, r);
      } else if (inv.kind === 'creditos') {
        // Pacote de requisições da API: o ID do pagamento impede somar duas vezes.
        const r = await creditarPacote(pay, inv);

        await iref.update({
          status: 'paid',
          paymentId: String(pay.id),
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        console.log('pacote', rawDataId, invoiceId, r);
      } else if (inv.kind === 'vip') {
        const rv = await ativarVip(admin, db, invoiceId, pay);
        console.log('vip', rawDataId, invoiceId, rv);
      } else {
        // Pagamento de plano.
        const r = await ativar(admin, db, invoiceId, pay);

        console.log('webhook', rawDataId, invoiceId, r);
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

      if (s.exists && s.data()?.status === 'pending') {
        await iref.update({
          status: pay.status_detail === 'expired' ? 'expired' : 'cancelled',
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

      if (s.exists && s.data()?.status === 'paid') {
        await iref.update({
          status: 'refunded',
          needsReview: true,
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
