import { NextRequest, NextResponse } from "next/server";
import { FLOWS, MOCK, store, adaptersStatus, discovery, dcr, createConsent, approveConsent, createPayment, pixAutomatic, createEnrollment, participants, createDonation, approveDonation, getDonation, cancelDonation, refundDonation, DONATION_SCOPES, DONATION_STEPS, SETTLEMENT, donationEfiPayload } from "@/lib/core";
import { parseEnv, parseProvider, environmentsStatus, EfiClient, PluggyClient, ProviderError, audit, auditLog, PLANS, createApiKey, checkRateLimit, type EnvName, type ProviderName } from "@/lib/providers";

export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200, env: EnvName = "sandbox", provider: ProviderName = "mock") =>
  NextResponse.json(data as any, { status, headers: { "x-openfinance-aio-env": env, "x-openfinance-aio-provider": provider } });
const MONEY = /payments|donations|enrollments|refund|cancel/;

async function handle(req: NextRequest, slug: string[]) {
  const path = slug.join("/");
  const body = req.method === "GET" || req.method === "DELETE" ? {} : await req.json().catch(() => ({}));
  const q = req.nextUrl.searchParams;
  const env = parseEnv(body?.env ?? q.get("env"));
  const provider = parseProvider(body?.provider ?? q.get("provider"));
  const J = (d: unknown, st = 200) => json(d, st, env, provider);
  try { checkRateLimit(req.headers.get("x-api-key")); } catch (e: any) { return J({ error: e.message, code: e.code }, e.status ?? 429); }
  if (env === "production" && provider === "mock" && path !== "health" && path !== "environments" && path !== "participants")
    return J({ error: "Mock não existe em produção. Use provider=efi ou provider=pluggy com credenciais de produção configuradas.", code: "mock_not_in_production" }, 422);
  if (env === "production" && req.method === "POST" && MONEY.test(path)) {
    const confirmed = body?.confirmProduction === true || req.headers.get("x-confirm-production") === "CONFIRMO";
    if (!confirmed) return J({ error: "Trava de produção: esta chamada pode mover dinheiro real. Reenvie com confirmProduction:true (ou header x-confirm-production: CONFIRMO) após conferir valor e recebedor.", code: "production_confirmation_required", env, provider }, 428);
  }
  const wrap = async (action: string, fn: () => Promise<unknown>, amount?: string) => {
    try { const r = await fn(); audit(env, provider, action, "ok", amount); return J(r); }
    catch (e: any) { audit(env, provider, action, "erro: " + (e.code ?? e.message), amount);
      return J({ error: e.message, code: e.code ?? "provider_error", missing: e.missing, env, provider }, e.status ?? 502); }
  };
  if (path === "environments") return J(environmentsStatus());
  if (path === "plans") return J({ plans: PLANS, note: "Planos da ferramenta (estrutura pronta, sem cobrança ativa). Efí e Pluggy têm planos/contratos próprios — esta ferramenta não revende acesso a eles; você usa suas credenciais." });
  if (path === "keys" && req.method === "POST") return J(createApiKey(body?.plan), 201);
  if (path === "audit") return J({ audit: auditLog.filter((a) => !q.get("env") || a.env === q.get("env")) });
  const dm = path.match(/^donations\/(.+?)(\/(approve|cancel|refund))?$/);
  if (dm) {
    const did = decodeURIComponent(dm[1]);
    if (provider !== "mock") {
      if (provider === "efi" && dm[3] === "refund") return wrap("donation.efi.refund", () => new EfiClient(env).refund(did, body?.amount), body?.amount);
      if (provider === "efi" && dm[3] === "cancel") return wrap("donation.efi.cancel", () => new EfiClient(env).cancelScheduled(did, !!body?.recurring));
      if (provider === "pluggy" && !dm[3]) return wrap("donation.pluggy.get", () => new PluggyClient(env).getPaymentRequest(did));
      return J({ error: "Aprovação simulada só existe no mock. Via Efí/Pluggy o pagador aprova no banco detentor (redirect retornado na iniciação); consulte o status pelo id do pagamento.", code: "approval_at_payer_bank", env, provider }, 422);
    }
    const fn = dm[3] === "approve" ? () => approveDonation(did, body) : dm[3] === "cancel" ? () => cancelDonation(did)
      : dm[3] === "refund" ? () => refundDonation(did, body) : () => getDonation(did);
    const r: any = fn();
    if (!r) return J({ error: "doação não encontrada" }, 404);
    audit(env, provider, "donation." + (dm[3] ?? "get"), r.error ? "erro" : "ok", r.amount);
    return J({ donation: true, env, provider, settlement: SETTLEMENT.mock, ...r }, r.error ? 422 : 200);
  }
  if (path === "donations" && req.method === "POST") {
    const amount = String(body?.amount ?? process.env.DONATION_AMOUNT ?? "0.01");
    const creditor = body?.creditor ?? (process.env.DONATION_PIX_KEY ? { key: process.env.DONATION_PIX_KEY, name: process.env.DONATION_CREDITOR_NAME || "Doação" } : undefined);
    const type = ["scheduled", "recurring"].includes(body?.type) ? body.type : "immediate";
    const input = { ...body, type, amount, creditor, description: body?.description ?? "Doação de teste OpenFinance AIO", remittanceInformation: body?.description ?? "Doação de teste" };
    const meta = { donation: true, env, provider, amount, type, scopes: DONATION_SCOPES, steps: DONATION_STEPS, settlement: SETTLEMENT[provider as keyof typeof SETTLEMENT] ?? SETTLEMENT.mock, requestPayload: donationEfiPayload(input) };
    if (provider === "efi") return wrap("donation.efi", async () => ({ ...meta, approval: { mode: "redirect_banco_pagador", note: "Redirecione o pagador para a redirectURI retornada pela Efí; ele aprova no banco detentor e o valor liquida na conta Efí do recebedor." }, result: await new EfiClient(env).initiatePix(input) }), amount);
    if (provider === "pluggy") return wrap("donation.pluggy", async () => ({ ...meta, approval: { mode: "redirect_banco_pagador", note: "A Pluggy retorna a URL de autorização; o pagador aprova no banco detentor e o valor vai ao recipient configurado." }, result: await new PluggyClient(env).paymentRequest({ ...input, recipientId: body?.recipientId ?? process.env.DONATION_RECIPIENT_ID }) }), amount);
    const d: any = createDonation(input);
    audit(env, provider, "donation.mock.create", d.error ? "erro" : "ok", amount);
    return J({ ...meta, ...d, note: "Jornada simulada completa: aprove na etapa 3 (user-ok/password-ok/MFA 123456) para liquidar. Para R$ 0,01 real: provider=efi ou pluggy + env=production + confirmProduction:true + credenciais." }, d.error ? 422 : 201);
  }
  if (path === "connect/token" && req.method === "POST") {
    if (provider === "pluggy") return wrap("connect.token", () => new PluggyClient(env).connectToken(body));
    return J({ provider: "mock", env, connectToken: "mock-connect-token", sandboxUser: { user: "user-ok", password: "password-ok", mfa: "123456" }, note: "Demonstração sandbox. Com provider=pluggy e credenciais, retorna o connect token real p/ o widget Pluggy Connect." });
  }
  if (path.startsWith("pluggy/")) {
    const c = new PluggyClient(env); const sub = path.slice(7);
    if (sub === "connectors") return wrap("pluggy.connectors", () => c.connectors());
    if (sub === "items" && req.method === "POST") return wrap("pluggy.items.create", () => c.createItem(body));
    if (sub === "recipients" && req.method === "POST") return wrap("pluggy.recipients.create", () => c.createRecipient(body));
    if (sub === "customers" && req.method === "POST") return wrap("pluggy.customers.create", () => c.createCustomer(body));
    const im = sub.match(/^items\/(.+)$/); if (im) return wrap("pluggy.items.get", () => c.getItem(decodeURIComponent(im[1])));
    return J({ error: "rota pluggy desconhecida", sub }, 404);
  }
  if (provider === "efi" && path === "participants" && q.get("source") === "efi") return wrap("efi.participants", () => new EfiClient(env).participants());
  if (provider === "pluggy" && path.startsWith("data/")) {
    const c = new PluggyClient(env); const itemId = q.get("itemId") ?? body?.itemId ?? ""; const accountId = q.get("accountId") ?? "";
    const need = (v: string, n: string) => { if (!v) throw new ProviderError(422, "missing_param", `Pluggy real exige ?${n}= (conecte uma conta antes).`); };
    const key = path.slice(5);
    return wrap("pluggy.data." + key, async () => {
      if (key === "accounts" || key === "accounts/balances") { need(itemId, "itemId"); return c.accounts(itemId); }
      if (key === "accounts/transactions") { need(accountId, "accountId"); return c.transactions(accountId); }
      if (key === "credit-cards") { need(itemId, "itemId"); return c.accounts(itemId); }
      if (key === "credit-cards/bills") { need(accountId, "accountId"); return c.bills(accountId); }
      if (key === "investments") { need(itemId, "itemId"); return c.investments(itemId); }
      if (key === "loans") { need(itemId, "itemId"); return c.loans(itemId); }
      if (key === "identity") { need(itemId, "itemId"); return c.identity(itemId); }
      throw new ProviderError(404, "not_supported", `Dados '${key}' não mapeados na Pluggy nesta ferramenta.`);
    });
  }
  if (provider !== "mock" && (path === "payments/pix" || path === "payments/pix-automatic" || path === "enrollments") && req.method === "POST") {
    const amount = String(body?.amount ?? "");
    if (provider === "efi") { const c = new EfiClient(env);
      if (path === "enrollments") return wrap("efi.enrollment", () => c.biometricEnrollment(body));
      if (path === "payments/pix-automatic") return wrap("efi.automatic", () => c.automaticConsent(body), amount);
      return wrap("efi.pix." + (body?.type ?? "immediate"), () => c.initiatePix(body), amount); }
    const c = new PluggyClient(env);
    if (path === "enrollments") return wrap("pluggy.jsr", () => c.paymentRequest({ ...body, type: "jsr" }), amount);
    return wrap("pluggy.payment", () => c.paymentRequest({ ...body, type: path.endsWith("automatic") ? "automatic" : body?.type }), amount);
  }
  if (provider !== "mock") {
    const pm2 = path.match(/^payments\/(.+?)(\/cancel|\/refund)?$/);
    if (pm2) { const pid = decodeURIComponent(pm2[1]);
      if (provider === "efi") { const c = new EfiClient(env);
        if (pm2[2] === "/refund") return wrap("efi.refund", () => c.refund(pid, body?.amount), body?.amount);
        if (pm2[2] === "/cancel") return wrap("efi.cancel", () => c.cancelScheduled(pid, !!body?.recurring));
        const today = new Date().toISOString().slice(0, 10);
        return wrap("efi.payments.list", () => c.listPayments(q.get("from") ?? today, q.get("to") ?? today)); }
      return wrap("pluggy.payment.get", () => new PluggyClient(env).getPaymentRequest(pid)); }
  }
  if (path === "health" || path === "") return json({ ok: true, service: "openfinance-aio", version: "0.2.0", env, provider, environments: "/api/v1/environments", flows: FLOWS.length, docs: "/api/v1/openapi.json", mcp: "/api/mcp" });
  if (path === "flows") return json({ flows: FLOWS });
  if (path === "participants") return J(await participants(env));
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
