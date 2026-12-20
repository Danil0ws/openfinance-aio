# Guias por fluxo

## Para onde vai o dinheiro? Efí × Pluggy × mock

- **Efí**: a Efí é a iniciadora (ITP). O pagador aprova no banco detentor
  da conta dele e o valor **liquida na conta Efí do recebedor** configurada
  na aplicação/chave Pix. Não é transferência genérica para qualquer conta
  via diretório.
- **Pluggy**: roda no **ambiente Open Finance**. No sandbox, diretório e
  mock bank de testes; em produção, o pagador aprova no banco detentor e o
  valor vai para o **recipient configurado** na Pluggy
  (`PLUGGY_*_RECIPIENT_ID`).
- **Mock**: simulação local, nenhum valor se move.

## Diretório de participantes por ambiente

| Ambiente | Dados (JSON) | Web |
|---|---|---|
| Sandbox | https://data.sandbox.directory.openbankingbrasil.org.br/participants | https://web.sandbox.directory.openbankingbrasil.org.br/participants |
| Produção | https://data.directory.openbankingbrasil.org.br/participants | https://web.directory.openbankingbrasil.org.br/participants |

`GET /api/v1/participants?env=sandbox|production` usa a fonte do ambiente
selecionado. Se a fonte cair, a resposta é fallback mock **rotulado**
(`source: "fallback-mock"`). Para consultar a lista de participantes da
própria Efí (exige credenciais): `?provider=efi&source=efi`.

## Pré-requisitos comuns aos pagamentos

1. Sandbox primeiro (mock ou credenciais sandbox); produção só com
   credenciais reais + `confirmProduction: true`.
2. Efí: aplicação com escopos `gn.opb.*` e certificado do ambiente nas
   envs `EFI_SANDBOX_*` / `EFI_PRODUCTION_*` (veja
   [credenciais.md](credenciais.md)).
3. Pluggy: aplicação no dashboard, Payment Initiation habilitado e
   recipient criado.
4. Sem credenciais, a API responde 503 listando as envs que faltam e
   **nada é executado**.

## Pix imediato — passo a passo

1. Confira valor, recebedor e destino (Efí: conta Efí do recebedor;
   Pluggy: recipient configurado).
2. `POST /api/v1/payments/pix?env=&provider=` com `type: "immediate"`,
   `amount` e `creditor`.
3. Consentimento/aprovação: mock aprova simulado; Efí/Pluggy redirecionam
   o pagador, que autentica e aprova no banco detentor da conta dele.
4. Guarde `paymentId` e `endToEndId`.
5. `GET /api/v1/payments/{paymentId}` até `ACCP` (liquidado) ou `RJCT`.
6. Liquidado não cancela — devolução em
   `POST /api/v1/payments/{id}/refund` (total/parcial).

## Pix agendado único — passo a passo

1. Valor, recebedor e `schedule.date` futura (limite do banco detentor).
2. `POST /api/v1/payments/pix` com `type: "scheduled"`.
3. Pagador aprova o agendamento no banco detentor.
4. Status inicial `SCHEDULED`/`PDNG`; guarde o `paymentId`.
5. Na data, liquida; confirme `ACCP` + `endToEndId` na consulta.
6. Antes da liquidação: `POST /api/v1/payments/{id}/cancel`. Depois, só
   devolução.

## Pix agendado recorrente — passo a passo

1. Valor, recebedor, `schedule.startDate`, `frequency` (ex.: `MONTHLY`) e
   `occurrences`.
2. `POST /api/v1/payments/pix` com `type: "recurring"`.
3. Pagador aprova a recorrência uma vez no banco detentor.
4. Acompanhe cada parcela (`SCHEDULED → ACCP/RJCT`).
5. `POST /api/v1/payments/{id}/cancel` para parcelas futuras; parcela
   liquidada só via `/refund`.

## Pix Automático

1. `POST /api/v1/payments/pix-automatic` cria a adesão/consentimento
   (`gn.opb.automatic.consent`) com periodicidade e primeira data.
