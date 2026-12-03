'use strict';
// Chaves de API e créditos (requisições). Tudo que mexe em saldo roda aqui, no servidor.
const crypto = require('crypto');
const { erro, fb, agora } = require('./sms');

// Pacotes e preços: SÓ aqui no servidor. O navegador manda apenas o id ("basico", ...).
const PACOTES = {
  basico:        { id: 'basico',        nome: 'Básico',        requisicoes: 300,  preco: 5.00 },
  intermediario: { id: 'intermediario', nome: 'Intermediário', requisicoes: 1000, preco: 12.00 },
  avancado:      { id: 'avancado',      nome: 'Avançado',      requisicoes: 5000, preco: 45.00 }
};
const REQ_TESTE = 20;          // requisições grátis na primeira vez que a pessoa gera a chave
const PREFIXO = 'sashiro_';

const hashChave = k => crypto.createHash('sha256').update(String(k)).digest('hex');
function novaChave() {
  const apikey = PREFIXO + crypto.randomBytes(24).toString('hex');
  return { apikey, hash: hashChave(apikey) };
}

// Devolve a conta de API do cliente; se ainda não existe, cria com a chave e as requisições de teste.
//   api_accounts/{uid}   -> { apikey, requisicoes, totalComprado }   (o saldo de verdade)
//   api_keys/{sha256}    -> { uid }                                  (índice que a VPS usa pra achar o dono da chave)
async function contaDoUsuario(uid) {
  const { db } = fb();
  const aref = db.collection('api_accounts').doc(uid);
  return db.runTransaction(async t => {
    const s = await t.get(aref);
    if (s.exists) { const d = s.data(); return { apikey: d.apikey, requisicoes: d.requisicoes || 0 }; }
    const { apikey, hash } = novaChave();
    t.set(aref, { apikey, requisicoes: REQ_TESTE, totalComprado: 0, createdAt: agora() });
    t.set(db.collection('api_keys').doc(hash), { uid, createdAt: agora() });
    t.set(db.collection('api_tx').doc('teste_' + uid), { uid, type: 'teste', delta: REQ_TESTE, balanceAfter: REQ_TESTE, createdAt: agora() });
    return { apikey, requisicoes: REQ_TESTE };
  });
}

// Troca a chave: a antiga para de funcionar na hora (a VPS não acha mais o índice dela).
async function regenerarChave(uid) {
  await contaDoUsuario(uid);
  const { db } = fb();
  const aref = db.collection('api_accounts').doc(uid);
  return db.runTransaction(async t => {
    const s = await t.get(aref);
    const d = s.data();
    if (Date.now() - (d.chaveTrocadaEm || 0) < 60000) throw erro(429, 'AGUARDE', 'Aguarde um minuto para gerar outra chave.');
    const { apikey, hash } = novaChave();
    t.delete(db.collection('api_keys').doc(hashChave(d.apikey)));
    t.set(db.collection('api_keys').doc(hash), { uid, createdAt: agora() });
    t.update(aref, { apikey, chaveTrocadaEm: Date.now() });
    return apikey;
  });
}

// Pix de pacote aprovado -> soma as requisições. O recibo é o ID do pagamento:
// webhook repetido, "verificar" junto com webhook, nada soma duas vezes.
async function creditarPacote(pay, inv) {
  if (!inv || !inv.uid) throw new Error('fatura de pacote sem uid');
  const reqs = Number(inv.requisicoes);
  if (!Number.isInteger(reqs) || reqs <= 0) throw new Error('fatura de pacote sem requisições');
  if (Math.round(Number(pay.transaction_amount) * 100) !== Math.round(Number(inv.amount) * 100))
    throw new Error('valor pago diferente do pacote');
  const { db } = fb();
  const uid = String(inv.uid);
  const aref = db.collection('api_accounts').doc(uid);
  const tref = db.collection('api_tx').doc('pacote_' + pay.id);
  return db.runTransaction(async t => {
    const ts = await t.get(tref);
    const as = await t.get(aref);
    if (ts.exists) return { aplicado: false };
    let novo;
    if (as.exists) {
      const d = as.data();
      novo = (d.requisicoes || 0) + reqs;
      t.update(aref, { requisicoes: novo, totalComprado: (d.totalComprado || 0) + reqs });
    } else { // comprou antes de gerar a chave: cria a conta agora (sem o bônus de teste)
      const { apikey, hash } = novaChave();
      novo = reqs;
      t.set(aref, { apikey, requisicoes: reqs, totalComprado: reqs, createdAt: agora() });
      t.set(db.collection('api_keys').doc(hash), { uid, createdAt: agora() });
    }
    t.set(tref, { uid, type: 'pacote', pacote: String(inv.pacote || ''), delta: reqs, balanceAfter: novo, ref: String(pay.id), createdAt: agora() });
    return { aplicado: true, requisicoes: novo };
  });
}

module.exports = { PACOTES, REQ_TESTE, hashChave, contaDoUsuario, regenerarChave, creditarPacote };
