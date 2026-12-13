const crypto = require('crypto');
const { erro, fb, agora, brl, espera, corpo, rota, uidDoLogin, precoCliente, kdefy, traduzir, mover, publico, descontoDe } = require('../sms');

const CODIGO = /^[A-Za-z0-9_-]{1,32}$/;
const TIPOS = ['sms', 'voice', 'call'];
const MAX_ABERTAS_POR_CLIENTE = 3;
const SEM_ESTOQUE = ['sem_numeros_disponiveis', 'preco_abaixo_do_minimo', 'oferta_indisponivel'];

// POST /api/sms/comprar  { country, service, tipo?, precoEsperado? (centavos) }
module.exports = rota('POST', async (req, res) => {
  const uid = await uidDoLogin(req);
  const b = corpo(req);
  const country = String(b.country || ''), service = String(b.service || '');
  const tipo = TIPOS.includes(b.tipo) ? b.tipo : 'sms';
  if (!/^\d{1,6}$/.test(country) || !CODIGO.test(service)) throw erro(400, 'DADOS_INVALIDOS', 'País ou serviço inválido.');
  const { admin, db } = fb();

  const abertas = await db.collection('sms_activations').where('uid', '==', uid).where('status', '==', 'waiting').limit(MAX_ABERTAS_POR_CLIENTE).get();
  if (abertas.size >= MAX_ABERTAS_POR_CLIENTE) throw erro(429, 'LIMITE', 'Você já tem ' + MAX_ABERTAS_POR_CLIENTE + ' números aguardando código. Use ou cancele um deles.');

  // 1) preço atual direto da Kdefy, para o tipo escolhido: faixa mais barata com estoque de verdade (5+)
  let custo;
  try {
    const o = await kdefy('/offers', { country, service, type: tipo });
    const faixas = (o.offers || []).filter(f => Number(f.available) >= 5 && Number(f.price_brl) > 0);
    if (!faixas.length) {
      console.error('comprar: sem faixas com estoque', country, service, tipo);
      throw erro(409, 'SEM_ESTOQUE', 'Sem números disponíveis agora para este serviço. Tente mais tarde.');
    }
    custo = Math.min(...faixas.map(f => Number(f.price_brl)));
  } catch (e) { throw traduzir(e); }

  // Desconto de fidelidade: lido direto do banco (sem cache) e aplicado só sobre a margem.
  const pct = await descontoDe(uid, true);
  const preco = precoCliente(custo, pct);
  if (b.precoEsperado != null && Number(b.precoEsperado) !== preco)
    throw erro(409, 'PRECO_MUDOU', 'O preço mudou para R$ ' + brl(preco) + '. Confira e tente de novo.', { priceCents: preco });

  // 2) desconta o saldo e cria o registro da compra (tudo ou nada)
  const id = crypto.randomUUID();
  const aref = db.collection('sms_activations').doc(id);
  const r = await mover({
    uid, delta: -preco, txId: 'compra_' + id, tipo: 'compra', ref: id,
    extra: t => t.set(aref, { uid, country, service, type: tipo, provider: 'kdefy', status: 'buying', priceCents: preco, costCents: Math.round(custo * 100), discountPct: pct, createdAt: agora() })
  });

  // 3) compra na Kdefy. O max_price_brl pega a faixa MAIS CARA que couber nele, então começamos
  // no custo (faixa mais barata) e só subimos se ela acabou. Teto = nunca menos de ~10% de lucro.
  const teto = Math.max(custo, preco / 100 / 1.1);
  const degraus = [...new Set([custo, custo * 1.05, custo * 1.15, teto].map(v => Math.min(v, teto).toFixed(2)))];
  let a = null, ultimo = null;
  for (let k = 0; k < degraus.length && !a; k++) {
    const rid = id + '-' + (k + 1); // request_id próprio de cada degrau (outro limite = outra request_id)
    for (let i = 1; i <= 3 && !a; i++) {
      try {
        const x = await kdefy('/number/get', { country, service, type: tipo, max_price_brl: degraus[k], request_id: rid });
        if (!x.id || !x.phone) throw new Error('resposta da Kdefy sem id ou telefone');
        a = x;
      } catch (e) {
        ultimo = e;
        if (e.rede || e.status === 502 || e.code === 'requisicao_em_andamento') { await espera(2000 * i); continue; }
        break;
      }
    }
    if (!a && !(ultimo && SEM_ESTOQUE.includes(ultimo.code))) break; // erro que subir o limite não resolve
  }
  if (!a) {
    console.error('comprar: Kdefy recusou', country, service, tipo, 'custo', custo, 'degraus', degraus.join('/'), ultimo && ultimo.code, ultimo && ultimo.message);
    await mover({ uid, delta: preco, txId: 'estorno_' + id, tipo: 'estorno', ref: id });
    await aref.update({ status: 'failed', failReason: String(ultimo && ultimo.code || '') });
    throw traduzir(ultimo);
  }

  const t0 = Date.now();
  const seg = (v, padrao) => (Number.isFinite(Number(v)) ? Number(v) : padrao);
  await aref.update({
    mushId: String(a.id), // nome antigo do campo: guarda o ID da ativação na Kdefy
    phone: String(a.phone), status: 'waiting',
    realCostCents: Math.round(Number(a.price_brl) * 100),
    expiresAt: admin.firestore.Timestamp.fromMillis(t0 + seg(a.seconds_left, 1200) * 1000),
    cancelableAt: admin.firestore.Timestamp.fromMillis(t0 + seg(a.cancel_in_seconds, 120) * 1000)
  });
  const d = (await aref.get()).data();
  return res.status(201).json({ data: { ...publico(id, d), saldo: brl(r.saldo) } });
});
