const { getAdmin } = require('../lib/firebase');
const { getPlans } = require('../lib/planos');
const { mpFetch } = require('../lib/mp');
const { PACOTES } = require('../lib/creditos');

const EXPIRA_MIN = Number(process.env.PIX_EXPIRA_MIN) || 120;

// data no formato que o Mercado Pago aceita (fuso -03:00)
function mpDate(ms) {
  return new Date(ms - 3 * 3600e3).toISOString().replace('Z', '-03:00');
}

const publico = (id, inv) => ({
  id, kind: inv.kind || 'plan', amount: inv.amount, planTitle: inv.planTitle, periodLabel: inv.periodLabel,
  qr: inv.qr, qrBase64: inv.qrBase64, ticketUrl: inv.ticketUrl || '', expiresAt: inv.expiresAt
});

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  let admin, db;
  try { admin = getAdmin(); db = admin.firestore(); }
  catch (e) { console.error(e); return res.status(500).json({ error: 'Servidor mal configurado' }); }

  // 1) quem está comprando (token do login Google do Firebase)
  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return res.status(401).json({ error: 'Faça login para continuar' });
  let user;
  try { user = await admin.auth().verifyIdToken(m[1]); }
  catch (e) { return res.status(401).json({ error: 'Sessão inválida. Entre de novo.' }); }
  if (!user.email) return res.status(400).json({ error: 'Sua conta Google não tem e-mail' });

  // 2) o que ele escolheu (só índices; o preço é calculado aqui)
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const kind = body?.kind;
  const saldo = kind === 'saldo';       // recarga de saldo da seção /sms
  const creditos = kind === 'creditos'; // pacote de requisições da API
  const especial = saldo || creditos;
  let planIndex, periodIndex, tier, plan, period, amount, pk;
  if (creditos) {
    const pid = String(body?.pacote);
    pk = Object.prototype.hasOwnProperty.call(PACOTES, pid) ? PACOTES[pid] : null; // o preço vem do servidor, nunca do navegador
    if (!pk) return res.status(400).json({ error: 'Pacote inexistente' });
    amount = pk.preco;
    plan = { title: 'API · ' + pk.nome }; period = { label: pk.requisicoes + ' requisições' };
  } else if (saldo) {
    amount = Math.round(Number(body?.amount) * 100) / 100;
    if (!(amount >= 1 && amount <= 1000)) return res.status(400).json({ error: 'Informe um valor entre R$ 1,00 e R$ 1.000,00' });
    plan = { title: 'Recarga de saldo' }; period = { label: 'Pix' };
  } else {
    planIndex = Number(body?.planIndex); periodIndex = Number(body?.periodIndex); tier = body?.tier;
    if (!Number.isInteger(planIndex) || !Number.isInteger(periodIndex) || !['p99', 'p100'].includes(tier))
      return res.status(400).json({ error: 'Pedido inválido' });

    const plans = await getPlans(db);
    plan = plans[planIndex]; period = plan?.periods?.[periodIndex];
    amount = Math.round(Number(period?.[tier]) * 100) / 100;
    if (!plan || !period || !(amount > 0)) return res.status(400).json({ error: 'Plano ou período inexistente' });
  }

  try {
    // 3) se já existe um Pix igual ainda válido, devolve o mesmo (evita fatura duplicada)
    const mine = await db.collection('invoices').where('uid', '==', user.uid).get();
    const now = Date.now();
    const reuse = mine.docs.find(d => {
      const x = d.data();
      if (especial) return x.kind === kind && (!creditos || x.pacote === pk.id) && x.status === 'pending' && x.qr && x.amount === amount && x.expiresAt > now + 60e3;
      return !x.kind && x.status === 'pending' && x.qr && x.planIndex === planIndex && x.periodIndex === periodIndex &&
        x.tier === tier && x.amount === amount && x.expiresAt > now + 60e3;
    });
    if (reuse) return res.status(200).json(publico(reuse.id, reuse.data()));

    // 4) cria a fatura, depois o pagamento Pix no Mercado Pago
    const ref = db.collection('invoices').doc();
    const expiresAt = now + EXPIRA_MIN * 60e3;
    const inv = creditos ? {
      uid: user.uid, email: user.email, kind: 'creditos', pacote: pk.id, requisicoes: pk.requisicoes, amount,
      planTitle: plan.title, planLabel: 'API', vip: false,
      periodLabel: period.label, status: 'pending', expiresAt,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    } : saldo ? {
      uid: user.uid, email: user.email, kind: 'saldo', amount,
      planTitle: 'Recarga de saldo', planLabel: 'Saldo', vip: false,
      periodLabel: 'Pix', status: 'pending', expiresAt,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    } : {
      uid: user.uid, email: user.email, planIndex, periodIndex, tier, amount,
      planTitle: plan.title, planLabel: plan.badge || plan.title, vip: plan.vip === true,
      periodLabel: period.label, days: period.days, status: 'pending', expiresAt,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    };
    await ref.set(inv);

    let pay;
    try {
      const base = process.env.PUBLIC_URL || `https://${req.headers.host}`;
      pay = await mpFetch('/v1/payments', {
        method: 'POST',
        headers: { 'X-Idempotency-Key': ref.id },
        body: {
          transaction_amount: amount,
          description: creditos ? `API Sashiro - ${pk.requisicoes} requisições` : saldo ? 'Recarga de saldo - Sashiro SMS' : `${plan.title} - ${period.label}`,
          payment_method_id: 'pix',
          payer: { email: user.email },
          external_reference: ref.id,
          notification_url: `${base.replace(/\/$/, '')}/api/webhook`,
          date_of_expiration: mpDate(expiresAt)
        }
      });
    } catch (e) {
      console.error('Falha ao criar Pix', e.status, JSON.stringify(e.data || e.message));
      await ref.delete().catch(() => {});
      return res.status(502).json({ error: 'Não consegui gerar o Pix agora. Tente de novo em instantes.' });
    }

    const td = pay?.point_of_interaction?.transaction_data || {};
    if (!td.qr_code) {
      console.error('Resposta sem QR Code', JSON.stringify(pay));
      await ref.delete().catch(() => {});
      return res.status(502).json({ error: 'O Mercado Pago não devolveu o QR Code do Pix.' });
    }
    const extra = { paymentId: String(pay.id), qr: td.qr_code, qrBase64: td.qr_code_base64 || '', ticketUrl: td.ticket_url || '' };
    await ref.update(extra);
    return res.status(200).json(publico(ref.id, { ...inv, ...extra }));
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erro interno ao criar a fatura' });
  }
};