# Arquitetura

```
UI playground (Next.js, pt-BR) ─┐
API REST /api/v1/* ─────────────┼─> lib/core.ts (catálogo de fluxos + banco mock + regras)
MCP /api/mcp (JSON-RPC) ────────┘            │
                                  adaptadores por env
                          mock · efi · pluggy · mockbank
```

- **lib/core.ts** — fonte única: catálogo `FLOWS` (usado pela UI, OpenAPI e
  MCP), dados mock do cliente, estado sandbox em memória (consentimentos,
  pagamentos, enrollments, clientes DCR) e as operações de cada fluxo.
- **app/api/v1/[[...slug]]/route.ts** — REST: health, flows, participants
  (diretório público real com fallback), discovery, dcr, consents, data/*,
  payments/*, enrollments, openapi.json.
- **app/api/mcp/route.ts** — MCP streamable HTTP (JSON-RPC 2.0):
  initialize, tools/list, tools/call, ping. 19 tools.
- **Estado**: em memória por instância (sandbox). Em produção real, troque por
  banco e pelos adaptadores; serverless = estado efêmero por cold start.

Stack: Next.js 15 + React 19 + TypeScript, zero dependências além do framework.
