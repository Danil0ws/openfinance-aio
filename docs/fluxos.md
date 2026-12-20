# Guias por fluxo

## 1. Discovery + DCR (como num banco FAPI-BR)
`GET /api/v1/discovery` devolve o documento OIDC (PAR, private_key_jwt,
mTLS, escopos). `POST /api/v1/dcr/register` simula o Dynamic Client
Registration com SSA do diretório — o mesmo conceito das wikis de
certificação da Raidiam (Registering against the Mock Bank).

## 2. Consentimento de dados (Fase 2)
1. `POST /api/v1/consents` com permissões granulares → `AWAITING_AUTHORISATION`.
2. Cliente aprova no banco: `POST /api/v1/consents/{id}/approve`
   (sandbox: `user-ok` / `password-ok` / MFA `123456`, como no Pluggy).
3. Token emitido → `GET /api/v1/data/*` (contas, extrato, cartões, crédito,
   investimentos, câmbio, seguros, previdência, identidade).
4. `DELETE /api/v1/consents/{id}` revoga.

## 3. Pix imediato/agendado/recorrente (Fase 3, ITP)
`POST /api/v1/payments/pix` com `type: immediate|scheduled|recurring`.
Imediato liquida com `endToEndId`; agendado fica `SCHEDULED` e pode ser
cancelado (`/cancel`); liquidado só devolve (`/refund`). Escopos Efí:
`gn.opb.payment.pix.send/read/cancel/refund`.

## 4. Pix Automático
`POST /api/v1/payments/pix-automatic` cria o consentimento de recorrência
(`gn.opb.automatic.consent`) e a primeira cobrança
(`gn.opb.automatic.payment`); débitos seguintes não pedem nova aprovação.

## 5. JSR — Pix por biometria (sem redirecionamento)
1. `POST /api/v1/enrollments` vincula o dispositivo com limites
   (`gn.opb.jwr.enrollment`).
2. `POST /api/v1/payments/pix` com `type: "jsr"` paga sem sair do app
   (`gn.opb.jwr.payment`). Sem enrollment ativo, a API retorna 422.
