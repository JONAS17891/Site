'use strict';
const crypto = require('crypto');
// Peças compartilhadas da seção /sms (Kdefy SMS + saldo dos clientes + fidelidade + afiliados).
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

// ---------- fidelidade ----------
// Para mudar metas ou descontos, mexa só aqui. Valores em centavos.
const NIVEIS = [
  { n: 0, metaCents: 0,      pct: 0 },
  { n: 1, metaCents: 5000,   pct: 5 },
  { n: 2, metaCents: 20000,  pct: 8 },
  { n: 3, metaCents: 50000,  pct: 12 },
  { n: 4, metaCents: 120000, pct: 15 }
];
// Quem soma esse total de recargas (histórico, nunca zera) trava neste nível como mínimo.
const PERMANENTE = { totalCents: 500000, nivel: 2 };

// Reinício: toda segunda às 13:00 no horário de Brasília (UTC-3, o Brasil não tem horário de verão desde 2019).
const FUSO_MS = 3 * 3600e3, RESET_H = 13;

// Instante (ms) em que a semana atual começou (a última segunda 13:00 de Brasília).
function inicioSemana(now) {
  const w = new Date((now || Date.now()) - FUSO_MS - RESET_H * 3600e3); // desloca para a segunda virar 00:00
  const dow = (w.getUTCDay() + 6) % 7;                                    // segunda = 0
  const segunda = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() - dow);
  return segunda + RESET_H * 3600e3 + FUSO_MS;
}

// w = documento wallets/{uid} (ou {}). Calcula nível, desconto e o que falta.
function estadoFidelidade(w, now) {
  w = w || {};
  const t = now || Date.now(), inicio = inicioSemana(t);
  const semanaCents = Number(w.loyWeekStart) === inicio ? (Number(w.loyWeekCents) || 0) : 0; // semana antiga não conta
  const totalCents = Number(w.loyTotalCents) || 0;

  let nivelSemana = 0;
  for (const x of NIVEIS) if (semanaCents >= x.metaCents) nivelSemana = x.n;
  const permAtivo = totalCents >= PERMANENTE.totalCents;
  const nivel = Math.max(nivelSemana, permAtivo ? PERMANENTE.nivel : 0);
  const atual = NIVEIS.find(x => x.n === nivel);
  const prox = NIVEIS.find(x => x.n === nivel + 1) || null;
  const pnivel = NIVEIS.find(x => x.n === PERMANENTE.nivel);

  return {
    nivel, pct: atual.pct, semanaCents, totalCents,
    reinicio: inicio + 7 * 864e5,
    niveis: NIVEIS,
    proximo: prox ? { n: prox.n, pct: prox.pct, metaCents: prox.metaCents, faltaCents: Math.max(0, prox.metaCents - semanaCents) } : null,
    permanente: {
      ativo: permAtivo, nivel: PERMANENTE.nivel, pct: pnivel.pct,
      metaCents: PERMANENTE.totalCents, faltaCents: Math.max(0, PERMANENTE.totalCents - totalCents)
    }
  };
}

// Desconto (%) do cliente. Cache curto para o catálogo não ler o Firestore a cada clique.
// Na hora de comprar use fresh = true (sempre lê do banco).
const descCache = new Map();
async function descontoDe(uid, fresh) {
  const c = descCache.get(uid);
  if (!fresh && c && Date.now() - c.t < 5000) return c.pct;
  const s = await fb().db.collection('wallets').doc(uid).get();
  const pct = estadoFidelidade(s.exists ? s.data() : {}).pct;
  if (descCache.size > 1000) descCache.clear();
  descCache.set(uid, { t: Date.now(), pct });
  return pct;
}

// ---------- preço ----------
function margem() {
  const m = Number(process.env.SMS_MARGEM);
  if (!Number.isFinite(m) || m < 1) throw new Error('SMS_MARGEM não definida ou menor que 1 (ex: 1.3 = 30% de lucro)');
  return m;
}
// preço da Kdefy (number em reais, ex: 8.4) -> centavos que o CLIENTE paga (sempre arredonda pra cima).
// pct = desconto de fidelidade em %. Ele reduz SÓ a margem; o preço nunca fica abaixo do custo.
function precoCliente(precoKdefy, pct) {
  const custo = Math.round(Number(precoKdefy) * 100);
  const d = Math.min(100, Math.max(0, Number(pct) || 0));
  if (!d) return Math.ceil(custo * margem() - 1e-6);
  const comDesconto = Math.ceil(custo * (1 + (margem() - 1) * (1 - d / 100)) - 1e-6);
  return Math.max(custo, comDesconto);
}

