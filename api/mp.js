// Cliente mínimo da API do Mercado Pago. O token vem SEMPRE da variável de ambiente.
async function mpFetch(path, { method = 'GET', headers = {}, body } = {}) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) throw new Error('Variável MP_ACCESS_TOKEN ausente');
  const r = await fetch('https://api.mercadopago.com' + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const txt = await r.text();
  let data;
  try { data = JSON.parse(txt); } catch (e) { data = { raw: txt }; }
  if (!r.ok) {
    const err = new Error(`Mercado Pago respondeu ${r.status}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

module.exports = { mpFetch };
