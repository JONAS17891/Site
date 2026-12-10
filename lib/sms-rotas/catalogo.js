const { rota, uidDoLogin, kdefy, traduzir, precoCliente, brl } = require('../sms');

const cache = new Map(); // guarda por 60s para não gastar o limite da Kdefy (120 requisições/min na conta)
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
      const lista = await cacheado('paises', async () => (await kdefy('/countries')).countries || []);
      return res.json({
        data: lista.map(c => ({ id: c.id, code: String(c.id), name: c.name, dial_code: c.dial_code }))
      });
    }
    if (!/^\d{1,6}$/.test(country)) return res.status(400).json({ error: { code: 'DADOS_INVALIDOS', message: 'País inválido.' } });
    const lista = await cacheado('servicos:' + country, async () => (await kdefy('/services', { country })).services || []);
    return res.json({
      data: lista
        .filter(s => s.from_price_brl != null && Number(s.from_price_brl) > 0)
        .map(s => ({
          code: s.code, name: s.name, count: s.available,
          priceCents: precoCliente(s.from_price_brl), price: brl(precoCliente(s.from_price_brl))
        }))
    });
  } catch (e) { throw traduzir(e); }
});
