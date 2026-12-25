const { getAdmin } = require('../../lib/firebase');
const { mpFetch } = require('../../lib/mp');
const { ativar } = require('../../lib/ativar');
const { creditarRecarga } = require('../../lib/sms');
const { creditarPacote } = require('../../lib/creditos');
const { enviarUmaVez } = require('../../lib/push');
const { ativarVip } = require('../../lib/vip');

// O painel chama esta rota para perguntar ao Mercado Pago se uma fatura foi paga.
// Não depende do webhook. Só funciona para o dono da fatura.
//   Pix: consulta o pagamento pelo número guardado na fatura.
//   Checkout do Mercado Pago: procura os pagamentos feitos com a referência da fatura.
//
// ECONOMIA DE COTA DO FIRESTORE
// Enquanto a fatura está pendente, os dados dela (uid, paymentId, method, kind) não mudam.
// Por isso guardamos em memória e só lemos o Firestore UMA vez por fatura (não a cada consulta).
// Além disso, limitamos a 1 consulta ao Mercado Pago a cada MIN_INTERVALO_MS por fatura.
const CACHE = new Map(); // invoiceId -> { uid, inv, status, final, carregadoEm, checadoEm }
const EM_ANDAMENTO = new Map(); // invoiceId -> Promise
const MIN_INTERVALO_MS = 5000;
const TTL_MS = 15 * 60 * 1000;
const MAX_ITENS = 500;
const INVOICE_ID_RE = /^[a-zA-Z0-9_-]{6,128}$/;

function guardar(invoiceId, dados) {
  const atual = CACHE.get(invoiceId) || {};
  CACHE.set(invoiceId, { ...atual, ...dados });
  if (CACHE.size > MAX_ITENS) {
    const agora = Date.now();
    for (const [k, v] of CACHE) {
      if (agora - (v.carregadoEm || 0) > TTL_MS) CACHE.delete(k);
    }
    while (CACHE.size > MAX_ITENS) {
      CACHE.delete(CACHE.keys().next().value);
    }
  }
}

// Aviso "pagamento confirmado" (push). Um por fatura, mesmo que o webhook também rode.
// Nunca derruba a verificação: enviarUmaVez já captura os próprios erros.
function avisarPago(invoiceId, inv) {
  const brl = (v) => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
  let title = 'Pagamento confirmado';
  let body;
  let url = '/#faturas';

  if (inv.kind === 'saldo') {
    body = `Sua recarga de ${brl(inv.amount)} caiu no saldo.`;
    url = '/#numeros';
  } else if (inv.kind === 'creditos') {
    body = 'Seu pacote de requisições já foi creditado.';
  } else if (inv.kind === 'vip') {
    body = 'Seu Sashiro VIP de 30 dias já está ativo no perfil.';
    url = '/#perfil';
  } else if (inv.kind === 'donation') {
    title = 'Apoio recebido';
    body = 'Muito obrigado por apoiar o Sashiro!';
  } else {
    body = `${inv.planTitle || 'Seu plano'}${inv.periodLabel ? ' · ' + inv.periodLabel : ''} já está ativo.`;
    url = '/#planos';
  }

  return enviarUmaVez('pag-' + invoiceId, inv.uid, 'pagamentos', {
    title,
    body,
    url,
    tag: 'pag-' + invoiceId,
  });
}

