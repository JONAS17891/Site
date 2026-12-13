const { rota, uidDoLogin, corpo, erro, afiliadoPainel, vincularAfiliado, sacarAfiliado } = require('../sms');

// GET  /api/sms/afiliados                                    -> painel (código, ganhos, indicados, extrato, saques)
// POST /api/sms/afiliados { action:'vincular', code }        -> liga a conta ao afiliado do link (uma vez só)
// POST /api/sms/afiliados { action:'sacar', tipo:'saldo'|'pix', chavePix? } -> saca tudo que está disponível
const painel = rota('GET', async (req, res) => {
  const uid = await uidDoLogin(req);
  res.json({ data: await afiliadoPainel(uid) });
});

const acao = rota('POST', async (req, res) => {
  const uid = await uidDoLogin(req);
  const b = corpo(req);
  if (b.action === 'vincular') return res.json({ data: await vincularAfiliado(uid, b.code) });
  if (b.action === 'sacar') return res.json({ data: { valorCents: await sacarAfiliado(uid, b.tipo, b.chavePix) } });
  throw erro(400, 'DADOS_INVALIDOS', 'Ação inválida.');
});

module.exports = (req, res) => (req.method === 'POST' ? acao(req, res) : painel(req, res));
