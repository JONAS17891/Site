'use strict';
// Peças compartilhadas da seção /sms (MushSMS + saldo dos clientes).
const crypto = require('crypto');
const { getAdmin } = require('./firebase');

const BASE = 'https://app.mushsms.com/api/v1';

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
// preço da MushSMS (string "4.50") -> centavos que o CLIENTE paga (sempre arredonda pra cima)
function precoCliente(precoMush) {
  const cents = Math.round(Number(precoMush) * 100);
  return Math.ceil(cents * margem() - 1e-6);
}

// ---------- MushSMS ----------
async function mush(method, path, opt) {
  const { body, idemKey } = opt || {};
  const token = process.env.MUSHSMS_TOKEN;
  if (!token) throw new Error('MUSHSMS_TOKEN não definido');
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (idemKey) headers['Idempotency-Key'] = idemKey;
  let r;
  try {
    r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    const x = new Error('rede: ' + e.message); x.mush = true; x.rede = true; x.code = 'REDE'; throw x;
  }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    const er = (j && j.error) || {};
    const x = new Error(er.message || 'HTTP ' + r.status);
    x.mush = true; x.status = r.status; x.code = er.code || 'HTTP_' + r.status; x.details = er.details || {};
    throw x;
  }
  return j;
}

// Traduz erro da MushSMS para uma mensagem que o cliente pode ver.
function traduzir(e) {
  if (e && e.publico) return e;
  const c = e && e.code;
  if (c === 'NUMBER_UNAVAILABLE') return erro(409, 'SEM_ESTOQUE', 'Sem números disponíveis agora para este serviço. Tente mais tarde.');
  if (c === 'INVALID_COUNTRY' || c === 'INVALID_SERVICE') return erro(400, 'INDISPONIVEL', 'País ou serviço indisponível.');
  if (['INSUFFICIENT_BALANCE', 'UNAUTHENTICATED', 'TOKEN_EXPIRED', 'API_DISABLED'].includes(c)) {
    console.error('ALERTA MushSMS:', c, '- confira o saldo e o token na MushSMS');
    return erro(503, 'INDISPONIVEL', 'Serviço indisponível no momento. Tente mais tarde.');
  }
  if (['MAX_PENDING_REACHED', 'MAX_SERVICE_PENDING_REACHED', 'RATE_LIMITED'].includes(c))
    return erro(429, 'OCUPADO', 'Muitos pedidos no momento. Tente novamente em instantes.');
  console.error('Erro MushSMS:', c, e && e.message);
  return erro(502, 'FALHA', 'Não foi possível concluir agora. Tente novamente.');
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

// Atualiza a ativação no nosso banco conforme o que a MushSMS diz (m = { status, sms_code }).
// Cancelada/expirada -> devolve o saldo (uma vez só).
async function sincronizar(ref, d, m) {
  const { db } = fb();
  if (m.status === 'received') {
    await db.runTransaction(async t => {
      const s = await t.get(ref);
      if (!s.exists || s.data().status === 'received') return;
      t.update(ref, { status: 'received', code: String(m.sms_code || ''), receivedAt: agora(), checkedAt: agora() });
    });
  } else if (m.status === 'canceled' || m.status === 'expired') {
    await mover({ uid: d.uid, delta: d.priceCents, txId: 'estorno_' + ref.id, tipo: 'estorno', ref: ref.id });
    await ref.update({ status: m.status, checkedAt: agora() });
  } else {
    await ref.update({ checkedAt: agora() });
  }
}

// O que o site pode mostrar ao cliente (sem custo, sem margem).
function publico(id, d) {
  return {
    id, country: d.country, service: d.service, status: d.status,
    phone: d.phone || null, code: d.code || null, price: brl(d.priceCents),
    createdAt: ms(d.createdAt), expiresAt: ms(d.expiresAt), cancelableAt: ms(d.cancelableAt)
  };
}

// ---------- assinatura do webhook da MushSMS ----------
function assinaturaMushOk(raw, header, secret) {
  const p = {};
  String(header || '').split(',').forEach(x => { const i = x.indexOf('='); if (i > 0) p[x.slice(0, i).trim()] = x.slice(i + 1).trim(); });
  if (!p.t || !p.v1 || !secret) return false;
  if (Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false;
  const calc = crypto.createHmac('sha256', secret).update(p.t + '.').update(raw).digest('hex');
  const a = Buffer.from(calc), b = Buffer.from(p.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { erro, fb, agora, brl, ms, espera, corpo, rota, uidDoLogin, precoCliente, mush, traduzir, mover, creditarRecarga, sincronizar, publico, assinaturaMushOk };