2. Pagador aprova o consentimento uma única vez no banco detentor.
3. Cobranças seguintes (`gn.opb.automatic.payment`) debitam sem nova
   aprovação, dentro dos limites.
4. Revogação do consentimento para cobranças futuras; cobrança liquidada
   só via devolução.

## JSR — Pix por biometria (sem redirecionamento)

1. `POST /api/v1/enrollments` vincula o dispositivo com limites
   (`gn.opb.jwr.enrollment`); usuário confirma no banco detentor.
2. `POST /api/v1/payments/pix` com `type: "jsr"` e `enrollmentId`
   (`gn.opb.jwr.payment`); confirmação por biometria, sem redirecionar.
3. Consulte até `ACCP`/`RJCT`. Sem enrollment ativo, a API retorna 422.

## Discovery + DCR (como num banco FAPI-BR)

`GET /api/v1/discovery` devolve o documento OIDC (PAR, private_key_jwt,
mTLS, escopos). `POST /api/v1/dcr/register` simula o Dynamic Client
Registration com SSA do diretório — o mesmo conceito das wikis de
certificação da Raidiam (Registering against the Mock Bank).

## Consentimento de dados (Fase 2)

1. `POST /api/v1/consents` com permissões granulares →
   `AWAITING_AUTHORISATION`.
2. Cliente aprova no banco: `POST /api/v1/consents/{id}/approve`
   (sandbox: `user-ok` / `password-ok` / MFA `123456`, como no Pluggy).
3. Token emitido → `GET /api/v1/data/*` (contas, extrato, cartões, crédito,
   investimentos, câmbio, seguros, previdência, identidade).
4. `DELETE /api/v1/consents/{id}` revoga.

## Doação Pix de R$ 0,01 — jornada completa (estilo exemplo Efí)

Mesma jornada do exemplo público de integração Pix Open Finance da Efí
(configurar → consentimento/iniciação → aprovação no banco do pagador →
status → comprovante), implementada de forma original:

1. **Configurar**: valor (padrão `0.01`), forma (imediato/agendado/
   recorrente + data/frequência/parcelas), chave Pix do recebedor + tipo
   (detectado: EMAIL/CPF/CNPJ/PHONE/EVP), nome/documento do recebedor,
   nome/documento do pagador e **banco do pagador** escolhido da lista de
   participantes do diretório do ambiente (`GET /api/v1/participants`).
2. **Criar consentimento/iniciação**: `POST /api/v1/donations?env=&provider=`
   com payload no padrão público Efí `pagador` (`idParticipante`, `cpf|cnpj`)
   / `favorecido` (`chave`) / `pagamento` (`valor`, `infoPagador`,
   `idProprio`, `dataAgendamento`/`recorrencia`). Escopos:
   `gn.opb.participants.read`, `gn.opb.payment.pix.send/read/cancel/refund`.
   Resposta nasce `PDNG` aguardando aprovação.
3. **Aprovar no banco do pagador**: no real, redirect para o banco detentor
   (login + MFA/biometria). No mock, tela simulada e
   `POST /api/v1/donations/{id}/approve` com `user-ok`/`password-ok`/MFA
   `123456` (ou `decision:"reject"` → `RJCT`).
4. **Status**: `GET /api/v1/donations/{id}` — `PDNG → ACCP` (com
   `endToEndId`) ou `RJCT`; agendado/recorrente fica `SCHEDULED` até a data.
   Timeline completa vem na resposta.
5. **Comprovante**: resumo com valor, pagador/banco, recebedor/chave,
   `donationId`/`paymentId`/`consentId`/`endToEndId`.
   `POST .../cancel` antes de liquidar; `POST .../refund` após `ACCP`.

Liquidação: via **Efí** o valor cai na conta Efí do recebedor; via
**Pluggy** vai ao recipient configurado, com aprovação no banco detentor.
Produção mantém a trava `confirmProduction:true` e, sem credenciais,
responde 503 guiado listando as envs que faltam. MCP: `donate_one_cent`
cria a jornada e `approve_donation` aprova/recusa no mock.
