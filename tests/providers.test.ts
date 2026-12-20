import { test } from "node:test";
import assert from "node:assert";
import { EfiClient, PluggyClient, ProviderError, environmentsStatus, createApiKey, checkRateLimit, PLANS, type Transport } from "../lib/providers.ts";

const efiEnv = {
  EFI_SANDBOX_CLIENT_ID: "id-sandbox", EFI_SANDBOX_CLIENT_SECRET: "secret-sandbox",
  EFI_SANDBOX_CERT_P12_BASE64: Buffer.from("fake-p12").toString("base64"),
  EFI_PRODUCTION_CLIENT_ID: "id-prod", EFI_PRODUCTION_CLIENT_SECRET: "secret-prod",
  EFI_PRODUCTION_CERT_PEM: "-----BEGIN CERTIFICATE-----\\nX\\n-----END CERTIFICATE-----",
  EFI_PRODUCTION_KEY_PEM: "-----BEGIN PRIVATE KEY-----\\nY\\n-----END PRIVATE KEY-----",
} as any;
const pluggyEnv = {
  PLUGGY_SANDBOX_CLIENT_ID: "pid", PLUGGY_SANDBOX_CLIENT_SECRET: "psecret",
  PLUGGY_SANDBOX_RECIPIENT_ID: "rec-123",
} as any;

function fakeTransport(responses: Record<string, any>, seen: any[] = []): Transport {
  return async (req) => {
    seen.push(req);
    const key = Object.keys(responses).find((k) => req.url.includes(k));
    const r = key ? responses[key] : { status: 404, json: {} };
    return typeof r === "function" ? r(req) : r;
  };
}

test("Efí sandbox: OAuth Basic + mTLS pfx, Pix imediato com idempotency e payload pagador/favorecido", async () => {
  const seen: any[] = [];
  const t = fakeTransport({
    "/v1/oauth/token": { status: 200, json: { access_token: "tok", expires_in: 3600 } },
    "/v1/pagamentos/pix": { status: 201, json: { identificadorPagamento: "urn:efi:abc", redirectURI: "https://banco/consentir" } },
  }, seen);
  const c = new EfiClient("sandbox", t, efiEnv);
  const r: any = await c.initiatePix({ type: "immediate", amount: "0.01", payerParticipantId: "part-1", payerCpf: "12345678901", creditor: { key: "doacao@exemplo.com" } });
  assert.equal(r.data.identificadorPagamento, "urn:efi:abc");
  assert.match(seen[0].url, /openfinance-h\.api\.efipay\.com\.br\/v1\/oauth\/token/);
  assert.equal(seen[0].headers.Authorization, "Basic " + Buffer.from("id-sandbox:secret-sandbox").toString("base64"));
  assert.ok(Buffer.isBuffer(seen[0].tls.pfx));
  const body = JSON.parse(seen[1].body);
  assert.equal(body.pagador.idParticipante, "part-1");
  assert.equal(body.favorecido.chave, "doacao@exemplo.com");
  assert.equal(body.pagamento.valor, "0.01");
  assert.ok(seen[1].headers["x-idempotency-key"].length >= 36);
  assert.equal(seen[1].headers.Authorization, "Bearer tok");
});