// ---------- Kdefy ----------
async function kdefy(path, params) {
  const PROXY = process.env.KDEFY_PROXY_URL;
  const key = process.env.KDEFY_API_KEY;
  if (!PROXY && !key) throw new Error('KDEFY_API_KEY não definido');
  const qs = new URLSearchParams(params || {}).toString();
  let r;
  try {
    r = await fetch((PROXY || BASE) + path + (qs ? '?' + qs : ''), {
      method: 'GET',
      headers: PROXY
        ? { 'X-Proxy-Secret': process.env.KDEFY_PROXY_SECRET, Accept: 'application/json' }
        : { 'X-API-Key': key, Accept: 'application/json' },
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
// extra(t, carteira) roda dentro da mesma transação e recebe os dados da carteira (só pode gravar).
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
    if (extra) extra(t, wsnap.exists ? wsnap.data() : {});
    return { aplicado: true, saldo: novo };
  });
}

// Recarga paga no Mercado Pago -> soma no saldo E nos totais da fidelidade, na mesma transação
// (o recibo é o ID do pagamento, então aviso repetido não duplica nem o saldo nem a fidelidade).
async function creditarRecarga(pay, inv) {
  if (!inv || !inv.uid) throw new Error('fatura de saldo sem uid');
  const cents = Math.round(Number(pay.transaction_amount) * 100);
  if (!(cents > 0)) throw new Error('valor de recarga inválido');
  const uid = String(inv.uid);
  const wref = fb().db.collection('wallets').doc(uid);
  const r = await mover({
    uid, delta: cents, txId: 'recarga_' + pay.id, tipo: 'recarga', ref: String(pay.id),
    extra: (t, w) => {
      const inicio = inicioSemana();
      const semana = (Number(w.loyWeekStart) === inicio ? (Number(w.loyWeekCents) || 0) : 0) + cents;
      t.set(wref, { loyWeekStart: inicio, loyWeekCents: semana, loyTotalCents: (Number(w.loyTotalCents) || 0) + cents }, { merge: true });
    }
  });
  descCache.delete(uid); // o desconto novo vale já na próxima consulta
  return r;
}

// ---------- afiliados ----------
// Para mudar as regras, mexa só aqui. Valores em centavos. Uma conta específica pode ter % própria:
// no Firestore, affiliates/{uid}.pct = 8 (por exemplo).
const AFILIADO = {
  pct: 5,             // % do que o indicado pagou na compra
  tetoLucroPct: 50,   // a comissão nunca passa de 50% do lucro daquela venda
  carenciaDias: 3,    // dias até a comissão ficar disponível
  minSaldoCents: 100, // mínimo para converter em saldo de números (R$ 1,00)
  minPixCents: 1000   // mínimo para pedir saque em Pix (R$ 10,00)
};
const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I para não confundir
const novoCodigo = () => Array.from(crypto.randomBytes(7), x => ALFA[x % ALFA.length]).join('');

// Garante que a pessoa tem conta de afiliado e código. Cria na primeira vez.
async function garantirAfiliado(uid) {
  const { db } = fb();
  const aref = db.collection('affiliates').doc(uid);
  const s = await aref.get();
  if (s.exists && s.data().code) return s.data();
  for (let i = 0; i < 8; i++) {
    const code = novoCodigo();
    const cref = db.collection('affiliate_codes').doc(code);
    try {
      await db.runTransaction(async t => {
        const c = await t.get(cref);
        const a = await t.get(aref);
        if (c.exists) throw new Error('CODIGO_EM_USO');
        if (a.exists && a.data().code) return;
        t.set(cref, { uid, createdAt: agora() });
        t.set(aref, { code, createdAt: agora(), pendingCents: 0, availableCents: 0, totalCents: 0, withdrawnCents: 0 }, { merge: true });
      });
      break;
    } catch (e) { if (e.message !== 'CODIGO_EM_USO') throw e; }
  }
  const f = await aref.get();
  if (!f.exists || !f.data().code) throw erro(503, 'ERRO', 'Não consegui criar seu código agora. Tente de novo.');
  return f.data();
}

// Liga quem chegou pelo link ao afiliado. Vale uma vez só e para sempre (vale o primeiro link).
// Só aceita contas que ainda não recarregaram, para não "roubar" cliente antigo.
async function vincularAfiliado(uid, codeRaw) {
  const code = String(codeRaw || '').toUpperCase().trim();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) throw erro(400, 'CODIGO_INVALIDO', 'Código de afiliado inválido.');
  const { db } = fb();
  const rref = db.collection('referrals').doc(uid);
  if ((await rref.get()).exists) return { vinculado: true, ja: true };
  const c = await db.collection('affiliate_codes').doc(code).get();
  if (!c.exists) throw erro(404, 'CODIGO_INVALIDO', 'Código de afiliado não encontrado.');
  const affUid = c.data().uid;
  if (affUid === uid) throw erro(400, 'AUTO_INDICACAO', 'Você não pode usar o seu próprio link.');
  if ((await db.collection('wallets').doc(uid).get()).exists) throw erro(409, 'JA_CLIENTE', 'Este link só vale para quem ainda não fez recargas.');
  let nome = 'Usuário';
  try { const u = await getAdmin().auth().getUser(uid); nome = String(u.displayName || '').split(' ')[0] || nome; } catch (e) {}
  try { await rref.create({ affiliateUid: affUid, code, name: nome.slice(0, 30), createdAt: agora(), purchases: 0, commissionCents: 0 }); } catch (e) { /* alguém vinculou ao mesmo tempo: vale o primeiro */ }
  return { vinculado: true };
}

