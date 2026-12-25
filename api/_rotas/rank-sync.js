// POST /api/rank-sync  (Authorization: Bearer <idToken>)
// Calcula compras, apoio e grupos ativos no servidor. Nada do corpo da requisição é usado.
const admin = require('firebase-admin');

if (!admin.apps.length) {
  // Ajuste o nome da variável para a mesma que o seu webhook já usa
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
  });
}
const db = admin.firestore();

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  let uid;
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    uid = (await admin.auth().verifyIdToken(token)).uid;
  } catch {
    return res.status(401).json({ error: 'unauthorized' });
  }

  try {
    const [user, invoices, groups] = await Promise.all([
      db.doc(`users/${uid}`).get(),
      db.collection('invoices').where('uid', '==', uid).get(),
      db.collection('groups').where('uid', '==', uid).get(),
    ]);

    const compras = invoices.docs
      .map(d => d.data())
      .filter(i => i.status === 'paid' && (!i.kind || i.kind === 'plan')).length;
    const apoio = Math.round((Number(user.data()?.supportTotal) || 0) * 100) / 100;

    const grupos = groups.docs.filter(d => d.data().status === 'active').length;

    await db.doc(`rank/${uid}`).set({ compras, apoio, grupos }, { merge: true });
    return res.status(200).json({ compras, apoio, grupos });
  } catch (e) {
    console.error('[rank-sync]', e);
    return res.status(500).json({ error: 'internal' });
  }
};
