// Adaptadores reais Efí / Pluggy + ambientes sandbox×produção.
// Chamadas reais só acontecem com credenciais via env; sem elas, erro claro
// listando exatamente quais variáveis faltam. Transporte injetável p/ testes.
import https from "node:https";
import { randomUUID } from "node:crypto";

export type EnvName = "sandbox" | "production";
export type ProviderName = "mock" | "efi" | "pluggy" | "mockbank";
export const ENVS: EnvName[] = ["sandbox", "production"];
export const parseEnv = (v: unknown): EnvName => (v === "production" ? "production" : "sandbox");
export const parseProvider = (v: unknown): ProviderName =>
  v === "efi" || v === "pluggy" || v === "mockbank" ? v : "mock";

export type Transport = (req: {
  method: string; url: string; headers: Record<string, string>; body?: string;
  tls?: { pfx?: Buffer; passphrase?: string; cert?: string; key?: string };
}) => Promise<{ status: number; json: any }>;

export const defaultTransport: Transport = (req) =>
  new Promise((resolve, reject) => {
    const u = new URL(req.url);
    const r = https.request(
      { method: req.method, hostname: u.hostname, path: u.pathname + u.search, port: u.port || 443,
        headers: req.headers, ...(req.tls ?? {}), timeout: 20000 },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          let json: any = null;
          try { json = data ? JSON.parse(data) : null; } catch { json = { raw: data.slice(0, 2000) }; }
          resolve({ status: res.statusCode ?? 0, json });
        });
      }
    );
    r.on("error", reject);
    r.on("timeout", () => r.destroy(new Error("timeout")));
    if (req.body) r.write(req.body);
    r.end();
  });

export class ProviderError extends Error {
  status: number; code: string; missing?: string[];
  constructor(status: number, code: string, message: string, missing?: string[]) {
    super(message); this.status = status; this.code = code; this.missing = missing;
  }
}

const P = (env: EnvName) => (env === "production" ? "PRODUCTION" : "SANDBOX");

// ---------- configuração por ambiente (nunca expõe valores) ----------
export function efiConfig(env: EnvName, e: NodeJS.ProcessEnv = process.env) {
  const p = `EFI_${P(env)}_`;
  const cfg = {
    env, clientId: e[p + "CLIENT_ID"] || "", clientSecret: e[p + "CLIENT_SECRET"] || "",
    certP12Base64: e[p + "CERT_P12_BASE64"] || "", certPem: e[p + "CERT_PEM"] || "",
    keyPem: e[p + "KEY_PEM"] || "", certPassword: e[p + "CERT_PASSWORD"] || "",
    baseUrl: e[p + "BASE_URL"] || (env === "production" ? "https://openfinance.api.efipay.com.br" : "https://openfinance-h.api.efipay.com.br"),
  };
  const missing: string[] = [];
  if (!cfg.clientId) missing.push(p + "CLIENT_ID");
  if (!cfg.clientSecret) missing.push(p + "CLIENT_SECRET");
  if (!cfg.certP12Base64 && !(cfg.certPem && cfg.keyPem)) missing.push(p + "CERT_P12_BASE64 (ou " + p + "CERT_PEM + " + p + "KEY_PEM)");
  return { ...cfg, missing, configured: missing.length === 0 };
}
export function pluggyConfig(env: EnvName, e: NodeJS.ProcessEnv = process.env) {
  const p = `PLUGGY_${P(env)}_`;
  const cfg = {
    env, clientId: e[p + "CLIENT_ID"] || "", clientSecret: e[p + "CLIENT_SECRET"] || "",
    baseUrl: e[p + "BASE_URL"] || "https://api.pluggy.ai",
    recipientId: e[p + "RECIPIENT_ID"] || "",
  };
  const missing: string[] = [];
  if (!cfg.clientId) missing.push(p + "CLIENT_ID");
  if (!cfg.clientSecret) missing.push(p + "CLIENT_SECRET");
  return { ...cfg, missing, configured: missing.length === 0 };
}
export function environmentsStatus(e: NodeJS.ProcessEnv = process.env) {
  return {
    environments: ENVS.map((env) => ({
      env,
      label: env === "production" ? "Produção (dinheiro real)" : "Sandbox (testes)",
      providers: {
        mock: { configured: env === "sandbox", note: env === "sandbox" ? "Banco mock embutido, sempre disponível." : "Mock não existe em produção — use Efí ou Pluggy com credenciais." },
        efi: (() => { const c = efiConfig(env, e); return { configured: c.configured, baseUrl: c.baseUrl, missing: c.missing }; })(),
        pluggy: (() => { const c = pluggyConfig(env, e); return { configured: c.configured, baseUrl: c.baseUrl, missing: c.missing, recipientConfigured: !!c.recipientId }; })(),
        mockbank: { configured: !!e.MOCKBANK_BASE_URL, baseUrl: e.MOCKBANK_BASE_URL || null },
      },
    })),
    donation: {
      amountDefault: e.DONATION_AMOUNT || "0.01",
      creditorConfigured: !!(e.DONATION_PIX_KEY || e.DONATION_RECIPIENT_ID),
      note: "Configure DONATION_PIX_KEY/DONATION_CREDITOR_NAME (Efí) ou DONATION_RECIPIENT_ID / PLUGGY_*_RECIPIENT_ID (Pluggy).",
    },
  };
}

