// Núcleo do OpenFinance AIO: catálogo de fluxos, banco mock embutido e lógica
// de consentimento/pagamentos. Implementação original, sem código de terceiros.
// Estado em memória (sandbox): reinicia a cada cold start — proposital.

export type Flow = {
  id: string; group: string; title: string; method: string; path: string;
  desc: string; scopes?: string[]; body?: Record<string, unknown>;
  phase: string; real: "mock" | "publico" | "adaptador";
};

export const FLOWS: Flow[] = [
  // Diretório / discovery / DCR
  { id: "participants", group: "Diretório & Discovery", title: "Participantes do Open Finance", method: "GET", path: "/api/v1/participants", desc: "Diretório oficial de participantes do ambiente selecionado (sandbox ou produção), com fallback mock rotulado se a fonte estiver fora.", phase: "Fase 1 · dados abertos", real: "publico" },
  { id: "discovery", group: "Diretório & Discovery", title: "Discovery (OIDC/FAPI-BR)", method: "GET", path: "/api/v1/discovery", desc: "Documento .well-known/openid-configuration do banco mock: endpoints, escopos, PAR, mTLS.", phase: "Infraestrutura", real: "mock" },
  { id: "dcr", group: "Diretório & Discovery", title: "DCR — registro dinâmico de cliente", method: "POST", path: "/api/v1/dcr/register", desc: "Simula Dynamic Client Registration com SSA do diretório (como no mock-bank da Raidiam).", phase: "Infraestrutura", real: "mock", body: { softwareStatement: "ssa-mock-eyJhbGciOiJQUzI1NiJ9...", redirectUris: ["https://app.exemplo.com.br/callback"], scopes: ["openid", "accounts", "payments"] } },
  { id: "adapters", group: "Diretório & Discovery", title: "Adaptadores configurados", method: "GET", path: "/api/v1/adapters", desc: "Estado dos adaptadores por env: mock, Efí, Pluggy e mock-bank externo (sem expor segredos).", phase: "Infraestrutura", real: "mock" },
  // Consentimento
  { id: "consent-create", group: "Consentimento", title: "Criar consentimento de dados", method: "POST", path: "/api/v1/consents", desc: "Cria consentimento (Fase 2) com permissões granulares e validade; retorna URL de aprovação simulada do banco.", phase: "Fase 2 · dados", real: "mock", scopes: ["accounts", "credit-cards", "loans", "investments"], body: { permissions: ["ACCOUNTS_READ", "ACCOUNTS_BALANCES_READ", "ACCOUNTS_TRANSACTIONS_READ", "CREDIT_CARDS_ACCOUNTS_READ", "LOANS_READ", "INVESTMENTS_READ"], expirationDateTime: "2027-12-20T00:00:00Z", loggedUser: { document: { identification: "12345678901", rel: "CPF" } } } },
  { id: "consent-approve", group: "Consentimento", title: "Aprovar consentimento (banco simulado)", method: "POST", path: "/api/v1/consents/{consentId}/approve", desc: "Simula o cliente aprovando no app do banco (login + MFA 123456, como no sandbox Pluggy) e emite o access token.", phase: "Fase 2 · dados", real: "mock", body: { user: "user-ok", password: "password-ok", mfa: "123456" } },
  { id: "consent-get", group: "Consentimento", title: "Consultar consentimento", method: "GET", path: "/api/v1/consents/{consentId}", desc: "Status, permissões e validade do consentimento.", phase: "Fase 2 · dados", real: "mock" },
  { id: "consent-revoke", group: "Consentimento", title: "Revogar consentimento", method: "DELETE", path: "/api/v1/consents/{consentId}", desc: "Revoga o consentimento e invalida o token associado.", phase: "Fase 2 · dados", real: "mock" },
  // Dados
  { id: "identity", group: "Dados do cliente", title: "Cadastro / identidade", method: "GET", path: "/api/v1/data/identity", desc: "Dados cadastrais PF (nome, documento, contatos) — equivalente Pluggy IDENTITY.", phase: "Fase 2", real: "mock", scopes: ["resources"] },
  { id: "accounts", group: "Dados do cliente", title: "Contas", method: "GET", path: "/api/v1/data/accounts", desc: "Contas de depósito/poupança/pagamento do cliente.", phase: "Fase 2", real: "mock", scopes: ["accounts"] },
  { id: "balances", group: "Dados do cliente", title: "Saldos", method: "GET", path: "/api/v1/data/accounts/balances", desc: "Saldo disponível, bloqueado e limite de cheque especial por conta.", phase: "Fase 2", real: "mock", scopes: ["accounts"] },
  { id: "transactions", group: "Dados do cliente", title: "Transações da conta", method: "GET", path: "/api/v1/data/accounts/transactions", desc: "Extrato com Pix, TED, boletos, tarifas e rendimentos.", phase: "Fase 2", real: "mock", scopes: ["accounts"] },
  { id: "cards", group: "Dados do cliente", title: "Cartões de crédito", method: "GET", path: "/api/v1/data/credit-cards", desc: "Cartões, limites e rede/bandeira.", phase: "Fase 2", real: "mock", scopes: ["credit-cards"] },
  { id: "bills", group: "Dados do cliente", title: "Faturas do cartão", method: "GET", path: "/api/v1/data/credit-cards/bills", desc: "Faturas abertas/fechadas e transações do cartão.", phase: "Fase 2", real: "mock", scopes: ["credit-cards"] },
  { id: "loans", group: "Dados do cliente", title: "Crédito / empréstimos", method: "GET", path: "/api/v1/data/loans", desc: "Contratos de crédito, taxas, parcelas e saldo devedor (Pluggy LOANS).", phase: "Fase 2", real: "mock", scopes: ["loans"] },
  { id: "investments", group: "Dados do cliente", title: "Investimentos", method: "GET", path: "/api/v1/data/investments", desc: "CDB, Tesouro, fundos e ações com posição e rentabilidade.", phase: "Fase 2", real: "mock", scopes: ["investments"] },
  { id: "exchange", group: "Dados do cliente", title: "Câmbio", method: "GET", path: "/api/v1/data/exchange", desc: "Operações de câmbio e cotações de referência.", phase: "Fase 2", real: "mock", scopes: ["exchanges"] },
  { id: "insurance", group: "Dados do cliente", title: "Seguros", method: "GET", path: "/api/v1/data/insurance", desc: "Apólices de seguros (Open Insurance integrado ao ecossistema).", phase: "Fase 2+", real: "mock", scopes: ["insurances"] },
  { id: "pension", group: "Dados do cliente", title: "Previdência", method: "GET", path: "/api/v1/data/pension", desc: "Planos PGBL/VGBL, aportes e saldo acumulado.", phase: "Fase 2+", real: "mock", scopes: ["pensions"] },
  // Pagamentos Pix
  { id: "pix-immediate", group: "Pagamentos Pix", title: "Pix imediato (ITP)", method: "POST", path: "/api/v1/payments/pix", desc: "Iniciação de Pix imediato via consentimento de pagamento (escopo Efí gn.opb.payment.pix.send).", phase: "Fase 3 · pagamentos", real: "mock", scopes: ["gn.opb.payment.pix.send"], body: { type: "immediate", amount: "49.90", currency: "BRL", creditor: { keyType: "EMAIL", key: "loja@exemplo.com.br", name: "Loja Exemplo LTDA" }, remittanceInformation: "Pedido 1234" } },
  { id: "pix-scheduled", group: "Pagamentos Pix", title: "Pix agendado (único)", method: "POST", path: "/api/v1/payments/pix", desc: "Pix com data futura única; pode ser cancelado até a véspera.", phase: "Fase 3", real: "mock", scopes: ["gn.opb.payment.pix.send"], body: { type: "scheduled", amount: "1200.00", currency: "BRL", schedule: { date: "2027-01-05" }, creditor: { keyType: "CPF", key: "12345678901", name: "Maria Exemplo" } } },
  { id: "pix-recurring", group: "Pagamentos Pix", title: "Pix agendado recorrente", method: "POST", path: "/api/v1/payments/pix", desc: "Recorrência semanal/mensal com quantidade de parcelas.", phase: "Fase 3", real: "mock", scopes: ["gn.opb.payment.pix.send"], body: { type: "recurring", amount: "199.90", currency: "BRL", schedule: { startDate: "2027-01-10", frequency: "MONTHLY", occurrences: 12 }, creditor: { keyType: "CNPJ", key: "12345678000190", name: "Academia Exemplo" } } },
  { id: "pix-automatic", group: "Pagamentos Pix", title: "Pix Automático (consentimento + cobrança)", method: "POST", path: "/api/v1/payments/pix-automatic", desc: "Consentimento de Pix Automático (gn.opb.automatic.consent) + instrução de pagamento recorrente debitada sem nova aprovação.", phase: "Fase 3+", real: "mock", scopes: ["gn.opb.automatic.consent", "gn.opb.automatic.payment"], body: { amount: "59.90", currency: "BRL", creditor: { name: "Streaming Exemplo", cnpj: "12345678000190" }, periodicity: "MONTHLY", firstPaymentDate: "2027-01-15" } },
  { id: "jsr-enrollment", group: "Pagamentos Pix", title: "JSR — Pix por biometria (enrollment)", method: "POST", path: "/api/v1/enrollments", desc: "Vínculo de dispositivo (Journey Sem Redirecionamento): enrollment com limites diário/transacional (gn.opb.jwr.enrollment).", phase: "Fase 3+", real: "mock", scopes: ["gn.opb.jwr.enrollment"], body: { deviceId: "device-mock-001", dailyLimit: "5000.00", transactionLimit: "1000.00" } },
  { id: "jsr-payment", group: "Pagamentos Pix", title: "JSR — pagar com biometria", method: "POST", path: "/api/v1/payments/pix", desc: "Pagamento sem redirecionamento usando enrollment ativo (gn.opb.jwr.payment).", phase: "Fase 3+", real: "mock", scopes: ["gn.opb.jwr.payment"], body: { type: "jsr", amount: "89.90", currency: "BRL", enrollmentId: "{enrollmentId}", creditor: { keyType: "PHONE", key: "+5519999999999", name: "João Exemplo" } } },
  { id: "payment-get", group: "Pagamentos Pix", title: "Consultar pagamento", method: "GET", path: "/api/v1/payments/{paymentId}", desc: "Status do pagamento (PDNG, ACCP, RJCT, CANC...) e endToEndId.", phase: "Fase 3", real: "mock", scopes: ["gn.opb.payment.pix.read"] },
  { id: "payment-cancel", group: "Pagamentos Pix", title: "Cancelar pagamento agendado", method: "POST", path: "/api/v1/payments/{paymentId}/cancel", desc: "Cancela Pix agendado/recorrente ainda não liquidado (gn.opb.payment.pix.cancel).", phase: "Fase 3", real: "mock", scopes: ["gn.opb.payment.pix.cancel"], body: {} },
  { id: "payment-refund", group: "Pagamentos Pix", title: "Devolução Pix", method: "POST", path: "/api/v1/payments/{paymentId}/refund", desc: "Solicita devolução total/parcial de Pix liquidado (gn.opb.payment.pix.refund).", phase: "Fase 3", real: "mock", scopes: ["gn.opb.payment.pix.refund"], body: { amount: "49.90", reason: "MD06" } },
];


