// Salve como api/avisar-numero.js no projeto da Vercel.
// Variável de ambiente necessária: ADMIN_UIDS = hkwwCZqku0co3L3zs0yLenKOaSf2
// Se o seu api/avisar.js usa "import" em vez de "require", ou outro jeito de iniciar o
// firebase-admin, copie o mesmo estilo dele aqui.
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
}
const db = admin.firestore();

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método inválido' });
  try {
    const tk = (req.headers.authorization || '').replace('Bearer ', '');
    const dec = await admin.auth().verifyIdToken(tk);
    const admins = (process.env.ADMIN_UIDS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!admins.includes(dec.uid)) return res.status(403).json({ error: 'Sem permissão' });

    const num = (await db.doc('config/botNumber').get()).data();
    if (!num) return res.status(400).json({ error: 'Número não cadastrado' });

    const toks = (await db.collection('push_tokens').get()).docs.map(d => ({ id: d.id, ...d.data() }));
    const uids = [...new Set(toks.map(t => t.uid))];

    // só quem tem plano ativo e não desligou "novidades"
    const now = Date.now(), ok = new Set();
    for (let i = 0; i < uids.length; i += 300) {
      const part = uids.slice(i, i + 300);
      const us = await db.getAll(...part.map(u => db.doc('users/' + u)));
      const ps = await db.getAll(...part.map(u => db.doc('user_prefs/' + u)));
      us.forEach((s, k) => {
        const u = s.data() || {};
        const ativo = !!u.plan && (u.planPermanent === true || Number(u.planExpiresAt) > now);
        const pref = (ps[k].data() || {}).notif || {};
        if (ativo && pref.novidades !== false) ok.add(s.id);
      });
    }
    const alvo = toks.filter(t => ok.has(t.uid) && t.token);

    let enviados = 0;
    for (let i = 0; i < alvo.length; i += 500) {
      const lote = alvo.slice(i, i + 500);
      const r = await admin.messaging().sendEachForMulticast({
        tokens: lote.map(t => t.token),
        notification: { title: 'Número novo do Sashiro', body: `O bot trocou de número: ${num.display || '+' + num.full}. Salve o novo contato.` },
        webpush: { fcmOptions: { link: '/#planos' } }
      });
      enviados += r.successCount;
      await Promise.all(r.responses.map((x, k) =>
        !x.success && /registration-token-not-registered|invalid-argument/.test(x.error?.code || '')
          ? db.doc('push_tokens/' + lote[k].id).delete() : null));
    }
    res.json({ enviados });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
};