// Chamada quando um número RECEBEU o código (é a única hora em que a venda é "de verdade").
// Se o cliente veio de um afiliado, gera a comissão (pendente até passar a carência). O recibo é o id da ativação.
async function comissionar(id, d) {
  const { admin, db } = fb();
  const rref = db.collection('referrals').doc(String(d.uid));
  const rs = await rref.get();
  if (!rs.exists) return;
  const affUid = rs.data().affiliateUid;
  const price = Number(d.priceCents) || 0;
  const custo = Number(d.realCostCents) || Number(d.costCents) || 0;
  if (!(price > 0) || !(custo > 0)) return; // sem custo conhecido não dá para calcular o teto
  const aref = db.collection('affiliates').doc(affUid);
  const tref = db.collection('affiliate_tx').doc('afcom_' + id);
  const inc = n => admin.firestore.FieldValue.increment(n);
  await db.runTransaction(async t => {
    const ts = await t.get(tref);
    const as = await t.get(aref);
    if (ts.exists || !as.exists) return;
    const pctConta = Number(as.data().pct);
    const pct = pctConta > 0 ? pctConta : AFILIADO.pct;
    const lucro = Math.max(0, price - custo);
    const val = Math.min(Math.floor(price * pct / 100), Math.floor(lucro * AFILIADO.tetoLucroPct / 100));
    if (!(val > 0)) return;
    t.set(tref, {
      affiliateUid: affUid, refereeUid: String(d.uid), activationId: id, amountCents: val, priceCents: price, profitCents: lucro,
      status: 'pending', releaseAt: Date.now() + AFILIADO.carenciaDias * 864e5, createdAt: agora()
    });
    t.set(aref, { pendingCents: inc(val), totalCents: inc(val) }, { merge: true });
    t.set(rref, { purchases: inc(1), commissionCents: inc(val) }, { merge: true });
  });
}

// Passa para "disponível" as comissões cuja carência já acabou. Roda quando o afiliado abre o painel ou saca.
async function liberarComissoes(uid) {
  const { db } = fb();
  const q = await db.collection('affiliate_tx').where('affiliateUid', '==', uid).where('status', '==', 'pending').limit(200).get();
  const agoraMs = Date.now();
  const due = q.docs.filter(x => Number(x.data().releaseAt) <= agoraMs).slice(0, 100);
  if (!due.length) return;
  const aref = db.collection('affiliates').doc(uid);
  await db.runTransaction(async t => {
    const as = await t.get(aref);
    const snaps = [];
    for (const x of due) snaps.push(await t.get(x.ref));
    let soma = 0;
    for (const s of snaps) {
      if (s.exists && s.data().status === 'pending') { soma += Number(s.data().amountCents) || 0; t.update(s.ref, { status: 'available', releasedAt: agora() }); }
    }
    if (!soma) return;
    const a = as.exists ? as.data() : {};
    t.set(aref, { pendingCents: Math.max(0, (a.pendingCents || 0) - soma), availableCents: (a.availableCents || 0) + soma }, { merge: true });
  });
}

