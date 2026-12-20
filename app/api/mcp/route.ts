import { NextRequest, NextResponse } from "next/server";
import { FLOWS, MOCK, adaptersStatus, discovery, dcr, createConsent, approveConsent, createPayment, pixAutomatic, createEnrollment, participants, store } from "@/lib/core";

export const dynamic = "force-dynamic";

// Servidor MCP (Model Context Protocol) via HTTP JSON-RPC 2.0 — tools para
// agentes executarem os fluxos de Open Finance contra o sandbox/adaptadores.
const TOOLS = [
  { name: "list_flows", description: "Lista todos os fluxos de Open Finance disponíveis (dados, Pix, consentimento, discovery).", inputSchema: { type: "object", properties: {} } },
  { name: "list_participants", description: "Lista participantes do diretório público do Open Finance Brasil (fallback mock).", inputSchema: { type: "object", properties: {} } },
  { name: "discovery", description: "Documento de discovery OIDC/FAPI-BR do banco mock.", inputSchema: { type: "object", properties: {} } },
  { name: "register_client_dcr", description: "Registra cliente via DCR simulado com SSA.", inputSchema: { type: "object", properties: { redirectUris: { type: "array", items: { type: "string" } }, scopes: { type: "array", items: { type: "string" } } } } },
  { name: "create_consent", description: "Cria consentimento de dados (Fase 2).", inputSchema: { type: "object", properties: { permissions: { type: "array", items: { type: "string" } } } } },
  { name: "approve_consent", description: "Simula aprovação do cliente no banco (MFA 123456) e emite token.", inputSchema: { type: "object", properties: { consentId: { type: "string" }, mfa: { type: "string" } }, required: ["consentId"] } },
  { name: "get_accounts", description: "Contas e saldos do cliente sandbox.", inputSchema: { type: "object", properties: {} } },
  { name: "get_transactions", description: "Transações/extrato da conta sandbox.", inputSchema: { type: "object", properties: {} } },
  { name: "get_credit_cards", description: "Cartões de crédito e faturas.", inputSchema: { type: "object", properties: {} } },
  { name: "get_loans", description: "Contratos de crédito/empréstimos.", inputSchema: { type: "object", properties: {} } },
  { name: "get_investments", description: "Investimentos (CDB, Tesouro, fundos).", inputSchema: { type: "object", properties: {} } },
  { name: "get_identity", description: "Dados cadastrais/identidade do cliente.", inputSchema: { type: "object", properties: {} } },
  { name: "initiate_pix", description: "Inicia Pix (immediate, scheduled, recurring ou jsr/biometria) no sandbox.", inputSchema: { type: "object", properties: { type: { type: "string", enum: ["immediate", "scheduled", "recurring", "jsr"] }, amount: { type: "string" }, creditorKey: { type: "string" }, creditorName: { type: "string" } }, required: ["amount"] } },
  { name: "pix_automatic", description: "Cria consentimento de Pix Automático + primeira cobrança.", inputSchema: { type: "object", properties: { amount: { type: "string" }, creditorName: { type: "string" } }, required: ["amount"] } },
  { name: "create_enrollment_jsr", description: "Cria enrollment JSR (Pix por biometria).", inputSchema: { type: "object", properties: { dailyLimit: { type: "string" }, transactionLimit: { type: "string" } } } },
  { name: "get_payment", description: "Consulta status de um pagamento.", inputSchema: { type: "object", properties: { paymentId: { type: "string" } }, required: ["paymentId"] } },
  { name: "cancel_payment", description: "Cancela pagamento agendado.", inputSchema: { type: "object", properties: { paymentId: { type: "string" } }, required: ["paymentId"] } },
  { name: "refund_payment", description: "Devolve Pix liquidado (total/parcial).", inputSchema: { type: "object", properties: { paymentId: { type: "string" }, amount: { type: "string" } }, required: ["paymentId"] } },
  { name: "adapters_status", description: "Estado dos adaptadores (mock/Efí/Pluggy/mock-bank).", inputSchema: { type: "object", properties: {} } },
];

async function callTool(name: string, a: any) {
  switch (name) {
    case "list_flows": return FLOWS;
    case "list_participants": return participants();
    case "discovery": return discovery();
    case "register_client_dcr": return dcr(a);
    case "create_consent": return createConsent(a);
    case "approve_consent": return approveConsent(a.consentId, { mfa: a.mfa ?? "123456" }) ?? { error: "não encontrado" };
    case "get_accounts": return { accounts: MOCK.accounts, balances: MOCK.balances };
    case "get_transactions": return { transactions: MOCK.transactions };
    case "get_credit_cards": return { cards: MOCK.cards, bills: MOCK.bills };
    case "get_loans": return { loans: MOCK.loans };
    case "get_investments": return { investments: MOCK.investments };
    case "get_identity": return MOCK.identity;
    case "initiate_pix": return createPayment({ type: a.type ?? "immediate", amount: a.amount, currency: "BRL", creditor: { key: a.creditorKey ?? "loja@exemplo.com.br", name: a.creditorName ?? "Loja Exemplo" } });
    case "pix_automatic": return pixAutomatic({ amount: a.amount, creditor: { name: a.creditorName ?? "Streaming Exemplo" } });
    case "create_enrollment_jsr": return createEnrollment(a);
    case "get_payment": return store.payments.get(a.paymentId) ?? { error: "não encontrado" };
    case "cancel_payment": { const p = store.payments.get(a.paymentId); if (!p) return { error: "não encontrado" }; if (p.status === "ACCP") return { error: "já liquidado; use refund" }; p.status = "CANC"; return p; }
    case "refund_payment": { const p = store.payments.get(a.paymentId); if (!p) return { error: "não encontrado" }; p.status = "REFUNDED"; return p; }
    case "adapters_status": return adaptersStatus();
    default: return { error: `tool desconhecida: ${name}` };
  }
}

export async function POST(req: NextRequest) {
  const msg = await req.json().catch(() => ({}));
  const reply = (result: unknown) => NextResponse.json({ jsonrpc: "2.0", id: msg.id ?? null, result });
  if (msg.method === "initialize") return reply({ protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "openfinance-aio", version: "0.1.0" } });
  if (msg.method === "notifications/initialized") return new NextResponse(null, { status: 202 });
  if (msg.method === "ping") return reply({});
  if (msg.method === "tools/list") return reply({ tools: TOOLS });
  if (msg.method === "tools/call") {
    const out = await callTool(msg.params?.name, msg.params?.arguments ?? {});
    return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }], isError: !!(out as any)?.error });
  }
  return NextResponse.json({ jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32601, message: "método não suportado" } });
}
export async function GET() {
  return NextResponse.json({ service: "openfinance-aio MCP", transport: "streamable-http (JSON-RPC POST)", tools: TOOLS.map((t) => t.name), usage: "POST {\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}" });
}
