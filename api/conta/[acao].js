// Uma função só para /api/conta/minha e /api/conta/nova-chave (a Vercel grátis limita em 12 funções).
const { rota, uidDoLogin } = require('../../lib/sms');
const { PACOTES, contaDoUsuario, regenerarChave } = require('../../lib/creditos');

const pacotes = () => Object.values(PACOTES).map(p => ({ id: p.id, nome: p.nome, requisicoes: p.requisicoes, preco: p.preco.toFixed(2) }));

const rotas = {
  // GET -> a chave, o saldo de requisições e os pacotes à venda (cria a conta na primeira vez)
  minha: rota('GET', async (req, res) => {
    const uid = await uidDoLogin(req);
    const c = await contaDoUsuario(uid);
    res.json({ data: { apikey: c.apikey, requisicoes: c.requisicoes, pacotes: pacotes() } });
  }),
  // POST -> gera uma chave nova (a antiga morre na hora)
  'nova-chave': rota('POST', async (req, res) => {
    const uid = await uidDoLogin(req);
    res.json({ data: { apikey: await regenerarChave(uid) } });
  })
};

module.exports = (req, res) => {
  const nome = String(req.query.acao || '');
  const h = Object.prototype.hasOwnProperty.call(rotas, nome) ? rotas[nome] : null;
  if (!h) return res.status(404).json({ error: { code: 'NAO_ENCONTRADO', message: 'Rota não encontrada.' } });
  return h(req, res);
};
