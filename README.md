# OpenFinance AIO 🇧🇷

Ferramenta **all-in-one** de Open Finance Brasil: playground de integração (estilo
exemplos Efí), **banco mock embutido**, API REST documentada (OpenAPI) e
**servidor MCP** para agentes — dados, Pix, consentimento, discovery e DCR
num lugar só. Open source (MIT), feita para rodar na Vercel.

> ⚠️ **Mock ≠ produção.** Por padrão tudo roda contra o sandbox embutido —
> nenhum dinheiro real se move. Dados/pagamentos reais exigem ser participante
> autorizado do Open Finance Brasil ou contratar um ITP/agregador licenciado
> (Efí, Pluggy etc.) com credenciais próprias. Veja [docs/credenciais.md](docs/credenciais.md).

## O que tem

| Área | Cobertura |
|---|---|
| Diretório & discovery | Participantes (diretório oficial por ambiente: sandbox/produção, fallback mock rotulado), discovery OIDC/FAPI-BR, DCR com SSA |
| Consentimento | Criar, aprovar (login + MFA simulado), consultar, revogar |
| Dados (Fase 2) | Identidade, contas, saldos, extrato, cartões/faturas, crédito, investimentos, câmbio, seguros, previdência |
| Pix (Fase 3) | Imediato, agendado, recorrente, **Pix Automático**, **JSR/Pix por biometria** (enrollment + pagamento), consulta, cancelamento, devolução |
| API | REST `/api/v1/*` + OpenAPI em `/api/v1/openapi.json` |
| MCP | `POST /api/mcp` (JSON-RPC) com 19 tools para agentes |
| Adaptadores | `mock` (padrão) · `efi` · `pluggy` · `mockbank` — por variáveis de ambiente |

## Rodar local

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # testes dos fluxos mock
npm run build
```

## Exemplos rápidos

```bash
# saúde + catálogo
curl localhost:3000/api/v1/health
curl localhost:3000/api/v1/flows

# consentimento -> aprovação simulada (user-ok/password-ok/MFA 123456)
curl -X POST localhost:3000/api/v1/consents -H 'Content-Type: application/json' \
  -d '{"permissions":["ACCOUNTS_READ","ACCOUNTS_TRANSACTIONS_READ"]}'
curl -X POST localhost:3000/api/v1/consents/<consentId>/approve \
  -H 'Content-Type: application/json' -d '{"user":"user-ok","password":"password-ok","mfa":"123456"}'

# dados e Pix
curl localhost:3000/api/v1/data/accounts/transactions
curl -X POST localhost:3000/api/v1/payments/pix -H 'Content-Type: application/json' \
  -d '{"type":"immediate","amount":"49.90","creditor":{"key":"loja@exemplo.com.br","name":"Loja Exemplo"}}'

