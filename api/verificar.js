const { getAdmin } = require('../lib/firebase');
const { mpFetch } = require('../lib/mp');
const { ativar } = require('../lib/ativar');
const { creditarRecarga } = require('../lib/sms');
const { creditarPacote } = require('../lib/creditos');
const { enviarUmaVez } = require('../lib/push');

// O painel chama esta rota para perguntar ao Mercado Pago se uma fatura foi paga.
// Não depende do webhook. Só funciona para o dono da fatura.
//   Pix: consulta o pagamento pelo número guardado na fatura.
//   Checkout do Mercado Pago: procura os pagamentos feitos com a referência da fatura.
//
// ECONOMIA DE COTA DO FIRESTORE
// Enquanto a fatura está pendente, os dados dela (uid, paymentId, method, kind) não mudam.
// Por isso guardamos em memória e só lemos o Firestore UMA vez por fatura (não a cada consulta).
// Além disso, limitamos a 1 consulta ao Mercado Pago a cada MIN_INTERVALO_MS por fatura.
// Obs.: o cache vale por instância "quente" do servidor; ainda assim reduz muito as leituras.
const CACHE = new Map(); // invoiceId -> { uid, inv, status, final, carregadoEm, checadoEm }
const MIN_INTERVALO_MS = 5000;
const TTL_MS = 15 * 60 * 1000;
const MAX_ITENS = 500;

function guardar(invoiceId, dados) {
  const atual = CACHE.get(invoiceId) || {};
  CACHE.set(invoiceId, { ...atual, ...dados });
  if (CACHE.size > MAX_ITENS) {
    const agora = Date.now();
    for (const [k, v] of CACHE) if (agora - (v.carregadoEm || 0) > TTL_MS) CACHE.delete(k);
    while (CACHE.size > MAX_ITENS) CACHE.delete(CACHE.keys().next().value);
  }
}

// Aviso "pagamento confirmado" (push). Um por fatura, mesmo que o webhook também rode.
// Nunca derruba a verificação: enviarUmaVez já captura os próprios erros.
function avisarPago(invoiceId, inv) {
  const brl = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
  let title = 'Pagamento confirmado', body, url = '/#faturas';
  if (inv.kind === 'saldo') { body = `Sua recarga de ${brl(inv.amount)} caiu no saldo.`; url = '/#numeros'; }
  else if (inv.kind === 'creditos') { body = 'Seu pacote de requisições já foi creditado.'; }
  else if (inv.kind === 'donation') { title = 'Apoio recebido'; body = 'Muito obrigado por apoiar o Sashiro!'; }
  else { body = `${inv.planTitle || 'Seu plano'}${inv.periodLabel ? ' · ' + inv.periodLabel : ''} já está ativo.`; url = '/#planos'; }
  return enviarUmaVez('pag-' + invoiceId, inv.uid, 'pagamentos', { title, body, url, tag: 'pag-' + invoiceId });
}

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

  // resposta que também grava o resultado no cache
  const responder = (status, final = false, extra = {}) => {
    guardar(invoiceId, { status, final, checadoEm: Date.now() });
    return res.status(200).json({ status, ...extra });
  };

  try {
    const agora = Date.now();
    const c = CACHE.get(invoiceId);
    const valido = c && c.uid === user.uid && agora - c.carregadoEm < TTL_MS;

    // 1) Já finalizada? Responde sem tocar no Firestore nem no Mercado Pago.
    if (valido && c.final) return res.status(200).json({ status: c.status });
    // 2) Consultou há pouco? Devolve o último status.
    if (valido && agora - c.checadoEm < MIN_INTERVALO_MS) return res.status(200).json({ status: c.status });

    const iref = db.collection('invoices').doc(invoiceId);
    let inv;
    if (valido && c.inv) {
      inv = c.inv; // sem leitura no Firestore
    } else {
      const snap = await iref.get();
      if (!snap.exists || snap.data().uid !== user.uid) return res.status(404).json({ error: 'Fatura não encontrada' });
      inv = snap.data();
      guardar(invoiceId, { uid: user.uid, inv, status: inv.status, final: inv.status !== 'pending', carregadoEm: Date.now(), checadoEm: 0 });
      if (inv.status !== 'pending') return res.status(200).json({ status: inv.status });
    }

    let pay = null;
    if (inv.paymentId) {
      pay = await mpFetch(`/v1/payments/${encodeURIComponent(inv.paymentId)}`);
    } else if (inv.method === 'checkout') {
      const r = await mpFetch(`/v1/payments/search?external_reference=${encodeURIComponent(invoiceId)}&sort=date_created&criteria=desc`);
      const lista = Array.isArray(r.results) ? r.results : [];
      pay = lista.find(p => p.status === 'approved') || null;
      if (!pay) return responder(lista[0]?.status || 'pending');
    } else {
      return responder(inv.status);
    }

    if (pay.status === 'approved') {
      if (inv.kind === 'saldo') {
        // recarga de saldo do /sms: o ID do pagamento impede somar duas vezes (mesmo se o webhook também rodar)
        const r = await creditarRecarga(pay, inv);
        await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
        console.log('verificar recarga', pay.id, invoiceId, r);
        await avisarPago(invoiceId, inv);
        return responder('paid', true);
      }
      if (inv.kind === 'creditos') {
        // pacote de requisições da API: o ID do pagamento impede somar duas vezes
        const r = await creditarPacote(pay, inv);
        await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
        console.log('verificar pacote', pay.id, invoiceId, r);
        await avisarPago(invoiceId, inv);
        return responder('paid', true);
      }
      const r = await ativar(admin, db, invoiceId, pay);
      console.log('verificar', pay.id, invoiceId, r);
      const st = r === 'ativado' || r === 'ja-paga' ? 'paid' : r;
      if (st === 'paid') await avisarPago(invoiceId, inv);
      return responder(st, st === 'paid');
    }
    // Só o Pix é cancelado aqui; no checkout o cliente pode tentar de novo com outro cartão.
    if (inv.method !== 'checkout' && ['cancelled', 'rejected'].includes(pay.status)) {
      const novo = pay.status_detail === 'expired' ? 'expired' : 'cancelled';
      await iref.update({ status: novo });
      return responder(novo, true);
    }
    return responder(pay.status);
  } catch (e) {
    // cota do Firestore estourada (gRPC 8): avisa o front para esperar, em vez de insistir
    if (e.code === 8 || /RESOURCE_EXHAUSTED/.test(String(e.message))) {
      console.error('Cota do Firestore esgotada ao verificar', invoiceId);
      res.setHeader('Retry-After', '60');
      return res.status(503).json({ error: 'Sistema ocupado, tente novamente em instantes', retryAfter: 60 });
    }
    // o log mostra QUAL fatura falhou e o motivo exato
    console.error('Erro ao verificar', invoiceId, e.status || '', JSON.stringify(e.data || e.message));
    // pagamento que não existe mais no Mercado Pago (fatura antiga ou de teste): não é erro do servidor
    if (e.status === 404) return res.status(200).json({ status: 'pending', aviso: 'pagamento-nao-encontrado' });
    return res.status(500).json({ error: 'Não consegui verificar agora' });
  }
};
