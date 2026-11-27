# Guia de deploy: Pix automático do Sashiro na Vercel

## 1. Estrutura do projeto na Vercel

```
seu-projeto/
├─ index.html            (o painel, com o bloco de painel-pagamentos.html colado antes de </body>)
├─ package.json
├─ vercel.json
├─ api/
│  ├─ criar-pix.js
│  ├─ webhook.js
│  └─ expirar.js
└─ lib/
   ├─ firebase.js
   ├─ mp.js
   └─ planos.js
```

## 2. Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Nome | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | Access Token **de produção** (hoje o emprestado, amanhã o seu) |
| `FIREBASE_SERVICE_ACCOUNT` | Conteúdo inteiro do JSON da chave de serviço do Firebase |
| `PUBLIC_URL` | `https://seu-dominio.vercel.app` (sem barra no final) |
| `MP_WEBHOOK_SECRET` | "Assinatura secreta" do webhook no painel do Mercado Pago (passo 4) |
| `CRON_SECRET` | Qualquer texto longo e aleatório (a Vercel usa para chamar `/api/expirar`) |

Chave do Firebase: Console Firebase → Configurações do projeto → Contas de serviço → Gerar nova chave privada.
**Nunca** coloque esse JSON nem o token no código ou no GitHub.

Depois de salvar as variáveis, faça **Redeploy** (elas só valem em deploys novos).

## 3. Firebase

1. **Regras**: Firestore → Regras → cole o conteúdo de `firestore.rules` → Publicar.
2. **Domínio autorizado**: Authentication → Configurações → Domínios autorizados → adicione o domínio da Vercel. Sem isso o login Google falha no domínio novo.

## 4. Webhook no Mercado Pago

1. mercadopago.com.br/developers → Suas integrações → sua aplicação → Webhooks.
2. Modo **Produção**, URL: `https://seu-dominio.vercel.app/api/webhook`, evento **Pagamentos**.
3. Salve e copie a **assinatura secreta** para `MP_WEBHOOK_SECRET`.
4. Use o botão de simular notificação para conferir se a URL responde.

## 5. Teste antes de vender

1. Plano **Base, 1 dia, até 99 membros** custa R$ 1,00.
2. Entre com Google, clique em **Pagar com Pix agora**, pague.
3. O modal deve virar "Plano ativado!" e a tela Faturas mostrar a fatura como Paga.
4. Se não ativar: Vercel → Logs → função `/api/webhook`.

## 6. Trocar o token amanhã

Vercel → Environment Variables → edite `MP_ACCESS_TOKEN` → Redeploy. Mais nada muda.
Atualize também o webhook no painel do Mercado Pago, que é por conta/aplicação: crie o webhook na sua aplicação com a mesma URL e a nova assinatura secreta.

## 7. Pontos de atenção

- O dinheiro cai na conta dona do token. O repasse para você é o combinado com o dono da conta.
- Reembolso/estorno marca a fatura como `refunded` com `needsReview`, mas **não** tira o plano sozinho.
- O bot do WhatsApp ainda precisa ler `users/{uid}` (`plan`, `vip`, `planExpiresAt`, `planPermanent`) para liberar os grupos. O painel só registra o plano.
- "Grupos ativos" e "Comandos usados" saíram da aba Planos, porque dependem de dados do bot.
- `/api/expirar` roda uma vez por dia às 06:00 UTC e remove plano/VIP de quem venceu.