# MCP
curl -X POST localhost:3000/api/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
curl -X POST localhost:3000/api/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"initiate_pix","arguments":{"amount":"10.00"}}}'
```

## Adaptadores (env)

Copie `.env.example`. Nenhum segredo vai para o código.

- **mock** — banco sandbox embutido (estado em memória).
- **efi** — Efí Bank Pix Open Finance: `EFI_CLIENT_ID/SECRET`, certificado
  `.p12` (mTLS), escopos `gn.opb.*` (participants.read, payment.pix.send/read/
  refund/cancel, jwr.enrollment/payment, automatic.consent/payment).
- **pluggy** — agregador: `PLUGGY_CLIENT_ID/SECRET`; sandbox com conector
  Pluggy Sandbox (`user-ok` / `password-ok` / MFA `123456`), produtos
  ACCOUNTS, CREDIT_CARDS, TRANSACTIONS, INVESTMENTS, IDENTITY, LOANS…
- **mockbank** — mock-bank FAPI-BR externo (Raidiam mock-bank-os,
  luikyv/mock-bank): `MOCKBANK_BASE_URL`, discovery + DCR com SSA.

## Deploy na Vercel

Importe o repositório na Vercel (framework Next.js detectado automaticamente)
ou `vercel deploy --prod`. Configure as envs dos adaptadores no painel —
nunca commite credenciais.

## Documentação

- [Arquitetura](docs/arquitetura.md)
- [Guias por fluxo](docs/fluxos.md)
- [Como obter credenciais](docs/credenciais.md)
- [Segurança: FAPI-BR, mTLS, JWS](docs/seguranca.md)

## Referências (consulta, sem cópia de código)

Open Finance Brasil (diretório de participantes), Efí Bank — exemplos de
integração Pix Open Finance e docs de credenciais, Pluggy — guia de sandbox,
Raidiam — mock-bank e wikis de certificação (discovery/DCR), luikyv/mock-bank.

## Licença

MIT — veja [LICENSE](LICENSE).

## Sandbox × Produção e adaptadores reais (v0.2)

Toda chamada aceita `?env=sandbox|production&provider=mock|efi|pluggy`
(UI, REST e MCP). Sandbox e produção têm credenciais separadas
(`EFI_SANDBOX_*` × `EFI_PRODUCTION_*`, `PLUGGY_SANDBOX_*` ×
`PLUGGY_PRODUCTION_*` — veja `.env.example`). Mock só existe no sandbox.
Chamada de produção que move dinheiro exige `confirmProduction: true`
(ou header `x-confirm-production: CONFIRMO`); sem isso a API responde 428.
Sem credenciais, responde 503 listando exatamente as variáveis que faltam.
Status sem vazar valores: `GET /api/v1/environments`. Auditoria:
`GET /api/v1/audit?env=production`.

- **Efí real**: OAuth `POST /v1/oauth/token` (Basic + mTLS com certificado
  .p12/PEM da env), participantes, Pix imediato/agendado/recorrente/
  automático/JSR-biometria, consulta, cancelamento e devolução nos
  endpoints `/v1/pagamentos*` da Efí, com `x-idempotency-key`.
- **Pluggy real**: `POST /auth` → `X-API-KEY`, `POST /connect_token`
  (widget Conectar conta), itens/contas/transações/investimentos/
  empréstimos/identidade/faturas e payment requests
  (`/payments/requests`, `/automatic-pix`, `/pix-biometric`, `isSandbox`).
- **Doação Pix de 1 centavo (jornada completa estilo exemplo Efí)**:
  configurar (valor, forma imediato/agendado/recorrente, chave+tipo,
  recebedor, pagador e banco do pagador do diretório) → criar
  consentimento/iniciação `PDNG` (`POST /api/v1/donations`, payload
  `pagador`/`favorecido`/`pagamento`) → aprovar no banco do pagador
  (mock: tela simulada `user-ok`/MFA `123456`, `POST
  /api/v1/donations/{id}/approve`) → status `ACCP`/`RJCT`/`SCHEDULED` com
  timeline e `endToEndId` → comprovante, com cancelar/devolver. Recebedor
  padrão por `DONATION_PIX_KEY` (Efí, liquida na conta Efí) ou
  `DONATION_RECIPIENT_ID`/`PLUGGY_*_RECIPIENT_ID` (Pluggy, recipient).
  Em produção exige a confirmação acima — é o teste real mínimo.
  Detalhes em `docs/fluxos.md`.
- **Planos**: Free Sandbox / Dev / Pro em `GET /api/v1/plans`, chave própria
  em `POST /api/v1/keys` e rate limit por plano (header `x-api-key`).
  Estrutura pronta, sem cobrança ativa; Efí/Pluggy têm contratos próprios
  e a ferramenta não revende acesso — você usa suas credenciais.

### Ligar o real (passo a passo)

1. **Efí**: conta Efí → API → Criar aplicação → ativar API Open Finance e
   escopos `gn.opb.*` em homologação e produção → gerar certificado de
   cada ambiente → na Vercel, preencher `EFI_SANDBOX_*` e
   `EFI_PRODUCTION_*` (`CERT_P12_BASE64` = `base64 -w0 certificado.p12`).
2. **Pluggy**: dashboard.pluggy.ai → criar aplicação → preencher
   `PLUGGY_SANDBOX_*`/`PLUGGY_PRODUCTION_*`; pagamentos exigem habilitar
   Payment Initiation e criar um recipient (`POST /api/v1/pluggy/recipients`).
3. Testar no sandbox, depois doação de R$ 0,01 em produção com confirmação.

## Diretório por ambiente + guias de pagamento

`GET /api/v1/participants?env=sandbox` usa
`data.sandbox.directory.openbankingbrasil.org.br/participants`;
`env=production` usa `data.directory.openbankingbrasil.org.br/participants`
(links web equivalentes na UI). Guias passo a passo de Pix imediato,
agendado, recorrente, automático e JSR — incluindo a diferença de destino
(Efí liquida na conta Efí do recebedor; Pluggy vai ao recipient no
ambiente Open Finance) — em [docs/fluxos.md](docs/fluxos.md) e na UI de
cada fluxo.