function validarPagamentoComFatura(pay, inv, invoiceId) {
  if (!pay || typeof pay !== 'object' || pay.id === undefined || pay.id === null) {
    return 'pagamento-invalido';
  }
  if (pay.external_reference && String(pay.external_reference) !== String(invoiceId)) {
    return 'referencia-diferente';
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
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  let admin, db;
  try {
    admin = getAdmin();
    db = admin.firestore();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Servidor mal configurado' });
  }

  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return res.status(401).json({ error: 'Faça login' });
  let user;
  try {
    user = await admin.auth().verifyIdToken(m[1]);
  } catch (e) {
    return res.status(401).json({ error: 'Sessão inválida' });
  }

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

  const invoiceId = String(body.invoiceId || '').trim();
  if (!invoiceId) return res.status(400).json({ error: 'Fatura não informada' });
  if (!INVOICE_ID_RE.test(invoiceId)) {
    return res.status(400).json({ error: 'ID de fatura inválido' });
  }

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
    if (valido && c.checadoEm > 0 && agora - c.checadoEm < MIN_INTERVALO_MS) {
      return res.status(200).json({ status: c.status });
    }

    // Evita corrida de requisições simultâneas para a mesma fatura na mesma instância
    if (EM_ANDAMENTO.has(invoiceId)) {
      await EM_ANDAMENTO.get(invoiceId).catch(() => {});
      const cAtual = CACHE.get(invoiceId);
      if (cAtual && cAtual.uid === user.uid) {
        return res.status(200).json({ status: cAtual.status });
      }
    }

    const tarefa = (async () => {
      const iref = db.collection('invoices').doc(invoiceId);
      let inv;
      if (valido && c.inv) {
        inv = c.inv; // sem leitura no Firestore
      } else {
        const snap = await iref.get();
        if (!snap.exists || snap.data()?.uid !== user.uid) {
          return { http: 404, payload: { error: 'Fatura não encontrada' } };
        }
        inv = snap.data();
        guardar(invoiceId, {
          uid: user.uid,
          inv,
          status: inv.status,
          final: inv.status !== 'pending',
          carregadoEm: Date.now(),
          checadoEm: 0,
        });
        if (inv.status !== 'pending') {
          return { http: 200, payload: { status: inv.status } };
        }
      }

      let pay = null;
      if (inv.paymentId) {
        pay = await mpFetch(`/v1/payments/${encodeURIComponent(String(inv.paymentId))}`);
      } else if (inv.method === 'checkout') {
        const r = await mpFetch(
          `/v1/payments/search?external_reference=${encodeURIComponent(invoiceId)}&sort=date_created&criteria=desc`
        );
        const lista = Array.isArray(r?.results) ? r.results : [];
        pay = lista.find((p) => p.status === 'approved') || null;
        if (!pay) {
          guardar(invoiceId, { status: lista[0]?.status || 'pending', final: false, checadoEm: Date.now() });
          return { http: 200, payload: { status: lista[0]?.status || 'pending' } };
        }
      } else {
        guardar(invoiceId, { status: inv.status, final: false, checadoEm: Date.now() });
        return { http: 200, payload: { status: inv.status } };
      }

      if (pay.status === 'approved') {
        const erroValidacao = validarPagamentoComFatura(pay, inv, invoiceId);
        if (erroValidacao) {
          console.warn('Pagamento divergente na verificação', invoiceId, pay.id, erroValidacao);
          if (erroValidacao === 'valor-diferente') {
            await iref.update({ status: 'amount_mismatch', paymentId: String(pay.id) });
          }
          guardar(invoiceId, { status: erroValidacao, final: true, checadoEm: Date.now() });
          return { http: 200, payload: { status: erroValidacao } };
        }

        if (inv.kind === 'saldo') {
          const r = await creditarRecarga(pay, inv);
          await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
          console.log('verificar recarga', pay.id, invoiceId, r);
          await avisarPago(invoiceId, inv);
          guardar(invoiceId, { status: 'paid', final: true, checadoEm: Date.now() });
          return { http: 200, payload: { status: 'paid' } };
        }

        if (inv.kind === 'creditos') {
          const r = await creditarPacote(pay, inv);
          await iref.update({ status: 'paid', paidAt: admin.firestore.FieldValue.serverTimestamp() });
          console.log('verificar pacote', pay.id, invoiceId, r);
          await avisarPago(invoiceId, inv);
          guardar(invoiceId, { status: 'paid', final: true, checadoEm: Date.now() });
          return { http: 200, payload: { status: 'paid' } };
        }

        if (inv.kind === 'vip') {
          const rv = await ativarVip(admin, db, invoiceId, pay);
          console.log('verificar vip', pay.id, invoiceId, rv);
          const stv = rv === 'ativado' || rv === 'ja-paga' ? 'paid' : rv;
          if (stv === 'paid') await avisarPago(invoiceId, inv);
          guardar(invoiceId, { status: stv, final: stv === 'paid', checadoEm: Date.now() });
          return { http: 200, payload: { status: stv } };
        }

        const r = await ativar(admin, db, invoiceId, pay);
        console.log('verificar', pay.id, invoiceId, r);
        const st = r === 'ativado' || r === 'ja-paga' ? 'paid' : r;
        if (st === 'paid') await avisarPago(invoiceId, inv);
        guardar(invoiceId, { status: st, final: st === 'paid', checadoEm: Date.now() });
        return { http: 200, payload: { status: st } };
      }

      // Só o Pix é cancelado aqui; no checkout o cliente pode tentar de novo com outro cartão.
      if (inv.method !== 'checkout' && ['cancelled', 'rejected'].includes(pay.status)) {
        const novo = pay.status_detail === 'expired' ? 'expired' : 'cancelled';
        await iref.update({ status: novo });
        guardar(invoiceId, { status: novo, final: true, checadoEm: Date.now() });
        return { http: 200, payload: { status: novo } };
      }

      guardar(invoiceId, { status: pay.status, final: false, checadoEm: Date.now() });
      return { http: 200, payload: { status: pay.status } };
    })();

    EM_ANDAMENTO.set(invoiceId, tarefa);
    let resultado;
    try {
      resultado = await tarefa;
    } finally {
      EM_ANDAMENTO.delete(invoiceId);
    }

    return res.status(resultado.http).json(resultado.payload);
  } catch (e) {
    // cota do Firestore estourada (gRPC 8): avisa o front para esperar, em vez de insistir
    if (e.code === 8 || /RESOURCE_EXHAUSTED/.test(String(e.message))) {
      console.error('Cota do Firestore esgotada ao verificar', invoiceId);
      res.setHeader('Retry-After', '60');
      return res.status(503).json({ error: 'Sistema ocupado, tente novamente em instantes', retryAfter: 60 });
    }
    console.error('Erro ao verificar', invoiceId, e.status || '', JSON.stringify(e.data || e.message));
    if (e.status === 404) {
      return res.status(200).json({ status: 'pending', aviso: 'pagamento-nao-encontrado' });
    }
    return res.status(500).json({ error: 'Não consegui verificar agora' });
  }
};
