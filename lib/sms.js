'use strict';
// Peças compartilhadas da seção /sms (Kdefy SMS + saldo dos clientes).
const { getAdmin } = require('./firebase');

const BASE = 'https://kdefy-sms.com/api/v1';

// ---------- utilidades ----------
function erro(status, code, message, extra) {
  const e = new Error(message);
  e.publico = true; e.status = status; e.code = code; e.extra = extra || {};
  return e;
}
const fb = () => { const admin = getAdmin(); return { admin, db: admin.firestore() }; };
const agora = () => getAdmin().firestore.FieldValue.serverTimestamp();
const brl = cents => (Number(cents || 0) / 100).toFixed(2);
const ms = ts => (ts && ts.toMillis ? ts.toMillis() : null);
const espera = t => new Promise(r => setTimeout(r, t));

function corpo(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b || {};
}

// Envolve cada rota: confere o método, devolve erros em JSON e nunca vaza detalhes internos.
function rota(metodo, fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== metodo) return res.status(405).json({ error: { code: 'METODO', message: 'Método não permitido.' } });
    try { await fn(req, res); }
    catch (e) {
      if (e && e.publico) return res.status(e.status || 400).json({ error: { code: e.code, message: e.message, ...e.extra } });
      console.error('erro /sms', e && e.code || '', e && e.message);
      return res.status(500).json({ error: { code: 'ERRO', message: 'Algo deu errado. Tente de novo em instantes.' } });
    }
  };
}

// Descobre quem é o cliente pelo login do Firebase (o site manda o token no header Authorization).
async function uidDoLogin(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/i);
  if (!m) throw erro(401, 'NAO_LOGADO', 'Faça login para continuar.');
  try { return (await getAdmin().auth().verifyIdToken(m[1])).uid; }
  catch (e) { throw erro(401, 'NAO_LOGADO', 'Sua sessão expirou. Entre de novo.'); }
}

// ---------- preço ----------
function margem() {
  const m = Number(process.env.SMS_MARGEM);
  if (!Number.isFinite(m) || m < 1) throw new Error('SMS_MARGEM não definida ou menor que 1 (ex: 1.3 = 30% de lucro)');
  return m;
}
// preço da Kdefy (number em reais, ex: 8.4) -> centavos que o CLIENTE paga (sempre arredonda pra cima)
function precoCliente(precoKdefy) {
  const cents = Math.round(Number(precoKdefy) * 100);
  return Math.ceil(cents * margem() - 1e-6);
}

