const crypto = require('crypto');
const { erro, fb, agora, brl, espera, corpo, rota, uidDoLogin, precoCliente, mush, traduzir, mover, publico } = require('../sms');

const CODIGO = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_ABERTAS_POR_CLIENTE = 3; // ninguém ocupa todas as vagas da sua conta na MushSMS

// POST /api/sms/comprar  { country, service, precoEsperado? (em centavos) }
module.exports = rota('POST', async (req, res) => {
  const uid = await uidDoLogin(req);
  const b = corpo(req);
  const country = String(b.country || ''), service = String(b.service || '');
  if (!CODIGO.test(country) || !CODIGO.test(service)) throw erro(400, 'DADOS_INVALIDOS', 'País ou serviço inválido.');
  const { admin, db } = fb();

  const abertas = await db.collection('sms_activations').where('uid', '==', uid).where('status', '==', 'waiting').limit(MAX_ABERTAS_POR_CLIENTE).get();
  if (abertas.size >= MAX_ABERTAS_POR_CLIENTE) throw erro(429, 'LIMITE', 'Você já tem ' + MAX_ABERTAS_POR_CLIENTE + ' números aguardando SMS. Use ou cancele um deles.');

  // 1) preço atual direto da MushSMS (nunca confiamos no preço que veio do navegador)
  let p;
  try { p = (await mush('GET', `/prices?country=${encodeURIComponent(country)}&service=${encodeURIComponent(service)}`)).data; }
  catch (e) { throw traduzir(e); }
  const custo = Number(p.price);
  const preco = precoCliente(p.price);
  if (b.precoEsperado != null && Number(b.precoEsperado) !== preco)
    throw erro(409, 'PRECO_MUDOU', 'O preço mudou para R$ ' + brl(preco) + '. Confira e tente de novo.', { priceCents: preco });

  // 2) desconta o saldo e já cria o registro da compra (tudo ou nada)
  const id = crypto.randomUUID(); // também é a Idempotency-Key: compra repetida nunca cobra em dobro
  const aref = db.collection('sms_activations').doc(id);
  const r = await mover({
    uid, delta: -preco, txId: 'compra_' + id, tipo: 'compra', ref: id,
    extra: t => t.set(aref, { uid, country, service, status: 'buying', priceCents: preco, costCents: Math.round(custo * 100), createdAt: agora() })
  });

  // 3) compra o número na MushSMS (tenta de novo 1x se for falha de rede/instabilidade, com a mesma chave)
  let a = null, ultimo = null;
  for (let i = 0; i < 2 && !a; i++) {
    try { a = (await mush('POST', '/activations', { idemKey: id, body: { country, service, max_price: custo } })).data; }
    catch (e) {
      ultimo = e;
      const retentavel = e.rede || e.status >= 500 || e.status === 429 || e.code === 'IDEMPOTENCY_IN_PROGRESS';
      if (!retentavel) break;
      await espera(1500);
    }
  }
  if (!a) { // não conseguiu o número: devolve o saldo
    await mover({ uid, delta: preco, txId: 'estorno_' + id, tipo: 'estorno', ref: id });
    await aref.update({ status: 'failed', failReason: String(ultimo && ultimo.code || '') });
    throw traduzir(ultimo);
  }

  const dados = {
    mushId: String(a.id), phone: String(a.phone_number), status: 'waiting',
    realCostCents: Math.round(Number(a.price) * 100),
    expiresAt: admin.firestore.Timestamp.fromDate(new Date(a.expires_at)),
    cancelableAt: admin.firestore.Timestamp.fromDate(new Date(a.cancelable_at))
  };
  await aref.update(dados);
  const d = (await aref.get()).data();
  return res.status(201).json({ data: { ...publico(id, d), saldo: brl(r.saldo) } });
});