// ---------- diretório oficial por ambiente + guias de pagamento ----------
export type DirectoryEnv = "sandbox" | "production";
export const DIRECTORY = {
  sandbox: { dataUrl: "https://data.sandbox.directory.openbankingbrasil.org.br/participants", webUrl: "https://web.sandbox.directory.openbankingbrasil.org.br/participants", label: "Diretório sandbox do Open Finance Brasil" },
  production: { dataUrl: "https://data.directory.openbankingbrasil.org.br/participants", webUrl: "https://web.directory.openbankingbrasil.org.br/participants", label: "Diretório de produção do Open Finance Brasil" },
} as const;

export const SETTLEMENT = {
  efi: "Via Efí: a Efí é a iniciadora (ITP) e o valor liquida na conta Efí do recebedor configurada na aplicação/chave Pix — não é uma transferência genérica para qualquer conta via diretório.",
  pluggy: "Via Pluggy: roda no ambiente Open Finance — no sandbox, diretório/mock bank de testes; em produção, o pagador aprova no banco detentor da conta dele e o valor vai para o recipient configurado na Pluggy.",
  mock: "No mock: simulação local, nenhum valor se move.",
} as const;

export type PaymentGuide = { id: string; title: string; prerequisites: string[]; steps: string[]; status: string; cancelRefund: string };
const basePrereq = [
  "Escolha Sandbox para testar (mock ou credenciais sandbox) e só use Produção com credenciais reais e confirmação explícita.",
  "Efí: aplicação com escopos gn.opb.* + certificado do ambiente nas envs EFI_SANDBOX_* / EFI_PRODUCTION_*.",
  "Pluggy: aplicação no dashboard, Payment Initiation habilitado e recipient criado (PLUGGY_*_RECIPIENT_ID).",
];
export const PAYMENT_GUIDES: Record<string, PaymentGuide> = {
  "pix-immediate": { id:"pix-immediate", title:"Pix imediato — passo a passo", prerequisites: basePrereq, steps:[
    "1. Confira valor, chave/conta do recebedor e quem recebe (Efí: conta Efí do recebedor; Pluggy: recipient configurado).",
    "2. Crie a iniciação: POST /api/v1/payments/pix?env=sandbox&provider=mock|efi|pluggy com type=immediate, amount e creditor.",
    "3. Consentimento/aprovação: no mock aprove o consentimento simulado; via Efí/Pluggy o pagador é redirecionado e aprova/autentica no banco detentor da conta dele.",
    "4. Guarde paymentId e endToEndId retornados.",
    "5. Consulte GET /api/v1/payments/{paymentId} até ACCP (liquidado) ou RJCT (rejeitado)."], status:"PDNG = pendente de aprovação/liquidação · ACCP = aceito/liquidado · RJCT = rejeitado.", cancelRefund:"Imediato liquidado não cancela: use POST /api/v1/payments/{id}/refund para devolução total/parcial." },
  "pix-scheduled": { id:"pix-scheduled", title:"Pix agendado único — passo a passo", prerequisites: basePrereq, steps:[
    "1. Defina valor, recebedor e schedule.date futura (respeite o limite de agendamento do banco detentor).",
    "2. Crie com POST /api/v1/payments/pix type=scheduled e schedule.date.",
    "3. Pagador aprova o consentimento/agendamento no banco detentor (mock: aprovação simulada).",
    "4. Guarde paymentId; status inicial SCHEDULED/PDNG.",
    "5. Na data, o banco detentor liquida; consulte GET /api/v1/payments/{paymentId} para confirmar ACCP e endToEndId."], status:"SCHEDULED/PDNG = agendado · ACCP = liquidado na data · CANC = cancelado · RJCT = rejeitado/sem saldo.", cancelRefund:"Antes da liquidação: POST /api/v1/payments/{id}/cancel. Depois de liquidado, só devolução via /refund." },
  "pix-recurring": { id:"pix-recurring", title:"Pix agendado recorrente — passo a passo", prerequisites: basePrereq, steps:[
    "1. Defina valor, recebedor, schedule.startDate, frequency (ex.: MONTHLY) e occurrences.",
    "2. Crie com POST /api/v1/payments/pix type=recurring.",
    "3. Pagador aprova a recorrência uma vez no banco detentor (mock: aprovação simulada).",
    "4. Guarde paymentId e acompanhe cada parcela pelo status/consulta.",
    "5. Para parar parcelas futuras, cancele a recorrência antes da próxima liquidação."], status:"Cada parcela: SCHEDULED → ACCP/RJCT. Recorrência cancelada: CANC nas parcelas futuras.", cancelRefund:"POST /api/v1/payments/{id}/cancel cancela parcelas futuras; parcela já liquidada só via /refund." },
  "pix-automatic": { id:"pix-automatic", title:"Pix Automático — passo a passo", prerequisites: basePrereq, steps:[
    "1. Recebedor/empresa cria a adesão: POST /api/v1/payments/pix-automatic com valor, periodicidade e primeira data.",
    "2. Pagador aprova o consentimento de Pix Automático uma única vez no banco detentor.",
    "3. Nas datas seguintes, as instruções de pagamento debitam sem nova aprovação, dentro dos limites do consentimento.",
    "4. Consulte status de cada cobrança e trate rejeições (sem saldo/limite).",
    "5. Pagador pode revogar o consentimento; cobranças futuras param."], status:"Consentimento AUTHORISED/REVOKED · cobrança ACCP/RJCT por ciclo.", cancelRefund:"Cancele a cobrança futura ou revogue o consentimento; cobrança liquidada só via devolução." },
  "jsr-enrollment": { id:"jsr-enrollment", title:"JSR/biometria — enrollment", prerequisites: basePrereq, steps:[
    "1. POST /api/v1/enrollments com deviceId e limites diário/transacional.",
    "2. Usuário confirma o vínculo do dispositivo no banco detentor (biometria).",
    "3. Guarde enrollmentId ativo para pagar sem redirecionamento."], status:"ACTIVE = vínculo pronto · REVOKED/EXPIRED = refazer enrollment.", cancelRefund:"Revogue o vínculo para impedir novos pagamentos JSR." },
  "jsr-payment": { id:"jsr-payment", title:"JSR/biometria — pagamento", prerequisites: basePrereq, steps:[
    "1. Garanta enrollment ACTIVE (fluxo anterior).",
    "2. POST /api/v1/payments/pix type=jsr com amount, creditor e enrollmentId.",
    "3. Usuário confirma com biometria no dispositivo, sem redirecionar ao banco.",
    "4. Consulte GET /api/v1/payments/{paymentId} até ACCP/RJCT."], status:"ACCP = liquidado · RJCT = rejeitado (limite/biometria/saldo).", cancelRefund:"Liquidado não cancela; use /refund." },
};

