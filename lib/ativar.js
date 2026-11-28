const DAY = 86400000;

// Marca a fatura como paga e entrega o que foi comprado (plano ou apoio).
// Usada pelo webhook e pela verificação do painel. É segura para rodar mais de uma vez.
async function ativar(admin, db, invoiceId, pay) {
  const FV = admin.firestore.FieldValue;
  return db.runTransaction(async t => {
    // ---- leituras (o Firestore exige ler tudo antes de escrever) ----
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

    const donation = inv.kind === 'donation';
    const uref = db.collection('users').doc(inv.uid);
    const usnap = await t.get(uref);
    const u = usnap.exists ? usnap.data() : {};

    let tref, sref, ssnap;
    if (donation) {
      tref = db.collection('stats').doc('support');
      if (!inv.anon) { sref = db.collection('supporters').doc(inv.uid); ssnap = await t.get(sref); }
    }

    // ---- escritas ----
    if (donation) {
      t.set(uref, {
        supporter: true, supportTotal: FV.increment(inv.amount), supportCount: FV.increment(1),
        lastSupportAt: FV.serverTimestamp()
      }, { merge: true });
      const stats = { total: FV.increment(inv.amount), count: FV.increment(1), updatedAt: FV.serverTimestamp() };
      if (sref) {
        const prev = ssnap.exists ? ssnap.data() : {};
        if (!ssnap.exists) stats.supporters = FV.increment(1);
        t.set(sref, {
          name: inv.displayName || 'Apoiador', photo: inv.photo || prev.photo || '',
          total: Math.round(((Number(prev.total) || 0) + Number(inv.amount)) * 100) / 100,
          count: (Number(prev.count) || 0) + 1, lastAt: FV.serverTimestamp()
        });
      }
      t.set(tref, stats, { merge: true });
    } else {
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
    }
    t.update(iref, { status: 'paid', paymentId: String(pay.id), paidAt: FV.serverTimestamp() });
    return 'ativado';
  });
}

module.exports = { ativar };
