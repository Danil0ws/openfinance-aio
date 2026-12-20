import { test } from "node:test";
import assert from "node:assert";
import { FLOWS, MOCK, discovery, dcr, createConsent, approveConsent, createPayment, pixAutomatic, createEnrollment, store } from "../lib/core.ts";

test("catálogo cobre dados, pix e consentimento", () => {
  assert.ok(FLOWS.length >= 25);
  for (const g of ["Dados do cliente", "Pagamentos Pix", "Consentimento", "Diretório & Discovery"])
    assert.ok(FLOWS.some((f) => f.group === g), g);
});
test("discovery FAPI-BR tem PAR e escopos gn.opb", () => {
  const d = discovery();
  assert.ok(d.pushed_authorization_request_endpoint);
  assert.ok(d.scopes_supported.includes("gn.opb.payment.pix.send"));
  assert.ok(d.scopes_supported.includes("gn.opb.jwr.enrollment"));
});
test("DCR registra cliente", () => { assert.equal(dcr({ redirectUris: ["https://x/cb"] }).status, "REGISTERED"); });
test("consentimento: criar, MFA errado falha, aprovar emite token", () => {
  const c = createConsent({ permissions: ["ACCOUNTS_READ"] });
  assert.equal(c.status, "AWAITING_AUTHORISATION");
  assert.ok((approveConsent(c.consentId, { mfa: "000000" }) as any).error);
  const ok: any = approveConsent(c.consentId, { user: "user-ok", password: "password-ok", mfa: "123456" });
  assert.equal(ok.status, "AUTHORISED"); assert.ok(ok.accessToken);
});
test("pix imediato liquida com endToEndId; agendado fica SCHEDULED", () => {
  const p: any = createPayment({ type: "immediate", amount: "10.00", creditor: { key: "a@b.com" } });
  assert.equal(p.status, "ACCP"); assert.match(p.endToEndId, /^E\d{8}/);
  const s: any = createPayment({ type: "scheduled", amount: "10.00", schedule: { date: "2027-01-05" } });
  assert.equal(s.status, "SCHEDULED"); assert.equal(s.endToEndId, null);
});
test("JSR exige enrollment; com enrollment paga", () => {
  store.enrollments.clear();
  assert.ok((createPayment({ type: "jsr", amount: "1.00" }) as any).error);
  createEnrollment({ deviceId: "d1" });
  assert.equal((createPayment({ type: "jsr", amount: "1.00" }) as any).status, "ACCP");
});
test("pix automático cria consentimento + cobrança", () => {
  const r: any = pixAutomatic({ amount: "59.90", creditor: { name: "Streaming" } });
  assert.equal(r.automaticConsent.status, "AUTHORISED");
  assert.equal(r.firstPayment.status, "ACCP");
});
test("dados mock completos", () => {
  assert.ok(MOCK.accounts.length && MOCK.transactions.length && MOCK.cards.length && MOCK.loans.length && MOCK.investments.length);
});