// ---------- estado sandbox em memória ----------
type Store = { consents: Map<string, any>; payments: Map<string, any>; enrollments: Map<string, any>; clients: Map<string, any>; seq: number };
const g = globalThis as any;
export const store: Store = g.__ofaio ?? (g.__ofaio = { consents: new Map(), payments: new Map(), enrollments: new Map(), clients: new Map(), seq: 1000 });
const id = (p: string) => `${p}-${(++store.seq).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();
export const e2e = () => "E" + Math.floor(Math.random() * 1e8).toString().padStart(8, "0") + new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 12) + Math.random().toString(36).slice(2, 13).toUpperCase();

// ---------- dados mock do cliente ----------
export const MOCK = {
  identity: { name: "Cliente Sandbox da Silva", document: "123.456.789-01", birthDate: "1990-05-17", email: "cliente@sandbox.exemplo.com.br", phone: "+5519999999999", address: { city: "Americana", state: "SP", zipCode: "13465-000" }, note: "Dados fictícios de sandbox (equivalente ao conector sandbox da Pluggy: user-ok / password-ok / MFA 123456)." },
  accounts: [
    { accountId: "acc-cc-001", type: "CONTA_DEPOSITO_A_VISTA", subtype: "INDIVIDUAL", brand: "Banco Mock S.A.", branch: "0001", number: "123456-7", currency: "BRL" },
    { accountId: "acc-poup-002", type: "CONTA_POUPANCA", subtype: "INDIVIDUAL", brand: "Banco Mock S.A.", branch: "0001", number: "98765-4", currency: "BRL" },
  ],
  balances: [
    { accountId: "acc-cc-001", availableAmount: "8450.37", blockedAmount: "0.00", automaticallyInvestedAmount: "1200.00", overdraftContractedLimit: "3000.00", overdraftUsedLimit: "0.00", currency: "BRL" },
    { accountId: "acc-poup-002", availableAmount: "15230.90", blockedAmount: "0.00", currency: "BRL" },
  ],
  transactions: [
    { transactionId: "tx-001", accountId: "acc-cc-001", date: "2026-12-18", type: "PIX_ENVIADO", amount: "-149.90", description: "Pix enviado — Mercado Exemplo", counterparty: "Mercado Exemplo LTDA" },
    { transactionId: "tx-002", accountId: "acc-cc-001", date: "2026-12-17", type: "PIX_RECEBIDO", amount: "3200.00", description: "Pix recebido — Salário", counterparty: "Empresa Exemplo S.A." },
    { transactionId: "tx-003", accountId: "acc-cc-001", date: "2026-12-15", type: "BOLETO", amount: "-289.47", description: "Pagamento boleto — Energia", counterparty: "Distribuidora Exemplo" },
    { transactionId: "tx-004", accountId: "acc-cc-001", date: "2026-12-10", type: "RENDIMENTO", amount: "18.42", description: "Rendimento CDB liquidez diária", counterparty: "Banco Mock S.A." },
    { transactionId: "tx-005", accountId: "acc-cc-001", date: "2026-12-05", type: "TARIFA", amount: "-12.00", description: "Tarifa pacote de serviços", counterparty: "Banco Mock S.A." },
  ],
  cards: [{ creditCardAccountId: "card-001", brand: "VISA", name: "Mock Platinum", creditLimit: "18000.00", availableLimit: "12450.10", dueDay: 10, currency: "BRL" }],
  bills: [
    { billId: "bill-2026-12", creditCardAccountId: "card-001", dueDate: "2027-01-10", totalAmount: "2549.90", minimumAmount: "382.49", status: "OPEN", transactions: [{ date: "2026-12-12", description: "Supermercado Exemplo", amount: "432.10" }, { date: "2026-12-08", description: "Streaming Exemplo", amount: "59.90" }, { date: "2026-12-02", description: "Posto Exemplo", amount: "210.00" }] },
    { billId: "bill-2026-11", creditCardAccountId: "card-001", dueDate: "2026-12-10", totalAmount: "1980.33", status: "PAID" },
  ],
  loans: [{ contractId: "loan-001", product: "CREDITO_PESSOAL", amount: "20000.00", outstandingBalance: "13420.55", interestRateMonthly: "1.49%", installmentsTotal: 24, installmentsPaid: 9, nextDueDate: "2027-01-05", currency: "BRL" }],
  investments: [
    { investmentId: "inv-001", type: "CDB", issuer: "Banco Mock S.A.", investedAmount: "10000.00", currentBalance: "10842.17", yieldRate: "110% do CDI", maturityDate: "2027-06-15" },
    { investmentId: "inv-002", type: "TESOURO_SELIC", issuer: "Tesouro Nacional", investedAmount: "5000.00", currentBalance: "5318.02", maturityDate: "2029-03-01" },
    { investmentId: "inv-003", type: "FUNDO_RENDA_FIXA", issuer: "Mock Asset", investedAmount: "3000.00", currentBalance: "3145.60" },
  ],
  exchange: { referenceRates: [{ pair: "USD/BRL", buy: "5.42", sell: "5.45" }, { pair: "EUR/BRL", buy: "5.88", sell: "5.92" }], operations: [{ operationId: "fx-001", date: "2026-11-20", type: "COMPRA", currency: "USD", amount: "500.00", rate: "5.42", totalBRL: "2710.00" }] },
  insurance: [{ policyId: "seg-001", type: "AUTO", insurer: "Mock Seguros", premiumMonthly: "189.90", coverage: "Compreensiva", validUntil: "2027-08-31" }],
  pension: [{ planId: "prev-001", type: "PGBL", provider: "Mock Previdência", balance: "42380.15", monthlyContribution: "500.00", fund: "Mock Renda Fixa Previdenciário" }],
  participantsFallback: [
    { organisationName: "Banco Mock S.A. (sandbox)", status: "Active", roles: ["DADOS", "CONTA", "PAGTO"], note: "Fallback local — diretório real indisponível nesta chamada." },
    { organisationName: "Efí Bank (exemplo de ITP)", status: "Active", roles: ["PAGTO"], note: "Fallback local." },
  ],
};

// ---------- adaptadores por env ----------
export function adaptersStatus() {
  const has = (...ks: string[]) => ks.every((k) => !!process.env[k]);
  return {
    active: process.env.OF_ADAPTER || "mock",
    adapters: [
      { id: "mock", name: "Banco mock embutido", configured: true, mode: "sandbox", note: "Padrão. Nenhum dinheiro real se move." },
      { id: "efi", name: "Efí Bank — Pix Open Finance", configured: has("EFI_CLIENT_ID", "EFI_CLIENT_SECRET"), mode: process.env.EFI_ENV || "homologacao", note: "Requer conta Efí, app com escopos gn.opb.* e certificado .p12 (mTLS). Docs: dev.efipay.com.br/docs/api-open-finance/credenciais" },
      { id: "pluggy", name: "Pluggy (agregador)", configured: has("PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET"), mode: "sandbox", note: "Conector sandbox: user-ok / password-ok / MFA 123456. Docs: docs.pluggy.ai" },
      { id: "mockbank", name: "Mock-bank externo (Raidiam/luikyv)", configured: !!process.env.MOCKBANK_BASE_URL, mode: "sandbox", note: "Base URL de um mock-bank FAPI-BR (discovery + DCR com SSA)." },
    ],
    warning: "Produção de verdade exige ser participante autorizado do Open Finance Brasil (ou usar um ITP/agregador licenciado), certificados ICP-Brasil/mTLS e registro no diretório. Esta ferramenta não promete pagamento real sem essas credenciais.",
  };
}

// ---------- operações ----------
export function discovery() {
  return {
    issuer: "https://mock-bank.openfinance-aio.local",
    authorization_endpoint: "https://mock-bank.openfinance-aio.local/oauth/authorize",
    token_endpoint: "https://mock-bank.openfinance-aio.local/oauth/token",
    pushed_authorization_request_endpoint: "https://mock-bank.openfinance-aio.local/oauth/par",
    registration_endpoint: "https://mock-bank.openfinance-aio.local/oauth/register",
    jwks_uri: "https://mock-bank.openfinance-aio.local/.well-known/jwks.json",
    scopes_supported: ["openid", "accounts", "credit-cards", "loans", "investments", "exchanges", "payments", "gn.opb.participants.read", "gn.opb.payment.pix.send", "gn.opb.payment.pix.read", "gn.opb.payment.pix.refund", "gn.opb.payment.pix.cancel", "gn.opb.jwr.enrollment", "gn.opb.jwr.payment", "gn.opb.automatic.consent", "gn.opb.automatic.payment"],
    response_types_supported: ["code id_token"],
    grant_types_supported: ["authorization_code", "client_credentials", "refresh_token"],
    token_endpoint_auth_methods_supported: ["private_key_jwt", "tls_client_auth"],
    tls_client_certificate_bound_access_tokens: true,
    note: "Documento simulado no padrão FAPI-BR (como o discovery do mock-bank da Raidiam).",
  };
}

export function dcr(body: any) {
  const clientId = id("client");
  const rec = { clientId, clientIdIssuedAt: now(), redirectUris: body?.redirectUris ?? [], scopes: body?.scopes ?? ["openid"], tokenEndpointAuthMethod: "private_key_jwt", status: "REGISTERED", note: "DCR simulado: em produção o SSA vem do diretório de participantes e o registro usa mTLS." };
  store.clients.set(clientId, rec);
  return rec;
}

export function createConsent(body: any) {
  const consentId = id("urn:mock:consent");
  const rec = { consentId, status: "AWAITING_AUTHORISATION", permissions: body?.permissions ?? ["ACCOUNTS_READ"], expirationDateTime: body?.expirationDateTime ?? null, createdAt: now(), authorisationUrl: `/api/v1/consents/${encodeURIComponent(consentId)}/approve`, instructions: "Simule a aprovação do cliente no banco: POST na authorisationUrl com user-ok/password-ok e MFA 123456." };
  store.consents.set(consentId, rec);
  return rec;
}

export function approveConsent(consentId: string, body: any) {
  const c = store.consents.get(consentId);
  if (!c) return null;
  if (body?.mfa && body.mfa !== "123456") return { error: "MFA inválido no sandbox (use 123456)." };
  c.status = "AUTHORISED"; c.authorisedAt = now();
  c.accessToken = "mock-at-" + Math.random().toString(36).slice(2, 18);
  return { consentId, status: c.status, accessToken: c.accessToken, tokenType: "Bearer", expiresIn: 3600, scope: "accounts credit-cards loans investments payments", note: "Token simulado. Em FAPI-BR real: authorization_code + PAR + private_key_jwt + mTLS." };
}

export function createPayment(body: any) {
  const type = body?.type ?? "immediate";
  if (type === "jsr") {
    const enr = [...store.enrollments.values()].find((e) => e.status === "ACTIVE");
    if (!enr && !body?.enrollmentId) return { error: "JSR exige enrollment ativo. Crie um em POST /api/v1/enrollments primeiro." };
  }
  const paymentId = id("pay");
  const scheduled = type === "scheduled" || type === "recurring";
  const rec = {
    paymentId, type, status: scheduled ? "SCHEDULED" : "ACCP", amount: body?.amount ?? "0.00", currency: body?.currency ?? "BRL",
    creditor: body?.creditor ?? null, schedule: body?.schedule ?? null,
    endToEndId: scheduled ? null : e2e(), createdAt: now(),
    localInstrument: type === "jsr" ? "JSR_BIOMETRIA" : "ITP_REDIRECIONAMENTO",
    note: "Pagamento simulado no banco mock — nenhum valor real foi movimentado.",
  };
  store.payments.set(paymentId, rec);
  return rec;
}

export function pixAutomatic(body: any) {
  const consent = createConsent({ permissions: ["PIX_AUTOMATIC"] });
  const c = store.consents.get(consent.consentId); c.status = "AUTHORISED"; c.kind = "PIX_AUTOMATICO";
  const payment = createPayment({ type: "automatic", amount: body?.amount, currency: body?.currency, creditor: body?.creditor });
  return { automaticConsent: { consentId: consent.consentId, status: "AUTHORISED", periodicity: body?.periodicity ?? "MONTHLY", firstPaymentDate: body?.firstPaymentDate ?? null }, firstPayment: payment, note: "Pix Automático simulado: consentimento único autoriza débitos recorrentes futuros." };
}

export function createEnrollment(body: any) {
  const enrollmentId = id("enr");
  const rec = { enrollmentId, status: "ACTIVE", deviceId: body?.deviceId ?? "device-mock", dailyLimit: body?.dailyLimit ?? "5000.00", transactionLimit: body?.transactionLimit ?? "1000.00", createdAt: now(), note: "Enrollment JSR simulado (Pix por biometria sem redirecionamento)." };
  store.enrollments.set(enrollmentId, rec);
  return rec;
}

export async function participants(env: DirectoryEnv = "sandbox", fetchFn: typeof fetch = fetch) {
  const dir = DIRECTORY[env] ?? DIRECTORY.sandbox;
  try {
    const r = await fetchFn(dir.dataUrl, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const data: any = await r.json();
    const list = Array.isArray(data) ? data : data?.data ?? [];
    return { source: "diretorio-oficial", environment: env, directory: dir, count: list.length, participants: list.slice(0, 50).map((p: any) => ({ organisationName: p.OrganisationName ?? p.organisationName ?? p.name, status: p.Status ?? p.status, organisationId: p.OrganisationId ?? p.organisationId })) };
  } catch {
    return { source: "fallback-mock", environment: env, directory: dir, count: MOCK.participantsFallback.length, participants: MOCK.participantsFallback, note: `Diretório ${env} indisponível nesta chamada — fallback mock rotulado, não é a lista oficial.` };
  }
}

// ---------- doação Pix estilo portal de integração (ex.: exemplo Efí) ----------
// Jornada: 1 configurar -> 2 criar consentimento/iniciação -> 3 pagador aprova
// no banco detentor (redirect) -> 4 status PDNG->ACCP/RJCT -> 5 comprovante.
// Payload no padrão público Efí: pagador / favorecido / pagamento.
export const DONATION_SCOPES = ["gn.opb.participants.read", "gn.opb.payment.pix.send", "gn.opb.payment.pix.read", "gn.opb.payment.pix.cancel", "gn.opb.payment.pix.refund"];
export const DONATION_STEPS = [
  { n: 1, id: "configurar", title: "Configurar", desc: "Valor, recebedor (chave Pix), pagador e banco detentor da conta do pagador." },
  { n: 2, id: "iniciar", title: "Criar consentimento / iniciação", desc: "POST /api/v1/donations cria o consentimento de pagamento e a iniciação (status PDNG)." },
  { n: 3, id: "aprovar", title: "Aprovar no banco do pagador", desc: "Redirect para o banco detentor: login + MFA. No mock, tela simulada user-ok / password-ok / MFA 123456." },
  { n: 4, id: "status", title: "Acompanhar status", desc: "PDNG (pendente) → ACCP (liquidado, com endToEndId) ou RJCT (rejeitado). Agendado/recorrente: SCHEDULED até a data." },
  { n: 5, id: "comprovante", title: "Comprovante", desc: "Resumo da doação; cancelar (antes de liquidar) ou devolver (após liquidar) quando aplicável." },
];

export function detectKeyType(key: string): string {
  const k = (key || "").trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)) return "EMAIL";
  if (/^\+?\d{12,13}$/.test(k.replace(/[\s()-]/g, ""))) return "PHONE";
  const digits = k.replace(/\D/g, "");
  if (digits.length === 11 && /^[\d.\-]+$/.test(k)) return "CPF";
  if (digits.length === 14 && /^[\d.\-/]+$/.test(k)) return "CNPJ";
  return "EVP";
}

// Payload público estilo Efí Open Finance (pagador/favorecido/pagamento).
export function donationEfiPayload(input: any) {
  const creditor = input.creditor ?? {};
  const payer = input.payer ?? {};
  const doc = String(payer.document ?? "").replace(/\D/g, "");
  const pagamento: any = {
    valor: String(input.amount ?? "0.01"),
    infoPagador: input.description ?? input.remittanceInformation ?? "Doação de teste OpenFinance AIO",
    idProprio: input.clientPaymentId ?? id("doacao").replace(/[^a-zA-Z0-9]/g, "").slice(0, 20),
  };
  if (input.type === "scheduled" && input.schedule?.date) pagamento.dataAgendamento = input.schedule.date;
  if (input.type === "recurring" && input.schedule)
    pagamento.recorrencia = { tipo: input.schedule.frequency === "WEEKLY" ? "semanal" : "mensal", dataInicio: input.schedule.startDate, quantidade: input.schedule.occurrences ?? 12 };
  return {
    pagador: {
      idParticipante: payer.participantId ?? payer.idParticipante ?? null,
      ...(doc.length === 14 ? { cnpj: doc } : { cpf: doc || null }),
      nome: payer.name ?? null,
    },
    favorecido: creditor.key
      ? { chave: creditor.key, tipoChave: creditor.keyType ?? detectKeyType(creditor.key), nome: creditor.name ?? null, documento: creditor.document ?? null }
      : { nome: creditor.name ?? null, documento: creditor.document ?? null },
    pagamento,
  };
}

const donations: Map<string, any> = (g.__ofaioDonations ??= new Map());
export const donationStore = donations;

export function createDonation(input: any) {
  const amount = Number(String(input?.amount ?? "0.01").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Valor inválido: informe um valor maior que zero (ex.: 0.01)." };
  const type = ["scheduled", "recurring"].includes(input?.type) ? input.type : "immediate";
  if (type === "scheduled" && !input?.schedule?.date) return { error: "Pix agendado exige schedule.date (AAAA-MM-DD) futura." };
  if (type === "recurring" && !input?.schedule?.startDate) return { error: "Pix recorrente exige schedule.startDate, frequency e occurrences." };
  const consent = createConsent({ permissions: ["PAYMENTS_INITIATE"], loggedUser: { document: { identification: String(input?.payer?.document ?? "").replace(/\D/g, ""), rel: "CPF" } } });
  const donationId = id("don");
  const rec: any = {
    donationId, kind: "donation", type,
    status: "PDNG", consentStatus: "AWAITING_AUTHORISATION",
    amount: amount.toFixed(2), currency: "BRL",
    creditor: input?.creditor ?? null, payer: input?.payer ?? null,
    description: input?.description ?? "Doação de teste OpenFinance AIO",
    schedule: input?.schedule ?? null,
    consentId: consent.consentId, paymentId: id("pay"), endToEndId: null,
    scopes: DONATION_SCOPES, steps: DONATION_STEPS, currentStep: 3,
    requestPayload: donationEfiPayload({ ...input, amount: amount.toFixed(2), type }),
    approval: { mode: "simulated_redirect", bank: input?.payer?.participantName ?? "Banco do pagador (simulado)", url: `/api/v1/donations/${donationId}/approve`, sandboxUser: { user: "user-ok", password: "password-ok", mfa: "123456" }, note: "No fluxo real o pagador é redirecionado ao banco detentor e aprova com login + MFA/biometria; aqui a aprovação é simulada." },
    timeline: [
      { at: now(), status: "CONFIGURED", label: "Doação configurada" },
      { at: now(), status: "PDNG", label: "Consentimento/iniciação criados — aguardando aprovação do pagador" },
    ],
    createdAt: now(),
    note: "Doação simulada no banco mock — nenhum valor real foi movimentado.",
  };
  donations.set(donationId, rec);
  return rec;
}

export function approveDonation(donationId: string, body: any) {
  const d = donations.get(donationId);
  if (!d) return null;
  if (d.status !== "PDNG") return { error: `Doação já está ${d.status}; aprovação só vale em PDNG.` };
  if (body?.decision === "reject") {
    d.status = "RJCT"; d.consentStatus = "REJECTED"; d.currentStep = 5;
    d.timeline.push({ at: now(), status: "RJCT", label: "Pagador recusou no banco detentor" });
    return d;
  }
  if (body?.mfa && body.mfa !== "123456") return { error: "MFA inválido no sandbox (use 123456)." };
  if (body?.user && body.user !== "user-ok") return { error: "Usuário sandbox inválido (use user-ok)." };
  const c = store.consents.get(d.consentId); if (c) c.status = "AUTHORISED";
  d.consentStatus = "AUTHORISED"; d.authorisedAt = now();
  const scheduled = d.type === "scheduled" || d.type === "recurring";
  d.status = scheduled ? "SCHEDULED" : "ACCP";
  d.endToEndId = scheduled ? null : e2e();
  d.currentStep = scheduled ? 4 : 5;
  d.timeline.push({ at: now(), status: "AUTHORISED", label: "Pagador aprovou no banco detentor (login + MFA)" });
  d.timeline.push({ at: now(), status: d.status, label: scheduled ? "Agendamento confirmado — liquida na data" : "Pix liquidado — endToEndId gerado" });
  return d;
}

export function getDonation(donationId: string) { return donations.get(donationId) ?? null; }

export function cancelDonation(donationId: string) {
  const d = donations.get(donationId);
  if (!d) return null;
  if (d.status === "ACCP") return { error: "Doação já liquidada não pode ser cancelada; use devolução (refund)." };
  if (!["PDNG", "SCHEDULED"].includes(d.status)) return { error: `Status ${d.status} não permite cancelamento.` };
  d.status = "CANC"; d.currentStep = 5;
  d.timeline.push({ at: now(), status: "CANC", label: "Cancelada antes da liquidação" });
  return d;
}

export function refundDonation(donationId: string, body: any) {
  const d = donations.get(donationId);
  if (!d) return null;
  if (d.status !== "ACCP") return { error: "Devolução só após liquidação (ACCP)." };
  d.status = "REFUNDED"; d.currentStep = 5;
  d.refund = { amount: String(body?.amount ?? d.amount), reason: body?.reason ?? "MD06", refundId: id("ref"), at: now() };
  d.timeline.push({ at: now(), status: "REFUNDED", label: `Devolução de R$ ${d.refund.amount} (${d.refund.reason})` });
  return d;
}
