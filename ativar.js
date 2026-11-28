const DAY = 86400000;

// Marca a fatura como paga e ativa o plano. Usada pelo webhook e pela verificação manual.
// É segura para rodar mais de uma vez: se a fatura já está paga, não faz nada.
async function ativar(admin, db, invoiceId, pay) {
  const FV = admin.firestore.FieldValue;
  return db.runTransaction(async t => {
    const iref = db.collection('invoices').doc(invoiceId);
    const isnap = await t.get(iref);
    if (!isnap.exists) return 'fatura-inexistente';
    const inv = isnap.data();
    if (inv.status === 'paid') return 'ja-paga';
    if (inv.paymentId && String(inv.paymentId) !== String(pay.id)) return 'pagamento-diferente';
    if (pay.currency_id && pay.currency_id !== 'BRL') return 'moeda-invalida';
    if (Math.abs(Number(pay.transaction_amount) - Number(inv.amount)) > 0.009) {
      t.update(iref, { status: 'amount_mismatch', paymentId: String(pay.id) });
      return 'valor-diferente';
    }

    const uref = db.collection('users').doc(inv.uid);
    const usnap = await t.get(uref);
    const u = usnap.exists ? usnap.data() : {};
    const now = Date.now();
    const mesmoPlano = String(u.plan || '').toLowerCase() === String(inv.planLabel).toLowerCase();

    let perm = false, exp = null;
    if (inv.days === 'perm') perm = true;
    else if (mesmoPlano && u.planPermanent === true) perm = true;
    else {
      const inicio = mesmoPlano && Number(u.planExpiresAt) > now ? Number(u.planExpiresAt) : now;
      exp = inicio + Number(inv.days) * DAY;
    }

    t.set(uref, {
      plan: inv.planLabel, vip: inv.vip === true,
      planPermanent: perm, planExpiresAt: perm ? null : exp,
      planUpdatedAt: FV.serverTimestamp()
    }, { merge: true });
    t.update(iref, { status: 'paid', paymentId: String(pay.id), paidAt: FV.serverTimestamp() });
    return 'ativado';
  });
}

module.exports = { ativar };