// Saque: tira TUDO que está disponível. 'saldo' = vira saldo de números na hora; 'pix' = vira um pedido para você pagar à mão.
async function sacarAfiliado(uid, tipo, chavePix) {
  if (tipo !== 'saldo' && tipo !== 'pix') throw erro(400, 'DADOS_INVALIDOS', 'Escolha como receber.');
  const chave = String(chavePix || '').trim();
  if (tipo === 'pix' && (chave.length < 5 || chave.length > 100)) throw erro(400, 'DADOS_INVALIDOS', 'Informe uma chave Pix válida.');
  await garantirAfiliado(uid);
  await liberarComissoes(uid);
  const { admin, db } = fb();
  const aref = db.collection('affiliates').doc(uid);
  const pid = crypto.randomUUID();
  const pref = db.collection('affiliate_payouts').doc(pid);
  const min = tipo === 'saldo' ? AFILIADO.minSaldoCents : AFILIADO.minPixCents;
  const val = await db.runTransaction(async t => {
    const as = await t.get(aref);
    const a = as.exists ? as.data() : {};
    const v = Number(a.availableCents) || 0;
    if (v < min) throw erro(400, 'MINIMO', 'O mínimo para ' + (tipo === 'saldo' ? 'converter em saldo' : 'sacar no Pix') + ' é R$ ' + brl(min) + '. Disponível agora: R$ ' + brl(v) + '.');
    t.set(aref, { availableCents: 0, withdrawnCents: (a.withdrawnCents || 0) + v }, { merge: true });
    t.set(pref, { uid, type: tipo, amountCents: v, status: tipo === 'saldo' ? 'processing' : 'pending', pixKey: tipo === 'pix' ? chave : '', createdAt: agora() });
    return v;
  });
  if (tipo === 'saldo') {
    try {
      await mover({ uid, delta: val, txId: 'afsaque_' + pid, tipo: 'afiliado', ref: pid });
      await pref.update({ status: 'done' });
    } catch (e) { // não conseguiu creditar: devolve para o disponível
      const inc = n => admin.firestore.FieldValue.increment(n);
      await aref.set({ availableCents: inc(val), withdrawnCents: inc(-val) }, { merge: true });
      await pref.update({ status: 'failed' });
      throw e;
    }
  }
  return val;
}

// Tudo que o painel do afiliado mostra.
async function afiliadoPainel(uid) {
  await garantirAfiliado(uid);
  await liberarComissoes(uid);
  const { db } = fb();
  const [as, rs, ts, ps] = await Promise.all([
    db.collection('affiliates').doc(uid).get(),
    db.collection('referrals').where('affiliateUid', '==', uid).limit(100).get(),
    db.collection('affiliate_tx').where('affiliateUid', '==', uid).limit(100).get(),
    db.collection('affiliate_payouts').where('uid', '==', uid).limit(50).get()
  ]);
  const a = as.data();
  const novo = (x, y) => (ms(y.createdAt) || 0) - (ms(x.createdAt) || 0);
  return {
    code: a.code,
    pct: Number(a.pct) > 0 ? Number(a.pct) : AFILIADO.pct,
    carenciaDias: AFILIADO.carenciaDias,
    minSaldoCents: AFILIADO.minSaldoCents,
    minPixCents: AFILIADO.minPixCents,
    pendenteCents: a.pendingCents || 0,
    disponivelCents: a.availableCents || 0,
    totalCents: a.totalCents || 0,
    sacadoCents: a.withdrawnCents || 0,
    indicados: rs.docs.map(d => d.data()).sort(novo).map(x => ({ nome: x.name || 'Usuário', desde: ms(x.createdAt), compras: x.purchases || 0, comissaoCents: x.commissionCents || 0 })),
    extrato: ts.docs.map(d => d.data()).sort(novo).slice(0, 30).map(x => ({ valorCents: x.amountCents, status: x.status, liberaEm: x.releaseAt, criadoEm: ms(x.createdAt) })),
    saques: ps.docs.map(d => d.data()).sort(novo).slice(0, 20).map(x => ({ tipo: x.type, valorCents: x.amountCents, status: x.status, criadoEm: ms(x.createdAt) }))
  };
}

// Atualiza a ativação no nosso banco conforme o que a Kdefy diz (m = { status, sms_code }, veja normalizar).
// Cancelada/expirada -> devolve o saldo do cliente (uma vez só). O estorno NÃO mexe na fidelidade.
async function sincronizar(ref, d, m) {
  const { db } = fb();
  if (m.status === 'received') {
    const mudou = await db.runTransaction(async t => {
      const s = await t.get(ref);
      if (!s.exists || s.data().status === 'received') return false;
      t.update(ref, { status: 'received', code: String(m.sms_code || ''), receivedAt: agora(), checkedAt: agora() });
      return true;
    });
    // Cliente indicado por um afiliado: gera a comissão (só na primeira vez que o código chega).
    if (mudou) { try { await comissionar(ref.id, d); } catch (e) { console.error('comissão falhou', ref.id, e.message); } }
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
    id, country: d.country, service: d.service, tipo: d.type || 'sms', status: d.status,
    phone: d.phone || null, code: d.code || null, price: brl(d.priceCents),
    createdAt: ms(d.createdAt), expiresAt: ms(d.expiresAt), cancelableAt: ms(d.cancelableAt)
  };
}

module.exports = {
  erro, fb, agora, brl, ms, espera, corpo, rota, uidDoLogin, precoCliente, kdefy, traduzir, ehKdefy, consultar, normalizar,
  mover, creditarRecarga, sincronizar, publico,
  NIVEIS, PERMANENTE, inicioSemana, estadoFidelidade, descontoDe,
  AFILIADO, afiliadoPainel, vincularAfiliado, sacarAfiliado, comissionar, liberarComissoes
};
