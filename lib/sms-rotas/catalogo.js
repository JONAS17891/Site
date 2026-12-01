const { rota, uidDoLogin, mush, traduzir, precoCliente, brl } = require('../sms');

const cache = new Map(); // guarda por 60s para não gastar o limite da MushSMS
async function cacheado(chave, buscar) {
  const c = cache.get(chave);
  if (c && Date.now() - c.t < 60000) return c.v;
  const v = await buscar();
  cache.set(chave, { t: Date.now(), v });
  return v;
}

// GET /api/sms/catalogo            -> lista de países
// GET /api/sms/catalogo?country=73 -> serviços do país, com o preço que o CLIENTE paga
module.exports = rota('GET', async (req, res) => {
  await uidDoLogin(req);
  const country = String(req.query.country || '');
  try {
    if (!country) {
      const lista = await cacheado('paises', async () => (await mush('GET', '/countries')).data);
      return res.json({ data: lista });
    }
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(country)) return res.status(400).json({ error: { code: 'DADOS_INVALIDOS', message: 'País inválido.' } });
    const lista = await cacheado('servicos:' + country, async () => (await mush('GET', '/services?country=' + encodeURIComponent(country))).data);
    return res.json({
      data: lista.map(s => ({ code: s.code, name: s.name, count: s.count, priceCents: precoCliente(s.price), price: brl(precoCliente(s.price)) }))
    });
  } catch (e) { throw traduzir(e); }
});
