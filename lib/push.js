const { getAdmin } = require('./firebase');

// Tipos de aviso (as mesmas chaves da tela Perfil > Notificações). Sem escolha da pessoa = ligado.
const PADRAO = { vencimento: true, pagamentos: true, sms: true, novidades: true, suporte: true };

// Manda um aviso para TODOS os aparelhos de uma pessoa, respeitando o que ela deixou ligado.
// Nunca derruba quem chamou: qualquer erro vira só um log.
//   await enviarPush(uid, 'pagamentos', { title: 'Pagamento confirmado', body: '...', url: '/#faturas' });
async function enviarPush(uid, tipo, msg) {
  try {
    if (!uid || !PADRAO.hasOwnProperty(tipo)) return { enviados: 0, motivo: 'tipo-invalido' };
    const admin = getAdmin(), db = admin.firestore();
    const p = await db.collection('user_prefs').doc(uid).get();
    const notif = { ...PADRAO, ...((p.exists && p.data().notif) || {}) };
    if (notif[tipo] === false) return { enviados: 0, motivo: 'desligado' };

    const snap = await db.collection('push_tokens').where('uid', '==', uid).get();
    const docs = snap.docs.filter(d => d.data().token);
    if (!docs.length) return { enviados: 0, motivo: 'sem-aparelho' };

    const r = await admin.messaging().sendEachForMulticast({
      tokens: docs.map(d => d.data().token),
      // só "data": o service worker (firebase-messaging-sw.js) é quem mostra a notificação
      data: { title: String(msg.title || 'Sashiro'), body: String(msg.body || ''), url: String(msg.url || '/'), tag: String(msg.tag || tipo) },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } }
    });

    // apaga aparelhos que o navegador já invalidou (app desinstalado, permissão revogada...)
    const mortos = [];
    r.responses.forEach((x, i) => {
      const code = (x.error && x.error.code) || '';
      if (!x.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) mortos.push(docs[i].ref.delete());
    });
    await Promise.all(mortos);
    return { enviados: r.successCount, falhas: r.failureCount, removidos: mortos.length };
  } catch (e) {
    console.error('push', e && e.message);
    return { enviados: 0, erro: e && e.message };
  }
}

// Manda o mesmo aviso para todo mundo que tem aparelho ligado (usado nas novidades).
async function enviarParaTodos(tipo, msg) {
  try {
    const db = getAdmin().firestore();
    const snap = await db.collection('push_tokens').get();
    const uids = [...new Set(snap.docs.map(d => d.data().uid).filter(Boolean))];
    let total = 0;
    for (const uid of uids) total += (await enviarPush(uid, tipo, msg)).enviados || 0;
    return total;
  } catch (e) { console.error('push-todos', e && e.message); return 0; }
}

// Igual a enviarPush, mas garante UM aviso só por "chave" (ex.: 'pag-' + invoiceId).
// Serve para o webhook e o /api/verificar, que podem processar o mesmo pagamento: quem chegar primeiro avisa.
async function enviarUmaVez(chave, uid, tipo, msg) {
  try {
    const admin = getAdmin();
    await admin.firestore().collection('push_sent').doc(String(chave)).create({ uid: uid || '', tipo, em: admin.firestore.FieldValue.serverTimestamp() });
  } catch (e) {
    if (e && (e.code === 6 || /ALREADY_EXISTS/.test(String(e.message)))) return { enviados: 0, motivo: 'repetido' };
    console.error('push-uma-vez', e && e.message);
    return { enviados: 0, erro: e && e.message };
  }
  return enviarPush(uid, tipo, msg);
}

module.exports = { enviarPush, enviarParaTodos, enviarUmaVez };