// ---------- Kdefy ----------
// Chama a API. Sempre GET (a Kdefy aceita). Decide por "error", nunca por "message".
// Erros ganham: kdefy=true, status (HTTP), code (campo "error"), retryIn (retry_in_seconds), rede=true se for falha de rede/timeout.
async function kdefy(path, params) {
  const key = process.env.KDEFY_API_KEY;
  if (!key) throw new Error('KDEFY_API_KEY não definido');
  const qs = new URLSearchParams(params || {}).toString();
  let r;
  try {
    r = await fetch(BASE + path + (qs ? '?' + qs : ''), {
      method: 'GET',
      headers: {
        'X-API-Key': key,
        Accept: 'application/json',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(20000)
    });
  } catch (e) {
    const x = new Error('rede: ' + e.message); x.kdefy = true; x.rede = true; x.code = 'REDE'; throw x;
  }
  const texto = await r.text();
  let j = null; try { j = JSON.parse(texto); } catch (e) {}
  if (!j || j.status !== 'success') {
    if (!j) console.error('Kdefy resposta não-JSON', r.status, texto.slice(0, 200));
    const x = new Error((j && j.message) || 'HTTP ' + r.status);
    x.kdefy = true; x.status = r.status; x.code = (j && j.error) || 'HTTP_' + r.status; x.retryIn = j && j.retry_in_seconds;
    throw x;
  }
  return j;
}

// Traduz erro da Kdefy para uma mensagem que o cliente pode ver.
function traduzir(e) {
  if (e && e.publico) return e;
  const c = e && e.code;
  if (c === 'sem_numeros_disponiveis' || c === 'oferta_indisponivel')
    return erro(409, 'SEM_ESTOQUE', 'Sem números disponíveis agora para este serviço. Tente mais tarde.');
  if (['pais_invalido', 'servico_invalido', 'operador_invalido', 'tipo_invalido'].includes(c))
    return erro(400, 'INDISPONIVEL', 'País ou serviço indisponível.');
  if (['saldo_insuficiente', 'token_nao_informado', 'token_invalido', 'conta_bloqueada', 'token_suspenso'].includes(c)) {
    console.error('ALERTA Kdefy:', c, '- confira o saldo e o token na Kdefy');
    return erro(503, 'INDISPONIVEL', 'Serviço indisponível no momento. Tente mais tarde.');
  }
  if (['limite_de_requisicoes', 'limite_de_numeros', 'requisicao_em_andamento'].includes(c))
    return erro(429, 'OCUPADO', 'Muitos pedidos no momento. Tente novamente em instantes.');
  if (c === 'preco_acima_do_maximo' || c === 'preco_abaixo_do_minimo')
    return erro(409, 'FALHA', 'O preço mudou. Tente novamente em instantes.');
  console.error('Erro Kdefy:', c, e && e.message);
  return erro(502, 'FALHA', 'Não foi possível concluir agora. Tente novamente.');
}

// Ativações feitas depois da migração guardam provider = 'kdefy'. As antigas (MushSMS) não.
const ehKdefy = d => !!d && d.provider === 'kdefy';

// Lista de ativações abertas da conta, compartilhada por 4s entre todos os clientes desta instância.
// Uma chamada só serve para todo mundo (o limite da Kdefy é 120 requisições/min na conta inteira).
let ativasCache = { t: 0, p: null };
function ativas() {
  if (ativasCache.p && Date.now() - ativasCache.t < 4000) return ativasCache.p;
  const p = kdefy('/activations', { state: 'active', limit: 100 })
    .then(r => new Map((r.activations || []).map(a => [String(a.id), a])));
  ativasCache = { t: Date.now(), p };
  p.catch(() => { if (ativasCache.p === p) ativasCache = { t: 0, p: null }; });
  return p;
}

// Estado atual de uma ativação (mesmos campos do /number/status).
// Tenta primeiro a lista compartilhada; se a ativação não estiver nela, consulta direto.
async function consultar(id) {
  try {
    const a = (await ativas()).get(String(id));
    if (a) return a;
  } catch (e) {
    if (e.code === 'limite_de_requisicoes') throw e;
  }
  return kdefy('/number/status', { id });
}

// Converte a resposta da Kdefy no formato que o resto do site usa: { status, sms_code }.
function normalizar(k) {
  const st = k && k.state;
  if (st === 'code_received' || (st === 'completed' && k.code)) return { status: 'received', sms_code: k.code };
  if (st === 'cancelled') return { status: 'canceled' };
  if (st === 'expired') return { status: 'expired' };
  return { status: 'waiting' };
}

// ---------- saldo dos clientes ----------
// Move dinheiro no saldo. txId é o "recibo": se já existe, não faz nada (nunca aplica duas vezes).
// delta > 0 = entrada, delta < 0 = saída (falha se não houver saldo).
async function mover({ uid, delta, txId, tipo, ref, extra }) {
  const { db } = fb();
  const wref = db.collection('wallets').doc(uid);
  const tref = db.collection('wallet_tx').doc(txId);
  return db.runTransaction(async t => {
    const tsnap = await t.get(tref);
    const wsnap = await t.get(wref);
    if (tsnap.exists) return { aplicado: false };
    const saldo = wsnap.exists ? (wsnap.data().balanceCents || 0) : 0;
    const novo = saldo + delta;
    if (novo < 0) throw erro(402, 'SALDO_INSUFICIENTE', 'Saldo insuficiente. Faça uma recarga.');
    t.set(wref, { balanceCents: novo, updatedAt: agora() }, { merge: true });
    t.set(tref, { uid, type: tipo, deltaCents: delta, balanceAfterCents: novo, ref: ref || '', createdAt: agora() });
    if (extra) extra(t);
    return { aplicado: true, saldo: novo };
  });
}

// Recarga paga no Mercado Pago -> soma no saldo (o recibo é o ID do pagamento, então aviso repetido não duplica).
async function creditarRecarga(pay, inv) {
  if (!inv || !inv.uid) throw new Error('fatura de saldo sem uid');
  const cents = Math.round(Number(pay.transaction_amount) * 100);
  if (!(cents > 0)) throw new Error('valor de recarga inválido');
  return mover({ uid: String(inv.uid), delta: cents, txId: 'recarga_' + pay.id, tipo: 'recarga', ref: String(pay.id) });
}

// Atualiza a ativação no nosso banco conforme o que a Kdefy diz (m = { status, sms_code }, veja normalizar).
// Cancelada/expirada -> devolve o saldo do cliente (uma vez só).
async function sincronizar(ref, d, m) {
  const { db } = fb();
  if (m.status === 'received') {
    const mudou = await db.runTransaction(async t => {
      const s = await t.get(ref);
      if (!s.exists || s.data().status === 'received') return false;
      t.update(ref, { status: 'received', code: String(m.sms_code || ''), receivedAt: agora(), checkedAt: agora() });
      return true;
    });
    // Código recebido: encerra a ativação na Kdefy (para de esperar códigos extras). Se falhar, não atrapalha o cliente.
    if (mudou && d.mushId) {
      try { await kdefy('/number/finish', { id: d.mushId }); }
      catch (e) { console.error('finish falhou', d.mushId, e.code || e.message); }
    }
  } else if (m.status === 'canceled' || m.status === 'expired') {
    await mover({ uid: d.uid, delta: d.priceCents, txId: 'estorno_' + ref.id, tipo: 'estorno', ref: ref.id });
    await ref.update({ status: m.status, checkedAt: agora() });
  }
  // status 'waiting': nada a gravar (evita escrita à toa no Firestore a cada consulta)
}

// O que o site pode mostrar ao cliente (sem custo, sem margem).
function publico(id, d) {
  return {
    id, country: d.country, service: d.service, status: d.status,
    phone: d.phone || null, code: d.code || null, price: brl(d.priceCents),
    createdAt: ms(d.createdAt), expiresAt: ms(d.expiresAt), cancelableAt: ms(d.cancelableAt)
  };
}

module.exports = { erro, fb, agora, brl, ms, espera, corpo, rota, uidDoLogin, precoCliente, kdefy, traduzir, ehKdefy, consultar, normalizar, mover, creditarRecarga, sincronizar, publico };
