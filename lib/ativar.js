const { slotsValidos } = require('./planos');

const DAY = 86400000;
const BLOCKED_STATUSES = new Set([
  'paid',
  'amount_mismatch',
  'refunded',
  'cancelled',
  'chargeback',
]);

function isValidPositiveNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function parseDays(days) {
  if (days === 'perm') return { perm: true, numDays: null };
  const n = Number(days);
  if (!Number.isInteger(n) || n <= 0 || n > 36500) {
    return { invalid: true };
  }
  return { perm: false, numDays: n };
}

function sanitizeText(val, maxLen = 120) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

// Marca a fatura como paga e entrega o que foi comprado (plano ou apoio).
// Usada pelo webhook e pela verificação do painel. É segura para rodar mais de uma vez.
//
// Plano: cada fatura paga vira um "slot" (1 grupo) em users/{uid}.slots, com vencimento
// próprio. Um segundo pagamento NÃO sobrescreve nem estende o primeiro.
// O VIP do plano (botVip) vale só dentro do slot. O VIP de perfil (vip / vipUntil)
// não é mais alterado aqui (quem cuida dele é o lib/vip.js).
async function ativar(admin, db, invoiceId, pay) {
  if (!admin || !db) throw new Error('admin e db sao obrigatorios');
  if (!invoiceId || typeof invoiceId !== 'string') return 'fatura-invalida';
  if (!pay || typeof pay !== 'object' || pay.id === undefined || pay.id === null) {
    return 'pagamento-invalido';
  }

  const payIdStr = String(pay.id).trim();
  if (!payIdStr) return 'pagamento-invalido';

  const FV = admin.firestore.FieldValue;

  return db.runTransaction(async (t) => {
    // ---- 1. Leituras (Firestore exige ler tudo antes de escrever) ----
    const iref = db.collection('invoices').doc(invoiceId);
    const isnap = await t.get(iref);
    if (!isnap.exists) return 'fatura-inexistente';

    const inv = isnap.data() || {};
    const status = String(inv.status || 'pending').toLowerCase();

    if (status === 'paid') return 'ja-paga';
    if (BLOCKED_STATUSES.has(status)) return `fatura-${status}`;

    if (inv.paymentId && String(inv.paymentId).trim() !== payIdStr) {
      return 'pagamento-diferente';
    }

    if (pay.currency_id && String(pay.currency_id).toUpperCase() !== 'BRL') {
      return 'moeda-invalida';
    }

    const invAmount = Number(inv.amount);
    const paidAmount = Number(pay.transaction_amount);
    if (!isValidPositiveNumber(invAmount) || !Number.isFinite(paidAmount)) {
      return 'valor-invalido';
    }

    if (Math.abs(paidAmount - invAmount) > 0.009) {
      t.update(iref, {
        status: 'amount_mismatch',
        paymentId: payIdStr,
        mismatchAmount: paidAmount,
        mismatchAt: FV.serverTimestamp(),
      });
      return 'valor-diferente';
    }

    if (!inv.uid || typeof inv.uid !== 'string') {
      return 'usuario-invalido';
    }

    const donation = inv.kind === 'donation';
    let parsedDays = null;
    if (!donation) {
      parsedDays = parseDays(inv.days);
      if (parsedDays.invalid) return 'dias-invalidos';
    }

    const uref = db.collection('users').doc(inv.uid);
    const usnap = await t.get(uref);
    const u = usnap.exists ? (usnap.data() || {}) : {};

    let tref, sref, ssnap;
    if (donation) {
      tref = db.collection('stats').doc('support');
      if (!inv.anon) {
        sref = db.collection('supporters').doc(inv.uid);
        ssnap = await t.get(sref);
      }
    }

    // ---- 2. Escritas ----
    if (donation) {
      t.set(
        uref,
        {
          supporter: true,
          supportTotal: FV.increment(invAmount),
          supportCount: FV.increment(1),
          lastSupportAt: FV.serverTimestamp(),
        },
        { merge: true }
      );

      const stats = {
        total: FV.increment(invAmount),
        count: FV.increment(1),
        updatedAt: FV.serverTimestamp(),
      };

      if (sref) {
        const prev = ssnap.exists ? (ssnap.data() || {}) : {};
        if (!ssnap.exists) stats.supporters = FV.increment(1);
        const prevTotal = Number(prev.total) || 0;
        const prevCount = Number(prev.count) || 0;

        t.set(sref, {
          name: sanitizeText(inv.displayName, 80) || 'Apoiador',
          photo: sanitizeText(inv.photo, 500) || sanitizeText(prev.photo, 500) || '',
          total: Math.round((prevTotal + invAmount) * 100) / 100,
          count: prevCount + 1,
          lastAt: FV.serverTimestamp(),
        });
      }

      t.set(tref, stats, { merge: true });
    } else {
      const now = Date.now();
      const planLabel = sanitizeText(inv.planLabel, 80) || 'Plano';

      // Slots que ainda valem (contas antigas viram o slot "legado").
      const atuais = slotsValidos(u, now);

      // Cada fatura paga = 1 slot novo, com vencimento próprio.
      const novo = {
        id: invoiceId,
        label: planLabel,
        botVip: inv.vip === true,
        perm: parsedDays.perm === true,
        expiresAt: parsedDays.perm ? null : now + parsedDays.numDays * DAY,
        paidAt: now,
      };
      const slots = atuais.some((s) => s.id === invoiceId) ? atuais : [...atuais, novo];

      // Resumo nos campos antigos (o painel e o bot antigo ainda leem): o slot que dura mais.
      const permanente = slots.find((s) => s.perm === true);
      const melhor =
        permanente ||
        slots.reduce((a, b) => (Number(b.expiresAt) > Number(a.expiresAt) ? b : a));

      t.set(
        uref,
        {
          slots,
          plan: melhor.label,
          planPermanent: melhor.perm === true,
          planExpiresAt: melhor.perm === true ? null : melhor.expiresAt,
          planUpdatedAt: FV.serverTimestamp(),
        },
        { merge: true }
      );
    }

    t.update(iref, {
      status: 'paid',
      paymentId: payIdStr,
      paidAt: FV.serverTimestamp(),
    });

    return 'ativado';
  });
}

module.exports = { ativar };
