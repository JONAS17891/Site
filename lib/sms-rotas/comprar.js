const crypto = require('crypto');
const { erro, fb, agora, brl, espera, corpo, rota, uidDoLogin, precoCliente, kdefy, traduzir, mover, publico } = require('../sms');

const CODIGO = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_ABERTAS_POR_CLIENTE = 3; // ninguém ocupa todas as vagas da sua conta na Kdefy
const TENTATIVAS = 4;              // compra: no máx. 4 tentativas, esperando 2s, 4s, 6s (sempre com a mesma request_id)

// POST /api/sms/comprar  { country, service, precoEsperado? (em centavos) }
module.exports = rota('POST', async (req, res) => {
  const uid = await uidDoLogin(req);
  const b = corpo(req);
  const country = String(b.country || ''), service = String(b.service || '');
  if (!/^\d{1,6}$/.test(country) || !CODIGO.test(service)) throw erro(400, 'DADOS_INVALIDOS', 'País ou serviço inválido.');
  const { admin, db } = fb();

  const abertas = await db.collection('sms_activations').where('uid', '==', uid).where('status', '==', 'waiting').limit(MAX_ABERTAS_POR_CLIENTE).get();
  if (abertas.size >= MAX_ABERTAS_POR_CLIENTE) throw erro(429, 'LIMITE', 'Você já tem ' + MAX_ABERTAS_POR_CLIENTE + ' números aguardando SMS. Use ou cancele um deles.');

  // 1) preço atual direto da Kdefy: faixa mais barata que tem estoque (nunca confiamos no preço que veio do navegador)
  let custo;
  try {
    const o = await kdefy('/offers', { country, service });
    const faixas = (o.offers || []).filter(f => Number(f.available) >= 5 && Number(f.price_brl) > 0);
    if (!faixas.length) {
      console.error('comprar: sem faixas com estoque', country, service, JSON.stringify(o.offers || []).slice(0, 300));
      throw erro(409, 'SEM_ESTOQUE', 'Sem números disponíveis agora para este serviço. Tente mais tarde.');
    }
    custo = Math.min(...faixas.map(f => Number(f.price_brl)));
  } catch (e) { throw traduzir(e); }

  let preco = precoCliente(custo);
  if (b.precoEsperado != null && Number(b.precoEsperado) !== preco) {
    const esperado = Number(b.precoEsperado);
    const folga = Math.max(10, Math.round(esperado * 0.05)); // aceita alta de até 5% (mínimo 10 centavos)
    if (preco > esperado + folga)
      throw erro(409, 'PRECO_MUDOU', 'O preço mudou para R$ ' + brl(preco) + '. Confira e tente de novo.', { priceCents: preco });
    if (preco > esperado) preco = esperado; // pequena alta: você absorve e cobra o que o cliente viu
    // se o preço baixou, o cliente paga o menor
  }

  // 2) desconta o saldo e já cria o registro da compra (tudo ou nada)
  const id = crypto.randomUUID(); // também é a request_id: compra repetida nunca cobra em dobro
  const aref = db.collection('sms_activations').doc(id);
  const r = await mover({
    uid, delta: -preco, txId: 'compra_' + id, tipo: 'compra', ref: id,
    extra: t => t.set(aref, { uid, country, service, provider: 'kdefy', status: 'buying', priceCents: preco, costCents: Math.round(custo * 100), createdAt: agora() })
  });

  // 3) compra o número na Kdefy. max_price_brl = limite seguro dentro da margem e até +10% sobre o custo.
  let a = null, ultimo = null;
  const limite = Math.min(custo * 1.10, preco / 100).toFixed(2);
  for (let i = 1; i <= TENTATIVAS && !a; i++) {
    try {
      const x = await kdefy('/number/get', { country, service, max_price_brl: limite, request_id: id });
      if (!x.id || !x.phone) throw new Error('resposta da Kdefy sem id ou telefone');
      a = x;
    } catch (e) {
      ultimo = e;
      const retentavel = e.rede || e.status === 502 || e.code === 'requisicao_em_andamento';
      if (!retentavel || i === TENTATIVAS) break;
      await espera(2000 * i);
    }
  }
  if (!a) { // não conseguiu o número: devolve o saldo
    console.error('comprar: Kdefy recusou', country, service, 'custo', custo, ultimo && ultimo.code, ultimo && ultimo.message);
    await mover({ uid, delta: preco, txId: 'estorno_' + id, tipo: 'estorno', ref: id });
    await aref.update({ status: 'failed', failReason: String(ultimo && ultimo.code || '') });
    throw traduzir(ultimo);
  }

  const t0 = Date.now();
  const seg = (v, padrao) => (Number.isFinite(Number(v)) ? Number(v) : padrao);
  const dados = {
    mushId: String(a.id), // nome antigo do campo, agora guarda o ID da ativação na Kdefy
    phone: String(a.phone), status: 'waiting',
    realCostCents: Math.round(Number(a.price_brl) * 100),
    expiresAt: admin.firestore.Timestamp.fromMillis(t0 + seg(a.seconds_left, 1200) * 1000),
    cancelableAt: admin.firestore.Timestamp.fromMillis(t0 + seg(a.cancel_in_seconds, 120) * 1000)
  };
  await aref.update(dados);
  const d = (await aref.get()).data();
  return res.status(201).json({ data: { ...publico(id, d), saldo: brl(r.saldo) } });
});
