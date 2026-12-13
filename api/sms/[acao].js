// Uma única função da Vercel atende todas as rotas /api/sms/* (menos o webhook, que fica no próprio arquivo).
// Assim a seção de SMS conta como só 2 funções no plano grátis (limite: 12).
const rotas = {
  catalogo:  require('../../lib/sms-rotas/catalogo'),
  comprar:   require('../../lib/sms-rotas/comprar'),
  status:    require('../../lib/sms-rotas/status'),
  cancelar:  require('../../lib/sms-rotas/cancelar'),
  minhas:    require('../../lib/sms-rotas/minhas'),
  limpar:    require('../../lib/sms-rotas/limpar'),
  afiliados: require('../../lib/sms-rotas/afiliados')
};

module.exports = (req, res) => {
  const nome = String(req.query.acao || '');
  const h = Object.prototype.hasOwnProperty.call(rotas, nome) ? rotas[nome] : null;
  if (!h) return res.status(404).json({ error: { code: 'NAO_ENCONTRADO', message: 'Rota não encontrada.' } });
  return h(req, res);
};
