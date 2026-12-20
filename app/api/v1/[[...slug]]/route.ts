import { NextRequest, NextResponse } from "next/server";
import { FLOWS, MOCK, store, adaptersStatus, discovery, dcr, createConsent, approveConsent, createPayment, pixAutomatic, createEnrollment, participants } from "@/lib/core";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) => NextResponse.json(data as any, { status, headers: { "x-openfinance-aio-mode": process.env.OF_ADAPTER || "mock" } });

async function handle(req: NextRequest, slug: string[]) {
  const path = slug.join("/");
  const body = req.method === "GET" || req.method === "DELETE" ? {} : await req.json().catch(() => ({}));
  if (path === "health" || path === "") return json({ ok: true, service: "openfinance-aio", version: "0.1.0", mode: process.env.OF_ADAPTER || "mock", flows: FLOWS.length, docs: "/api/v1/openapi.json", mcp: "/api/mcp" });
  if (path === "flows") return json({ flows: FLOWS });
  if (path === "participants") return json(await participants());
  if (path === "discovery") return json(discovery());
  if (path === "adapters") return json(adaptersStatus());
  if (path === "dcr/register" && req.method === "POST") return json(dcr(body), 201);
  if (path === "openapi.json") return json(openapi());
  if (path === "consents" && req.method === "POST") return json(createConsent(body), 201);
  const cm = path.match(/^consents\/(.+?)(\/approve)?$/);
  if (cm) {
    const cid = decodeURIComponent(cm[1]);
    if (cm[2] && req.method === "POST") { const r = approveConsent(cid, body); return r ? json(r, (r as any).error ? 401 : 200) : json({ error: "consentimento não encontrado" }, 404); }
    const c = store.consents.get(cid);
    if (!c) return json({ error: "consentimento não encontrado" }, 404);
    if (req.method === "DELETE") { c.status = "REVOKED"; return json({ consentId: cid, status: "REVOKED" }); }
    return json(c);
  }
  if (path.startsWith("data/")) {
    const key = path.slice(5);
    const map: Record<string, unknown> = {
      identity: MOCK.identity, accounts: { accounts: MOCK.accounts }, "accounts/balances": { balances: MOCK.balances },
      "accounts/transactions": { transactions: MOCK.transactions }, "credit-cards": { creditCards: MOCK.cards },
      "credit-cards/bills": { bills: MOCK.bills }, loans: { loans: MOCK.loans }, investments: { investments: MOCK.investments },
      exchange: MOCK.exchange, insurance: { policies: MOCK.insurance }, pension: { plans: MOCK.pension },
    };
    return key in map ? json({ mode: "mock", ...(map[key] as object) }) : json({ error: "recurso de dados desconhecido", available: Object.keys(map) }, 404);
  }
  if (path === "enrollments" && req.method === "POST") return json(createEnrollment(body), 201);
  if (path === "payments/pix" && req.method === "POST") { const r: any = createPayment(body); return json(r, r.error ? 422 : 201); }
  if (path === "payments/pix-automatic" && req.method === "POST") return json(pixAutomatic(body), 201);
  const pm = path.match(/^payments\/(.+?)(\/cancel|\/refund)?$/);
  if (pm) {
    const p = store.payments.get(decodeURIComponent(pm[1]));
    if (!p) return json({ error: "pagamento não encontrado" }, 404);
    if (pm[2] === "/cancel") { if (p.status === "ACCP") return json({ error: "pagamento já liquidado não pode ser cancelado; use devolução" }, 422); p.status = "CANC"; return json(p); }
    if (pm[2] === "/refund") { p.status = "REFUNDED"; p.refund = { amount: body?.amount ?? p.amount, reason: body?.reason ?? "MD06", refundId: "ref-" + Math.random().toString(36).slice(2, 10) }; return json(p); }
    return json(p);
  }
  return json({ error: "rota não encontrada", path: "/api/v1/" + path, hint: "GET /api/v1/flows lista tudo" }, 404);
}

function openapi() {
  const paths: Record<string, any> = {};
  for (const f of FLOWS) {
    const p = f.path.replace("{consentId}", "{id}").replace("{paymentId}", "{id}");
    paths[p] = paths[p] ?? {};
    paths[p][f.method.toLowerCase()] = { summary: f.title, description: f.desc, responses: { "200": { description: "OK" } } };
  }
  return { openapi: "3.1.0", info: { title: "OpenFinance AIO API", version: "0.1.0", description: "Playground/API de Open Finance Brasil (sandbox mock por padrão; adaptadores Efí/Pluggy/mock-bank por env)." }, servers: [{ url: "/api/v1" }], paths };
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ slug?: string[] }> }) { return handle(req, (await ctx.params).slug ?? []); }
export async function POST(req: NextRequest, ctx: { params: Promise<{ slug?: string[] }> }) { return handle(req, (await ctx.params).slug ?? []); }
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ slug?: string[] }> }) { return handle(req, (await ctx.params).slug ?? []); }
