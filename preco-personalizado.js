// Cálculo do plano com dias personalizados — usar no servidor (rota /api/criar-pix).
// Repete exatamente a conta do site e valida tudo: o valor que vem do navegador NUNCA é usado.
//
// Uso na rota:
//   const { calcularPersonalizado } = require('./preco-personalizado');
//   // plan = item de config/plans (com .periods), tier = 'p99' | 'p100', days = req.body.days
//   const r = calcularPersonalizado(plan, tier, req.body.days);   // lança Error se for inválido
//   // r.valor  -> valor em reais a cobrar (crie o Pix com ESTE valor)
//   // r.dias   -> dias a liberar quando o pagamento for aprovado
//   // r.label  -> texto da fatura, ex.: "30 dias"

const TAXA_PIX = 0.0099;   // Mercado Pago: Pix com recebimento na hora
const MARGEM = 0.0005;     // lucro extra
const MAX_DIAS = 365;

const comTaxa = v => Math.ceil(v / (1 - TAXA_PIX - MARGEM) * 100 - 1e-6) / 100;

function precoDias(plan, tier, dias) {
  const pts = plan.periods
    .filter(x => typeof x.days === 'number')
    .map(x => [x.days, Number(x[tier])])
    .sort((a, b) => a[0] - b[0]);
  if (!pts.length || pts.some(p => !(p[1] > 0))) throw new Error('Plano sem tabela de preços válida.');
  let v;
  if (pts.length < 2) v = pts[0][1] * dias / pts[0][0];
  else if (dias <= pts[0][0]) v = pts[0][1];
  else {
    const i = pts.findIndex(x => x[0] >= dias);
    const [x0, y0] = i < 0 ? pts[pts.length - 2] : pts[i - 1];
    const [x1, y1] = i < 0 ? pts[pts.length - 1] : pts[i];
    v = y0 + (dias - x0) * (y1 - y0) / (x1 - x0);
  }
  const perm = plan.periods.find(x => x.days === 'perm');
  const total = comTaxa(v);
  return { total, perm: !!perm && total >= Number(perm[tier]) };
}

function maxDiasPersonalizado(plan, tier) {
  let m = 1;
  for (let d = 1; d <= MAX_DIAS; d++) { if (precoDias(plan, tier, d).perm) break; m = d; }
  return m;
}

function calcularPersonalizado(plan, tier, days) {
  if (tier !== 'p99' && tier !== 'p100') throw new Error('Tamanho de grupo inválido.');
  const dias = Number(days);
  if (!Number.isInteger(dias) || dias < 1) throw new Error('Quantidade de dias inválida.');
  const max = maxDiasPersonalizado(plan, tier);
  if (dias > max) throw new Error(`O máximo no personalizado é ${max} dias. Para mais tempo, use o plano Permanente.`);
  const { total } = precoDias(plan, tier, dias);
  return { valor: total, dias, label: dias + (dias === 1 ? ' dia' : ' dias'), maxDias: max };
}

module.exports = { calcularPersonalizado, maxDiasPersonalizado, precoDias, comTaxa, MAX_DIAS };