// ---------- Efí Open Finance ----------
export class EfiClient {
  private token: { value: string; exp: number } | null = null;
  private env: EnvName; private transport: Transport; private e: NodeJS.ProcessEnv;
  constructor(env: EnvName, transport: Transport = defaultTransport, e: NodeJS.ProcessEnv = process.env) { this.env = env; this.transport = transport; this.e = e; }
  private cfg() {
    const c = efiConfig(this.env, this.e);
    if (!c.configured) throw new ProviderError(503, "efi_not_configured",
      `Efí (${this.env}) sem credenciais. Configure na Vercel: ${c.missing.join(", ")}.`, c.missing);
    return c;
  }
  private tls(c: ReturnType<typeof efiConfig>) {
    if (c.certP12Base64) return { pfx: Buffer.from(c.certP12Base64, "base64"), passphrase: c.certPassword || undefined };
    return { cert: c.certPem.replace(/\\n/g, "\n"), key: c.keyPem.replace(/\\n/g, "\n") };
  }
  async accessToken() {
    const c = this.cfg();
    if (this.token && this.token.exp > Date.now() + 30000) return this.token.value;
    const r = await this.transport({
      method: "POST", url: `${c.baseUrl}/v1/oauth/token`, tls: this.tls(c),
      headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64") },
      body: JSON.stringify({ grant_type: "client_credentials" }),
    });
    if (r.status >= 400 || !r.json?.access_token)
      throw new ProviderError(r.status || 502, "efi_auth_failed", `Efí OAuth falhou (HTTP ${r.status}). Confira client_id/secret, certificado e escopos gn.opb.* da aplicação.`);
    this.token = { value: r.json.access_token, exp: Date.now() + (r.json.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }
  async call(method: string, path: string, body?: unknown, idempotency = false) {
    const c = this.cfg();
    const token = await this.accessToken();
    const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    if (idempotency) headers["x-idempotency-key"] = randomUUID();
    const r = await this.transport({ method, url: c.baseUrl + path, headers, tls: this.tls(c), body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status >= 400) throw new ProviderError(r.status, "efi_error", `Efí ${method} ${path} -> HTTP ${r.status}: ${JSON.stringify(r.json).slice(0, 500)}`);
    return { provider: "efi", env: this.env, status: r.status, data: r.json };
  }
  participants() { return this.call("GET", "/v1/participantes?modalidade=pagamentos"); }
  config(body: unknown) { return this.call("PUT", "/v1/config", body); }
  // Payload Efí: { pagador:{idParticipante,cpf|cnpj}, favorecido:{chave|contaBanco}, pagamento:{valor,infoPagador,idProprio,...} }
  pixPayload(input: any) {
    const creditor = input.creditor ?? {};
    const favorecido = creditor.key
      ? { chave: creditor.key }
      : creditor.bankAccount ? { contaBanco: creditor.bankAccount } : undefined;
    const pagamento: any = { valor: String(input.amount ?? "0.01"), infoPagador: input.remittanceInformation ?? input.description ?? "OpenFinance AIO", idProprio: input.clientPaymentId ?? randomUUID().replace(/-/g, "").slice(0, 20) };
    if (input.type === "scheduled" && input.schedule?.date) pagamento.dataAgendamento = input.schedule.date;
    if (input.type === "recurring" && input.schedule) pagamento.recorrencia = input.schedule.efi ?? { tipo: "mensal", dataInicio: input.schedule.startDate, diaDoMes: input.schedule.dayOfMonth ?? 10, quantidade: input.schedule.occurrences ?? 12 };
    if (input.qrCode) pagamento.qrCode = input.qrCode;
    return {
      pagador: { idParticipante: input.payerParticipantId ?? input.payer?.idParticipante, cpf: input.payerCpf ?? input.payer?.cpf, cnpj: input.payerCnpj ?? input.payer?.cnpj },
      ...(favorecido ? { favorecido } : {}), pagamento,
    };
  }
  initiatePix(input: any) {
    const kind = input.type ?? "immediate";
    const path = kind === "scheduled" ? "/v1/pagamentos-agendados/pix"
      : kind === "recurring" ? "/v1/pagamentos-recorrentes/pix"
      : kind === "jsr" ? "/v1/pagamentos-biometria/pix" : "/v1/pagamentos/pix";
    const payload = kind === "jsr" ? { ...this.pixPayload(input), idVinculo: input.enrollmentId } : this.pixPayload(input);
    return this.call("POST", path, payload, true);
  }
  listPayments(from: string, to: string) { return this.call("GET", `/v1/pagamentos/pix?inicio=${from}&fim=${to}`); }
  refund(paymentId: string, amount?: string) { return this.call("POST", `/v1/pagamentos/pix/${encodeURIComponent(paymentId)}/devolver`, { valor: amount }, true); }
  cancelScheduled(paymentId: string, recurring = false) {
    return this.call("PATCH", `/v1/${recurring ? "pagamentos-recorrentes" : "pagamentos-agendados"}/pix/${encodeURIComponent(paymentId)}/cancelar`, {}, true);
  }
  automaticConsent(body: unknown) { return this.call("POST", "/v1/pagamentos-automaticos/adesao", body, true); }
  automaticPayment(body: unknown) { return this.call("POST", "/v1/pagamentos-automaticos/pix", body, true); }
  biometricEnrollment(body: unknown) { return this.call("POST", "/v1/pagamentos-biometria/vinculos", body, true); }
}

// ---------- Pluggy ----------
export class PluggyClient {
  private apiKey: { value: string; exp: number } | null = null;
  private env: EnvName; private transport: Transport; private e: NodeJS.ProcessEnv;
  constructor(env: EnvName, transport: Transport = defaultTransport, e: NodeJS.ProcessEnv = process.env) { this.env = env; this.transport = transport; this.e = e; }
  private cfg() {
    const c = pluggyConfig(this.env, this.e);
    if (!c.configured) throw new ProviderError(503, "pluggy_not_configured",
      `Pluggy (${this.env}) sem credenciais. Configure na Vercel: ${c.missing.join(", ")} (dashboard.pluggy.ai).`, c.missing);
    return c;
  }
  async auth() {
    const c = this.cfg();
    if (this.apiKey && this.apiKey.exp > Date.now() + 30000) return this.apiKey.value;
    const r = await this.transport({ method: "POST", url: `${c.baseUrl}/auth`, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: c.clientId, clientSecret: c.clientSecret }) });
    if (r.status >= 400 || !r.json?.apiKey)
      throw new ProviderError(r.status || 502, "pluggy_auth_failed", `Pluggy /auth falhou (HTTP ${r.status}). Confira PLUGGY_${P(this.env)}_CLIENT_ID/SECRET.`);
    this.apiKey = { value: r.json.apiKey, exp: Date.now() + 110 * 60 * 1000 };
    return this.apiKey.value;
  }
  async call(method: string, path: string, body?: unknown) {
    const c = this.cfg();
    const key = await this.auth();
    const r = await this.transport({ method, url: c.baseUrl + path, headers: { "Content-Type": "application/json", "X-API-KEY": key }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.status >= 400) throw new ProviderError(r.status, "pluggy_error", `Pluggy ${method} ${path} -> HTTP ${r.status}: ${JSON.stringify(r.json).slice(0, 500)}`);
    return { provider: "pluggy", env: this.env, status: r.status, data: r.json };
  }
  connectToken(body: any = {}) { return this.call("POST", "/connect_token", { clientUserId: body.clientUserId ?? "openfinance-aio", ...(body.itemId ? { itemId: body.itemId } : {}) }); }
  connectors() { return this.call("GET", "/connectors?countries=BR&types=PERSONAL_BANK,BUSINESS_BANK"); }
  createItem(body: any) { return this.call("POST", "/items", body); }
  getItem(itemId: string) { return this.call("GET", `/items/${encodeURIComponent(itemId)}`); }
  accounts(itemId: string) { return this.call("GET", `/accounts?itemId=${encodeURIComponent(itemId)}`); }
  transactions(accountId: string) { return this.call("GET", `/transactions?accountId=${encodeURIComponent(accountId)}`); }
  investments(itemId: string) { return this.call("GET", `/investments?itemId=${encodeURIComponent(itemId)}`); }
  loans(itemId: string) { return this.call("GET", `/loans?itemId=${encodeURIComponent(itemId)}`); }
  identity(itemId: string) { return this.call("GET", `/identity?itemId=${encodeURIComponent(itemId)}`); }
  bills(accountId: string) { return this.call("GET", `/bills?accountId=${encodeURIComponent(accountId)}`); }
  createRecipient(body: unknown) { return this.call("POST", "/payments/recipients", body); }
  createCustomer(body: unknown) { return this.call("POST", "/payments/customers", body); }
  paymentRequest(input: any) {
    const c = this.cfg();
    const recipientId = input.recipientId ?? c.recipientId;
    if (!recipientId) throw new ProviderError(422, "recipient_missing",
      `Pluggy exige recipientId (conta recebedora). Crie em POST /api/v1/pluggy/recipients ou configure PLUGGY_${P(this.env)}_RECIPIENT_ID.`);
    const path = input.type === "automatic" ? "/payments/requests/automatic-pix"
      : input.type === "jsr" ? "/payments/requests/pix-biometric" : "/payments/requests";
    const body: any = { amount: Number(input.amount ?? "0.01"), recipientId, description: input.description ?? "OpenFinance AIO",
      isSandbox: this.env === "sandbox", ...(input.customerId ? { customerId: input.customerId } : {}),
      ...(input.clientPaymentId ? { clientPaymentId: input.clientPaymentId } : {}),
      ...(input.schedule ? { schedule: input.schedule } : {}),
      ...(input.callbackUrls ? { callbackUrls: input.callbackUrls } : {}) };
    if (input.type === "automatic") { body.fixedAmount = Number(input.amount ?? "0.01"); delete body.amount; Object.assign(body, input.automatic ?? {}); }
    return this.call("POST", path, body);
  }
  getPaymentRequest(id: string) { return this.call("GET", `/payments/requests/${encodeURIComponent(id)}`); }
}

// ---------- auditoria + planos + API keys da ferramenta ----------
type Audit = { at: string; env: EnvName; provider: string; action: string; amount?: string; result: string };
const g = globalThis as any;
export const auditLog: Audit[] = g.__ofaioAudit ?? (g.__ofaioAudit = []);
export function audit(env: EnvName, provider: string, action: string, result: string, amount?: string) {
  auditLog.unshift({ at: new Date().toISOString(), env, provider, action, amount, result });
  if (auditLog.length > 200) auditLog.length = 200;
}

export const PLANS = [
  { id: "free", name: "Free Sandbox", price: "R$ 0", callsPerDay: 200, apiKeys: 1, environments: ["sandbox"], features: ["Banco mock embutido", "Playground + MCP", "Doação de teste R$ 0,01 (sandbox)"] },
  { id: "dev", name: "Dev", price: "R$ 29/mês (estrutura, sem cobrança ativa)", callsPerDay: 5000, apiKeys: 5, environments: ["sandbox", "production"], features: ["Adaptadores Efí/Pluggy com suas credenciais", "Auditoria por ambiente", "Rate limit maior"] },
  { id: "pro", name: "Pro", price: "R$ 99/mês (estrutura, sem cobrança ativa)", callsPerDay: 50000, apiKeys: 25, environments: ["sandbox", "production"], features: ["Tudo do Dev", "Múltiplas chaves/equipes", "Suporte prioritário"] },
];
const keys: Map<string, { plan: string; createdAt: string; calls: Map<string, number> }> = g.__ofaioKeys ?? (g.__ofaioKeys = new Map());
export function createApiKey(plan = "free") {
  const p = PLANS.find((x) => x.id === plan) ?? PLANS[0];
  const key = "ofaio_" + randomUUID().replace(/-/g, "");
  keys.set(key, { plan: p.id, createdAt: new Date().toISOString(), calls: new Map() });
  return { apiKey: key, plan: p.id, callsPerDay: p.callsPerDay, note: "Guarde a chave: ela não é exibida de novo. Estado em memória nesta versão (sem banco) — reinicia em cold start." };
}
export function checkRateLimit(apiKey: string | null): { plan: string; remaining: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (!apiKey) { // anônimo = free compartilhado por instância
    const rec = keys.get("__anon") ?? { plan: "free", createdAt: today, calls: new Map() };
    keys.set("__anon", rec);
    const n = (rec.calls.get(today) ?? 0) + 1; rec.calls.set(today, n);
    if (n > PLANS[0].callsPerDay) throw new ProviderError(429, "rate_limited", "Limite diário do plano Free atingido. Gere uma API key em POST /api/v1/keys.");
    return { plan: "free-anon", remaining: PLANS[0].callsPerDay - n };
  }
  const rec = keys.get(apiKey);
  if (!rec) throw new ProviderError(401, "invalid_api_key", "API key da ferramenta inválida. Gere uma em POST /api/v1/keys.");
  const limit = PLANS.find((p) => p.id === rec.plan)!.callsPerDay;
  const n = (rec.calls.get(today) ?? 0) + 1; rec.calls.set(today, n);
  if (n > limit) throw new ProviderError(429, "rate_limited", `Limite diário do plano ${rec.plan} (${limit}) atingido.`);
  return { plan: rec.plan, remaining: limit - n };
}