test("Efí produção usa host e credenciais de produção, separados do sandbox", async () => {
  const seen: any[] = [];
  const t = fakeTransport({ "/v1/oauth/token": { status: 200, json: { access_token: "tokp", expires_in: 3600 } }, "/v1/participantes": { status: 200, json: [] } }, seen);
  await new EfiClient("production", t, efiEnv).participants();
  assert.match(seen[0].url, /^https:\/\/openfinance\.api\.efipay\.com\.br\//);
  assert.equal(seen[0].headers.Authorization, "Basic " + Buffer.from("id-prod:secret-prod").toString("base64"));
  assert.ok(seen[0].tls.cert.includes("\n"));
});

test("Efí agendado/recorrente/automático/JSR/devolução/cancelamento batem nos endpoints certos", async () => {
  const seen: any[] = [];
  const t = fakeTransport({ "/v1/oauth/token": { status: 200, json: { access_token: "t", expires_in: 3600 } }, "/v1/": { status: 200, json: { ok: true } } }, seen);
  const c = new EfiClient("sandbox", t, efiEnv);
  await c.initiatePix({ type: "scheduled", amount: "10.00", schedule: { date: "2027-01-05" }, creditor: { key: "a@b.com" } });
  await c.initiatePix({ type: "recurring", amount: "10.00", schedule: { startDate: "2027-01-10", occurrences: 6 }, creditor: { key: "a@b.com" } });
  await c.automaticConsent({}); await c.biometricEnrollment({});
  await c.refund("urn:efi:abc", "0.01"); await c.cancelScheduled("urn:efi:abc");
  const urls = seen.slice(1).map((s) => s.method + " " + new URL(s.url).pathname);
  assert.deepEqual(urls, [
    "POST /v1/pagamentos-agendados/pix", "POST /v1/pagamentos-recorrentes/pix",
    "POST /v1/pagamentos-automaticos/adesao", "POST /v1/pagamentos-biometria/vinculos",
    "POST /v1/pagamentos/pix/urn%3Aefi%3Aabc/devolver", "PATCH /v1/pagamentos-agendados/pix/urn%3Aefi%3Aabc/cancelar",
  ]);
  assert.equal(JSON.parse(seen[1].body).pagamento.dataAgendamento, "2027-01-05");
  assert.equal(JSON.parse(seen[2].body).pagamento.recorrencia.quantidade, 6);
});

test("sem credenciais: erro 503 listando envs exatas do ambiente", async () => {
  await assert.rejects(() => new EfiClient("production", fakeTransport({}), {} as any).participants(),
    (e: any) => e instanceof ProviderError && e.status === 503 && e.missing.includes("EFI_PRODUCTION_CLIENT_ID"));
  await assert.rejects(() => new PluggyClient("sandbox", fakeTransport({}), {} as any).connectToken(),
    (e: any) => e.status === 503 && e.missing.includes("PLUGGY_SANDBOX_CLIENT_SECRET"));
});

test("Pluggy: /auth -> X-API-KEY, connect token, dados e payment request sandbox R$0,01", async () => {
  const seen: any[] = [];
  const t = fakeTransport({
    "/auth": { status: 200, json: { apiKey: "pluggy-key" } },
    "/connect_token": { status: 200, json: { accessToken: "ct" } },
    "/accounts": { status: 200, json: { results: [{ id: "acc1" }] } },
    "/payments/requests": { status: 200, json: { id: "pr1", paymentUrl: "https://pay.pluggy.ai/pr1" } },
  }, seen);
  const c = new PluggyClient("sandbox", t, pluggyEnv);
  await c.connectToken({}); await c.accounts("item-1");
  const pay: any = await c.paymentRequest({ amount: "0.01", description: "Doação" });
  assert.equal(pay.data.paymentUrl, "https://pay.pluggy.ai/pr1");
  assert.deepEqual(JSON.parse(seen[0].body), { clientId: "pid", clientSecret: "psecret" });
  assert.equal(seen[1].headers["X-API-KEY"], "pluggy-key");
  const body = JSON.parse(seen.at(-1).body);
  assert.equal(body.amount, 0.01); assert.equal(body.recipientId, "rec-123"); assert.equal(body.isSandbox, true);
});

test("ambientes: status separa sandbox/produção sem vazar valores", () => {
  const s: any = environmentsStatus({ ...efiEnv, ...pluggyEnv, DONATION_PIX_KEY: "x@y.com" });
  const sb = s.environments.find((e: any) => e.env === "sandbox");
  const pr = s.environments.find((e: any) => e.env === "production");
  assert.equal(sb.providers.efi.configured, true);
  assert.equal(sb.providers.mock.configured, true);
  assert.equal(pr.providers.mock.configured, false);
  assert.equal(pr.providers.pluggy.configured, false);
  assert.ok(!JSON.stringify(s).includes("secret"));
  assert.equal(s.donation.amountDefault, "0.01");
});

test("planos + API key + rate limit", () => {
  assert.equal(PLANS.length, 3);
  const k = createApiKey("dev");
  assert.match(k.apiKey, /^ofaio_/);
  assert.equal(checkRateLimit(k.apiKey).plan, "dev");
  assert.throws(() => checkRateLimit("ofaio_invalida"), (e: any) => e.status === 401);
});
