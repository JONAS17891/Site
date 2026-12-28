# Suporte com IA

## Publicar
1. No GitHub, crie a branch `suporte-ia` e envie estes arquivos nela. **Apague** `api/_rotas/support-ai.js`.
2. Firebase > Firestore > Regras: cole o conteúdo de `firestore-suporte.rules` logo ACIMA da linha `// ===== Contas =====` e publique. Não apague o resto.
3. Vercel > Settings > Environment Variables: confira se estão marcadas também para **Preview**.
4. Firebase > Authentication > Domínios autorizados: adicione o domínio do preview.
5. Atenção: o preview usa o **mesmo banco** do site real.

## Variáveis
Nenhuma obrigatória nova.
- Já usadas: `GROQ_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`.
- `ADMIN_UIDS`: UIDs do admin separados por vírgula (padrão: o UID das regras).
- Nova e opcional: `SUPORTE_MSGS_DIA` (mensagens por pessoa por dia, padrão 40).
- Cota da IA: `BOLINHA_POR_DIA` (10), `BOLINHA_TOTAL_DIA` (100), `BOLINHA_MODELOS`.
- `GROQ_MODEL` era só do suporte antigo e pode ser apagada.

## Testar (duas contas: cliente e admin)
1. Admin: `/admin.html` > Suporte > Ativar avisos.
2. Cliente: "como coloco o bot no grupo?" → a IA responde.
3. Cliente: "paguei e não ativou" → transfere; chega o push e aparece o resumo.
4. Cliente envia outra mensagem → a IA não responde.
5. Admin responde → aparece no chat do cliente.
6. Admin encerra → a IA volta a responder.
7. Repita a mesma pergunta → transfere.
8. Em um preview, troque `GROQ_API_KEY` por um valor errado e refaça o deploy → transfere ("Falha da IA").
9. Com a conta cliente, confirme que ela não lê a conversa de outra (Firebase > Regras > Simulador).

## Limites conhecidos
- A IA conhece os comandos principais listados no manual (`api/_rotas/ajuda.js`), não os 200+.
- A IA não vê a conta nem o plano do cliente.
- Mensagens ficam salvas até você apagar pelo console do Firebase.

## Equipe de suporte
- Publique `firestore-suporte.rules` **no lugar** do bloco "Suporte" antigo (até a linha `// ===== Contas =====`).
- A pessoa entra uma vez no site com o Google; você a adiciona em Admin > Suporte > Equipe.
- Ela atende em `/suporte.html`, vê só quem está esperando, e não tem acesso ao painel admin.
- "Chamar o dono" trava o encerramento: só você encerra.
- Cada resposta fica gravada com o nome de quem escreveu.
