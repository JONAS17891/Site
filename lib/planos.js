// Regras dos "slots" de plano. Cada fatura de plano paga vira 1 slot = 1 grupo,
// com vencimento próprio. O VIP do bot (botVip) vale por slot e é independente
// do VIP de perfil (campo `vip` do usuário, que é só personalização).

const EM_USO = ['pending', 'joining', 'active', 'removing'];

function slotValido(s, agora) {
  return !!s && (s.perm === true || Number(s.expiresAt) > agora);
}

// Todos os slots do usuário. Contas antigas (sem `slots`) viram 1 slot "legado"
// a partir dos campos antigos plan / planExpiresAt / planPermanent.
function todosOsSlots(u, agora) {
  u = u || {};
  if (Array.isArray(u.slots)) return u.slots;
  const lista = [];
  const perm = u.planPermanent === true;
  if (u.plan && (perm || Number(u.planExpiresAt) > agora)) {
    lista.push({
      id: 'legado',
      label: String(u.plan),
      botVip: /vip/i.test(String(u.plan)),
      perm,
      expiresAt: perm ? null : Number(u.planExpiresAt),
    });
  }
  return lista;
}

function slotsValidos(u, agora = Date.now()) {
  return todosOsSlots(u, agora).filter((s) => slotValido(s, agora));
}

// Escolhe um slot válido que ainda não está ocupado por um grupo.
// Usa primeiro o que vence antes (permanente fica por último).
function escolherSlotLivre(validos, emUso) {
  const usados = new Set(emUso.map((g) => g.slotId || 'legado'));
  const livres = validos.filter((s) => !usados.has(s.id));
  const chave = (s) => (s.perm === true ? Number.MAX_SAFE_INTEGER : Number(s.expiresAt));
  livres.sort((a, b) => chave(a) - chave(b));
  return livres[0] || null;
}

// O plano de um grupo é o do slot em que ele foi colocado.
// Grupo antigo (sem slotId) usa os slots válidos do usuário.
function planoDoGrupo(g, u, agora = Date.now()) {
  if (g && g.slotId) {
    return {
      valido: g.planPermanent === true || Number(g.planExpiresAt) > agora,
      botVip: g.botVip === true,
    };
  }
  const validos = slotsValidos(u, agora);
  return { valido: validos.length > 0, botVip: validos.some((s) => s.botVip === true) };
}

module.exports = { EM_USO, slotValido, slotsValidos, escolherSlotLivre, planoDoGrupo };
