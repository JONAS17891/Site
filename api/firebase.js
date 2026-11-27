const admin = require('firebase-admin');

// FIREBASE_SERVICE_ACCOUNT: o JSON da chave de serviço (colado inteiro) ou esse JSON em base64.
function getAdmin() {
  if (!admin.apps.length) {
    const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
    if (!raw) throw new Error('Variável FIREBASE_SERVICE_ACCOUNT ausente');
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const sa = JSON.parse(json);
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    admin.initializeApp({ credential: admin.credential.cert(sa) });
  }
  return admin;
}

module.exports = { getAdmin };
