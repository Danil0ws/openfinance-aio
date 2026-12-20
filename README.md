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
| Diretório & discovery | Participantes (diretório público real, fallback mock), discovery OIDC/FAPI-BR, DCR com SSA |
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
