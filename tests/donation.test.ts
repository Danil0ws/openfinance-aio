import { test } from "node:test";
import assert from "node:assert";
import { createDonation, approveDonation, cancelDonation, refundDonation, detectKeyType, donationEfiPayload, DONATION_SCOPES } from "../lib/core.ts";

test("doação mock: PDNG -> aprovação MFA -> ACCP com endToEndId e timeline", () => {
  const d: any = createDonation({ amount: "0.01", creditor: { key: "loja@exemplo.com.br", name: "Loja" }, payer: { name: "Pagador", document: "123.456.789-01", participantId: "p-1", participantName: "Banco X" }, description: "Doação" });
  assert.equal(d.status, "PDNG"); assert.equal(d.currentStep, 3);
  assert.equal(d.requestPayload.pagador.idParticipante, "p-1");
  assert.equal(d.requestPayload.favorecido.tipoChave, "EMAIL");
  assert.equal(d.requestPayload.pagamento.valor, "0.01");
  assert.ok((approveDonation(d.donationId, { user: "user-ok", mfa: "000000" }) as any).error);
  const ok: any = approveDonation(d.donationId, { user: "user-ok", password: "password-ok", mfa: "123456" });
  assert.equal(ok.status, "ACCP"); assert.match(ok.endToEndId, /^E\d{8}/);
  assert.ok(ok.timeline.some((t: any) => t.status === "AUTHORISED"));
  const r: any = refundDonation(d.donationId, {});
  assert.equal(r.status, "REFUNDED");
});
test("doação recusada vira RJCT; agendada aprovada fica SCHEDULED e cancela", () => {
  const d: any = createDonation({ amount: "0.01", creditor: { key: "12345678901" }, payer: {} });
  assert.equal((approveDonation(d.donationId, { decision: "reject" }) as any).status, "RJCT");
  const s: any = createDonation({ amount: "5.00", type: "scheduled", schedule: { date: "2027-01-05" }, creditor: { key: "+5519999999999" }, payer: {} });
  assert.equal(s.requestPayload.pagamento.dataAgendamento, "2027-01-05");
  assert.equal((approveDonation(s.donationId, { mfa: "123456" }) as any).status, "SCHEDULED");
  assert.equal((cancelDonation(s.donationId) as any).status, "CANC");
});
test("validação e tipos de chave", () => {
  assert.ok((createDonation({ amount: "0" }) as any).error);
  assert.ok((createDonation({ amount: "1", type: "scheduled" }) as any).error);
  assert.equal(detectKeyType("a@b.com"), "EMAIL");
  assert.equal(detectKeyType("123.456.789-01"), "CPF");
  assert.equal(detectKeyType("12.345.678/0001-90"), "CNPJ");
  assert.equal(detectKeyType("+5519999999999"), "PHONE");
  assert.equal(detectKeyType("550e8400-e29b-41d4-a716-446655440000"), "EVP");
  assert.ok(DONATION_SCOPES.includes("gn.opb.payment.pix.send"));
  const p = donationEfiPayload({ amount: "0.01", type: "recurring", schedule: { startDate: "2027-01-10", frequency: "MONTHLY", occurrences: 6 }, creditor: { key: "a@b.com" }, payer: { document: "12345678000190" } });
  assert.equal(p.pagador.cnpj, "12345678000190");
  assert.equal(p.pagamento.recorrencia.quantidade, 6);
});
