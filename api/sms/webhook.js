const { fb, agora, assinaturaMushOk, sincronizar } = require('../../lib/sms');

// Aviso da MushSMS quando o SMS chega. Configurado em: PUT /webhook (url = https://SEU-SITE/api/sms/webhook)
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(200).send('ok');
  const secret = process.env.MUSHSMS_WEBHOOK_SECRET;
  if (!secret) { console.error('MUSHSMS_WEBHOOK_SECRET não definido'); return res.status(503).send('indisponível'); }

  // Precisamos do corpo EXATO que a MushSMS enviou para conferir a assinatura.
  let raw = Buffer.alloc(0);
  try { const partes = []; for await (const c of req) partes.push(c); raw = Buffer.concat(partes); } catch (e) {}
  if (!raw.length && req.body) raw = Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));

  if (!assinaturaMushOk(raw, req.headers['x-mushsms-signature'], secret)) {
    console.warn('webhook MushSMS: assinatura inválida');
    return res.status(401).send('assinatura inválida');
  }

  let evento; try { evento = JSON.parse(raw.toString('utf8')); } catch (e) { return res.status(400).send('json inválido'); }
  if (evento.event !== 'activation.sms_received' || !evento.data) return res.status(200).send('ignorado');

  try {
    const { db } = fb();
    const q = await db.collection('sms_activations').where('mushId', '==', String(evento.data.activation_id)).limit(1).get();
    if (q.empty) return res.status(200).send('desconhecida');
    const doc = q.docs[0];
    await sincronizar(doc.ref, doc.data(), { status: 'received', sms_code: evento.data.sms_code });
    return res.status(200).send('ok');
  } catch (e) {
    console.error('webhook MushSMS: erro', e.message);
    return res.status(500).send('erro'); // a MushSMS tenta de novo
  }
};
