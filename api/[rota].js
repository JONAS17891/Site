// Uma única função da Vercel atende as rotas abaixo (limite do plano grátis: 12 funções).
// As URLs continuam iguais: /api/criar-pix, /api/verificar etc.
// Os webhooks ficam em arquivos próprios (api/webhook.js e api/sms/webhook.js).
// Rota nova: crie o arquivo em api/_rotas/ e adicione uma linha aqui.
const rotas = {
  'ajuda':         () => require('./_rotas/ajuda'),
  'avisar':        () => require('./_rotas/avisar'),
  'avisar-numero': () => require('./_rotas/avisar-numero'),
  'criar-pix':     () => require('./_rotas/criar-pix'),
  'expirar':       () => require('./_rotas/expirar'),
  'grupo-config':  () => require('./_rotas/grupo-config'),
  'grupos':        () => require('./_rotas/grupos'),
  'rank-sync':     () => require('./_rotas/rank-sync'),
  'support-ai':    () => require('./_rotas/support-ai'),
  'verificar':     () => require('./_rotas/verificar')
};

module.exports = (req, res) => {
  const nome = String(req.query.rota || '');
  if (!Object.prototype.hasOwnProperty.call(rotas, nome)) {
    return res.status(404).json({ error: 'Rota não encontrada.' });
  }
  // carrega só a rota chamada, como acontecia com os arquivos separados
  return rotas[nome]()(req, res);
};
