const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');
const { creditarRecarga } = require('../lib/sms');
const { creditarPacote } = require('../lib/creditos');

// O painel chama esta rota para perguntar ao Mercado Pago se uma fatura foi paga.
// Não depende do webhook. Só funciona para o dono da fatura.
//   Pix: consulta o pagamento pelo número guardado na fatura.
//   Checkout do Mercado Pago: procura os pagamentos feitos com a referência da fatura.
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
    if (inv.status !== 'pending') return res.status(200).json({ status: inv.status });

    let pay = null;
    if (inv.paymentId) {
      pay = await mpFetch(`/v1/payments/${encodeURIComponent(inv.paymentId)}`);
    } else if (inv.method === 'checkout') {
      const r = await mpFetch(`/v1/payments/search?external_reference=${encodeURIComponent(invoiceId)}&sort=date_created&criteria=desc`);
      const lista = Array.isArray(r.results) ? r.results : [];
      pay = lista.find(p => p.status === 'approved') || null;
      if (!pay) return res.status(200).json({ status: lista[0]?.status || 'pending' });
    } else {
      return res.status(200).json({ status: inv.status });
    }

    if (pay.status === 'approved') {
      if (inv.kind === 'saldo') {
        // recarga de saldo do /sms: o ID do pagamento impede somar duas vezes (mesmo se o webhook também rodar)
        const r = await creditarRecarga(pay, inv);
        await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
        console.log('verificar recarga', pay.id, invoiceId, r);
        return res.status(200).json({ status: 'paid' });
      }
      if (inv.kind === 'creditos') {
        // pacote de requisições da API: o ID do pagamento impede somar duas vezes
        const r = await creditarPacote(pay, inv);
        await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
        console.log('verificar pacote', pay.id, invoiceId, r);
        return res.status(200).json({ status: 'paid' });
      }
      const r = await ativar(admin, db, invoiceId, pay);
      console.log('verificar', pay.id, invoiceId, r);
      return res.status(200).json({ status: r === 'ativado' || r === 'ja-paga' ? 'paid' : r });
    }
    // Só o Pix é cancelado aqui; no checkout o cliente pode tentar de novo com outro cartão.
    if (inv.method !== 'checkout' && ['cancelled', 'rejected'].includes(pay.status)) {
      await iref.update({ status: pay.status_detail === 'expired' ? 'expired' : 'cancelled' });
    }
    return res.status(200).json({ status: pay.status });
  } catch (e) {
    // o log agora mostra QUAL fatura falhou e o motivo exato
    console.error('Erro ao verificar', invoiceId, e.status || '', JSON.stringify(e.data || e.message));
    // pagamento que não existe mais no Mercado Pago (fatura antiga ou de teste): não é erro do servidor
    if (e.status === 404) return res.status(200).json({ status: 'pending', aviso: 'pagamento-nao-encontrado' });
    return res.status(500).json({ error: 'Não consegui verificar agora' });
  }
};
