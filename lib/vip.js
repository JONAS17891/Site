const DAY = 86400000;
const VIP_DIAS = 30;
const VIP_PRECO = 7.3;

// Ativa o VIP do perfil (30 dias). Segura para rodar mais de uma vez (webhook + verificar).
async function ativarVip(admin, db, invoiceId, pay) {
  const FV = admin.firestore.FieldValue;
  return db.runTransaction(async t => {
    const iref = db.collection('invoices').doc(String(invoiceId));
    const isnap = await t.get(iref);
    if (!isnap.exists) return 'fatura-inexistente';
    const inv = isnap.data();
    if (inv.status === 'paid') return 'ja-paga';
    if (inv.kind !== 'vip') return 'tipo-invalido';
    if (inv.paymentId && String(inv.paymentId) !== String(pay.id)) return 'pagamento-diferente';
    if (pay.currency_id && pay.currency_id !== 'BRL') return 'moeda-invalida';
    if (Math.abs(Number(pay.transaction_amount) - Number(inv.amount)) > 0.009) {
      t.update(iref, { status: 'amount_mismatch', paymentId: String(pay.id) });
      return 'valor-diferente';
    }

    const uref = db.collection('users').doc(inv.uid);
    const usnap = await t.get(uref);
    const u = usnap.exists ? usnap.data() : {};

    // VIP permanente dado pelo admin (sem data): não mexe, só fecha a fatura para conferência
    if (u.vip === true && !u.vipUntil) {
      t.update(iref, { status: 'paid', paymentId: String(pay.id), paidAt: FV.serverTimestamp(), needsReview: true });
      return 'ativado';
    }

    const base = Math.max(Date.now(), Number(u.vipUntil) || 0);
    const ate = base + VIP_DIAS * DAY;
    t.set(uref, { vip: true, vipUntil: ate }, { merge: true });
    t.update(iref, { status: 'paid', paymentId: String(pay.id), paidAt: FV.serverTimestamp(), vipUntil: ate });
    return 'ativado';
  });
}

module.exports = { ativarVip, VIP_PRECO, VIP_DIAS };