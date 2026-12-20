"use client";
import { useEffect, useMemo, useState } from "react";
import { FLOWS, DIRECTORY, PAYMENT_GUIDES, SETTLEMENT, DONATION_SCOPES, DONATION_STEPS, detectKeyType, type Flow } from "@/lib/core";

type Env = "sandbox" | "production";
type Provider = "mock" | "efi" | "pluggy";

export default function Page() {
  const [env, setEnv] = useState<Env>("sandbox");
  const [provider, setProvider] = useState<Provider>("mock");
  const [sel, setSel] = useState<Flow>(FLOWS[4]);
  const [body, setBody] = useState(JSON.stringify(FLOWS[4].body ?? {}, null, 2));
  const [out, setOut] = useState<any>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState<{ consentId?: string; paymentId?: string; enrollmentId?: string }>({});
  const [envs, setEnvs] = useState<any>(null);
  const [confirmProd, setConfirmProd] = useState(false);
  const [donation, setDonation] = useState({ amount: "0.01", key: "", keyType: "AUTO", name: "", document: "", payerName: "", payerDocument: "", participantId: "", participantName: "", description: "Doação de teste OpenFinance AIO", type: "immediate", date: "", startDate: "", frequency: "MONTHLY", occurrences: "12" });
  const [banks, setBanks] = useState<any[]>([]);
  const [don, setDon] = useState<any>(null);        // resposta da doação (etapas 2-5)
  const [donReq, setDonReq] = useState<any>(null);  // payload enviado
  const [approval, setApproval] = useState({ user: "user-ok", password: "password-ok", mfa: "123456" });
  const [apiKey, setApiKey] = useState("");
  const groups = useMemo(() => [...new Set(FLOWS.map((f) => f.group))], []);
  const prod = env === "production";

  useEffect(() => { fetch("/api/v1/environments").then((r) => r.json()).then(setEnvs).catch(() => {}); }, []);
  useEffect(() => { // banco do pagador: participantes do diretório do ambiente
    fetch(`/api/v1/participants?env=${env}`).then((r) => r.json()).then((d) => {
      const list = (d.participants ?? []).filter((x: any) => x.organisationName).sort((a: any, b: any) => (/banco|efi|pag/i.test(b.organisationName) ? 1 : 0) - (/banco|efi|pag/i.test(a.organisationName) ? 1 : 0));
      setBanks(list);
      if (list[0]) setDonation((cur) => cur.participantId ? cur : { ...cur, participantId: list[0].organisationId ?? list[0].organisationName, participantName: list[0].organisationName });
    }).catch(() => {});
  }, [env]);
  function switchEnv(e: Env) {
    setEnv(e); setConfirmProd(false);
    if (e === "production" && provider === "mock") setProvider("efi");
    if (e === "sandbox") setProvider("mock");
  }
  function pick(f: Flow) {
    setSel(f);
    let b = JSON.stringify(f.body ?? {}, null, 2);
    if (ctx.enrollmentId) b = b.replace("{enrollmentId}", ctx.enrollmentId);
    setBody(b); setOut(null); setSideOpen(false);
  }
  const resolvedPath = sel.path.replace("{consentId}", ctx.consentId ?? "{consentId}").replace("{paymentId}", ctx.paymentId ?? "{paymentId}");
  const sep = resolvedPath.includes("?") ? "&" : "?";
  const fullPath = `${resolvedPath}${sep}env=${env}&provider=${provider}`;
  const curl = `curl -X ${sel.method} ${typeof window !== "undefined" ? window.location.origin : ""}${fullPath}${sel.method !== "GET" && sel.method !== "DELETE" ? ` \\\n  -H 'Content-Type: application/json' \\\n  -d '${body.replace(/\n/g, "")}'` : ""}`;

  async function call(path: string, method: string, payload?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(path, { method, headers: { "Content-Type": "application/json", ...(apiKey ? { "x-api-key": apiKey } : {}) }, body: payload === undefined ? undefined : JSON.stringify(payload) });
      const data = await r.json();
      setOut({ status: r.status, env, provider, data });
      setCtx((c) => ({ ...c, consentId: data.consentId ?? data.automaticConsent?.consentId ?? c.consentId, paymentId: data.paymentId ?? data.firstPayment?.paymentId ?? data.data?.identificadorPagamento ?? c.paymentId, enrollmentId: data.enrollmentId ?? c.enrollmentId }));
      return data;
    } catch (e: any) { setOut({ status: 0, env, provider, data: { error: e.message } }); }
    finally { setBusy(false); }
  }
  const run = () => {
    let payload: any = {};
    try { payload = sel.method === "GET" || sel.method === "DELETE" ? undefined : JSON.parse(body || "{}"); } catch { setOut({ status: 0, env, provider, data: { error: "JSON inválido no request body." } }); return; }
    if (payload && prod) payload.confirmProduction = confirmProd;
    call(fullPath, sel.method, payload);
  };
  const donationPayload = () => ({
    amount: donation.amount, type: donation.type, description: donation.description, confirmProduction: confirmProd,
    creditor: donation.key || donation.name ? { key: donation.key || undefined, keyType: donation.keyType === "AUTO" ? (donation.key ? detectKeyType(donation.key) : undefined) : donation.keyType, name: donation.name || "Doação", document: donation.document || undefined } : undefined,
    payer: { name: donation.payerName || undefined, document: donation.payerDocument || undefined, participantId: donation.participantId || undefined, participantName: donation.participantName || undefined },
    schedule: donation.type === "scheduled" ? { date: donation.date } : donation.type === "recurring" ? { startDate: donation.startDate, frequency: donation.frequency, occurrences: Number(donation.occurrences) || 12 } : undefined,
  });
  async function donCall(path: string, payload?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(apiKey ? { "x-api-key": apiKey } : {}) }, body: JSON.stringify(payload ?? {}) });
      const data = await r.json();
      setDon({ status: r.status, data });
      return data;
    } catch (e: any) { setDon({ status: 0, data: { error: e.message } }); }
    finally { setBusy(false); }
  }
  const donate = () => { const payload = donationPayload(); setDonReq(payload); donCall(`/api/v1/donations?env=${env}&provider=${provider}`, payload); };
  const donId = don?.data?.donationId;
  const donStatus = don?.data?.status;
  const donStep = don?.data?.currentStep ?? 1;
  const donCurl = `curl -X POST ${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/donations?env=${env}&provider=${provider} \\\n  -H 'Content-Type: application/json' \\\n  -d '${JSON.stringify(donReq ?? donationPayload())}'`;
  const donJs = `const res = await fetch("/api/v1/donations?env=${env}&provider=${provider}", {\n  method: "POST", headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${JSON.stringify(donReq ?? donationPayload(), null, 2)})\n});\nconst donation = await res.json(); // PDNG -> aprove no banco do pagador -> ACCP/RJCT`;
  const envStatus = envs?.environments?.find((e: any) => e.env === env);

  return (
    <>
      <header className="top">
        <button className="btn2 menubtn" aria-expanded={sideOpen} onClick={() => setSideOpen(!sideOpen)}>☰ Fluxos</button>
        <div className="logo">OpenFinance <span>AIO</span></div>
        <nav className="row" style={{ margin: 0 }}>
          <a href="/api/v1/openapi.json" target="_blank">OpenAPI</a>
          <a href="/api/mcp" target="_blank">MCP</a>
          <a href="/api/v1/environments" target="_blank">Ambientes</a>
          <a href="https://github.com/Danil0ws/openfinance-aio" target="_blank">GitHub</a>
        </nav>
        <div className="envbar">
          <span className={"envbadge " + env}>{prod ? "PRODUÇÃO — DINHEIRO REAL" : "SANDBOX"}</span>
          <div className="seg" role="tablist" aria-label="Ambiente">
            <button className={env === "sandbox" ? "on-sandbox" : ""} onClick={() => switchEnv("sandbox")}>Sandbox</button>
            <button className={prod ? "on-production" : ""} onClick={() => switchEnv("production")}>Produção</button>
          </div>
          <select value={provider} onChange={(e) => setProvider(e.target.value as Provider)} aria-label="Provedor">
            <option value="mock" disabled={prod}>Banco mock (sandbox)</option>
            <option value="efi">Efí Bank</option>
            <option value="pluggy">Pluggy</option>
          </select>
        </div>
      </header>
      <div className="wrap">
        <aside className={"side" + (sideOpen ? " open" : "")}>
          {groups.map((g) => (
            <div key={g}><h3>{g}</h3>
              {FLOWS.filter((f) => f.group === g).map((f) => (
                <button key={f.id} className={"flow" + (f.id === sel.id ? " on" : "")} onClick={() => pick(f)}>
                  <span className={"m " + f.method}>{f.method}</span>{f.title}
                </button>))}
            </div>))}
        </aside>
        <main className="main">
          {prod && (
            <div className="notice" style={{ borderColor: "#e5a49e", background: "#fff8f7" }}>
              <b>Ambiente de produção.</b> Chamadas via {provider === "efi" ? "Efí" : "Pluggy"} usam suas credenciais reais e podem
              mover dinheiro de verdade. Pagamentos exigem a confirmação abaixo. Sem credenciais configuradas na Vercel, a API
              responde erro listando as variáveis que faltam — nada é executado.
            </div>)}
          <section className={"panel" + (prod ? " prod" : "")}>
            <div className="muted small">{sel.group} · {sel.phase}</div>
            <h1>{sel.title}</h1>
            <p className="muted">{sel.desc}</p>
            {sel.scopes && <p className="muted small">Escopos: {sel.scopes.map((s) => <code key={s} style={{ marginRight: 8 }}>{s}</code>)}</p>}
            {sel.id === "participants" && (
              <div className="notice" style={{ marginTop: 12 }}>
                Fonte do ambiente <b>{env}</b>: <a href={DIRECTORY[env].dataUrl} target="_blank" rel="noreferrer">dados (JSON)</a>
                {" · "}<a href={DIRECTORY[env].webUrl} target="_blank" rel="noreferrer">diretório web</a>.
                Trocar Sandbox/Produção no topo troca a fonte. Se a fonte cair, a resposta vem como fallback mock rotulado.
              </div>)}
            {(sel.group === "Pagamentos Pix") && (
              <div className="notice" style={{ marginTop: 12 }}><b>Para onde vai o dinheiro?</b><br />{SETTLEMENT[provider]}</div>)}
            {PAYMENT_GUIDES[sel.id] && (
              <details className="guide" open>
                <summary>{PAYMENT_GUIDES[sel.id].title}</summary>
                <p className="muted small"><b>Pré-requisitos</b></p>
                <ul>{PAYMENT_GUIDES[sel.id].prerequisites.map((x) => <li key={x}>{x}</li>)}</ul>
                <p className="muted small"><b>Execução</b></p>
                <ol>{PAYMENT_GUIDES[sel.id].steps.map((x) => <li key={x}>{x}</li>)}</ol>
                <p className="muted small"><b>Status:</b> {PAYMENT_GUIDES[sel.id].status}</p>
                <p className="muted small"><b>Cancelar/devolver:</b> {PAYMENT_GUIDES[sel.id].cancelRefund}</p>
              </details>)}
            <div className="path"><span className={"m " + sel.method}>{sel.method}</span>{fullPath}</div>
            {(ctx.consentId || ctx.paymentId || ctx.enrollmentId) && (
              <p className="muted small">Contexto: {ctx.consentId && <>consentId=<code>{ctx.consentId}</code> </>}{ctx.paymentId && <>paymentId=<code>{ctx.paymentId}</code> </>}{ctx.enrollmentId && <>enrollmentId=<code>{ctx.enrollmentId}</code></>}</p>)}
            <div className="cols" style={{ marginTop: 14 }}>
              <div className="col">
                <h2>Requisição</h2>
                {sel.method !== "GET" && sel.method !== "DELETE"
                  ? <textarea value={body} onChange={(e) => setBody(e.target.value)} />
                  : <p className="muted">Sem corpo. Parâmetros de ambiente/provedor vão na query string.</p>}
                {prod && <div className="row"><label className="chk"><input type="checkbox" checked={confirmProd} onChange={(e) => setConfirmProd(e.target.checked)} />
                  Confirmo: executar em produção{provider !== "mock" ? ` via ${provider}` : ""}, podendo mover dinheiro real</label></div>}
                <div className="row">
                  <button className={"btn" + (prod ? " danger" : "")} onClick={run} disabled={busy}>{busy ? "Executando…" : prod ? "Executar em produção" : "Executar no sandbox"}</button>
                  <button className="btn2" onClick={() => navigator.clipboard.writeText(curl)}>Copiar cURL</button>
                </div>
                <pre>{curl}</pre>
              </div>
              <div className="col">
                <h2>Resposta</h2>
                {!out ? <p className="muted">Execute o fluxo para ver a resposta JSON aqui.</p> : (
                  <>
                    <p className="muted small">HTTP {out.status} · env={out.env} · provider={out.provider}</p>
                    {out.data?.missing?.length > 0 && (
                      <div className="notice warn">
                        <b>Faltam credenciais — nada foi executado.</b>
                        <p>Configure na Vercel (Settings → Environment Variables) e faça redeploy:</p>
                        <ul>{out.data.missing.map((m: string) => <li key={m}><code>{m}</code></li>)}</ul>
                        <p className="small">Passo a passo: <a href="https://github.com/Danil0ws/openfinance-aio/blob/main/docs/credenciais.md" target="_blank" rel="noreferrer">docs/credenciais.md</a>
                        {" · "}enquanto isso, use provider <b>mock</b> no sandbox para testar o fluxo.</p>
                      </div>)}
                    {out.data?.error && !out.data?.missing && <div className="notice warn"><b>Erro:</b> {String(out.data.error)}</div>}
                    <details open={!out.data?.missing}>
                      <summary className="small">JSON técnico</summary>
                      <pre>{JSON.stringify(out.data, null, 2)}</pre>
                    </details>
                  </>)}
              </div>
            </div>
          </section>

          <section className={"panel" + (prod ? " prod" : "")} id="doacao">
            <h2>Doação Pix via Open Finance — R$ 0,01 (jornada completa)</h2>
            <p className="muted">Mesma jornada do exemplo de integração Pix Open Finance: configurar → criar consentimento/iniciação →
              pagador aprova no banco dele (redirect) → status PDNG→ACCP/RJCT → comprovante. No sandbox roda no mock com tela
              simulada do banco pagador; em produção via Efí ou Pluggy, sempre com a confirmação de produção.
              Recebedor padrão pode vir de <code>DONATION_PIX_KEY</code> / <code>DONATION_RECIPIENT_ID</code>.</p>
            <p className="muted small"><b>Para onde vai o dinheiro?</b> {SETTLEMENT[provider]}</p>
            <p className="muted small">Escopos necessários: {DONATION_SCOPES.map((x) => <code key={x} style={{ marginRight: 8 }}>{x}</code>)}</p>
            <ol className="steps">
              {DONATION_STEPS.map((st) => (
                <li key={st.n} className={donStep > st.n ? "done" : donStep === st.n ? "on" : ""} title={st.desc}>
                  <b>{st.n}. {st.title}</b><span>{st.desc}</span>
                </li>))}
            </ol>

            <h3 className="sub">1 · Configurar a doação</h3>
            <div className="formgrid">
              <label>Valor (R$) *<input type="text" inputMode="decimal" value={donation.amount} onChange={(e) => setDonation({ ...donation, amount: e.target.value })} /></label>
              <label>Forma de pagamento
                <select value={donation.type} onChange={(e) => setDonation({ ...donation, type: e.target.value })}>
                  <option value="immediate">Pix imediato</option>
                  <option value="scheduled">Pix agendado (data única)</option>
                  <option value="recurring">Pix recorrente</option>
                </select></label>
              {donation.type === "scheduled" && <label>Data do agendamento *<input type="date" value={donation.date} onChange={(e) => setDonation({ ...donation, date: e.target.value })} /></label>}
              {donation.type === "recurring" && <>
                <label>Primeira data *<input type="date" value={donation.startDate} onChange={(e) => setDonation({ ...donation, startDate: e.target.value })} /></label>
                <label>Frequência
                  <select value={donation.frequency} onChange={(e) => setDonation({ ...donation, frequency: e.target.value })}>
                    <option value="MONTHLY">Mensal</option><option value="WEEKLY">Semanal</option>
                  </select></label>
                <label>Parcelas<input type="number" min="1" max="60" value={donation.occurrences} onChange={(e) => setDonation({ ...donation, occurrences: e.target.value })} /></label>
              </>}
              <label>Descrição / info ao pagador<input type="text" value={donation.description} onChange={(e) => setDonation({ ...donation, description: e.target.value })} /></label>
            </div>
            <div className="formgrid">
              <label>Chave Pix do recebedor<input type="text" placeholder="email, CPF/CNPJ, telefone ou EVP" value={donation.key} onChange={(e) => setDonation({ ...donation, key: e.target.value })} /></label>
              <label>Tipo da chave
                <select value={donation.keyType} onChange={(e) => setDonation({ ...donation, keyType: e.target.value })}>
                  <option value="AUTO">Detectar automaticamente{donation.key ? ` (${detectKeyType(donation.key)})` : ""}</option>
                  <option value="EMAIL">E-mail</option><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option>
                  <option value="PHONE">Telefone</option><option value="EVP">Aleatória (EVP)</option>
                </select></label>
              <label>Nome do recebedor<input type="text" placeholder="Quem recebe a doação" value={donation.name} onChange={(e) => setDonation({ ...donation, name: e.target.value })} /></label>
              <label>CPF/CNPJ do recebedor<input type="text" placeholder="Opcional" value={donation.document} onChange={(e) => setDonation({ ...donation, document: e.target.value })} /></label>
            </div>
            <div className="formgrid">
              <label>Nome do pagador<input type="text" placeholder="Quem doa" value={donation.payerName} onChange={(e) => setDonation({ ...donation, payerName: e.target.value })} /></label>
              <label>CPF/CNPJ do pagador<input type="text" placeholder="Documento do pagador" value={donation.payerDocument} onChange={(e) => setDonation({ ...donation, payerDocument: e.target.value })} /></label>
              <label className="wide">Banco do pagador (participante Open Finance — {env})
                <select value={donation.participantId} onChange={(e) => { const b = banks.find((x: any) => (x.organisationId ?? x.organisationName) === e.target.value); setDonation({ ...donation, participantId: e.target.value, participantName: b?.organisationName ?? "" }); }}>
                  {banks.length === 0 && <option value="">Carregando participantes do diretório…</option>}
                  {banks.map((b: any, i: number) => <option key={i} value={b.organisationId ?? b.organisationName}>{b.organisationName}</option>)}
                </select></label>
            </div>
            {prod && <div className="row"><label className="chk"><input type="checkbox" checked={confirmProd} onChange={(e) => setConfirmProd(e.target.checked)} />
              Confirmo: doação em produção via {provider}, podendo mover dinheiro real</label></div>}
            <div className="row">
              <button className={"btn" + (prod ? " danger" : "")} onClick={donate} disabled={busy}>
                {busy ? "Criando…" : `2 · Criar consentimento e iniciar doação de R$ ${donation.amount} via ${provider}`}</button>
              {don && <button className="btn2" onClick={() => { setDon(null); setDonReq(null); }}>Nova doação</button>}
            </div>

            {don && (
              <>
                {don.data?.missing?.length > 0 && (
                  <div className="notice warn">
                    <b>Faltam credenciais — nada foi executado.</b>
                    <p>Configure na Vercel (Settings → Environment Variables) e faça redeploy:</p>
                    <ul>{don.data.missing.map((m: string) => <li key={m}><code>{m}</code></li>)}</ul>
                    <p className="small">Passo a passo: <a href="https://github.com/Danil0ws/openfinance-aio/blob/main/docs/credenciais.md" target="_blank" rel="noreferrer">docs/credenciais.md</a>
                    {" · "}enquanto isso, rode a jornada completa no provider <b>mock</b> (sandbox).</p>
                  </div>)}
                {don.data?.error && !don.data?.missing && <div className="notice warn"><b>Erro:</b> {String(don.data.error)}</div>}

                {donStatus === "PDNG" && provider === "mock" && (
                  <div className="bankbox">
                    <h3 className="sub">3 · Aprovar no banco do pagador (simulado)</h3>
                    <p className="muted small">Redirect simulado para <b>{don.data.approval?.bank ?? donation.participantName ?? "banco do pagador"}</b>.
                      No fluxo real esta é a tela/app do banco detentor. Sandbox: <code>user-ok</code> / <code>password-ok</code> / MFA <code>123456</code>.</p>
                    <div className="formgrid">
                      <label>Usuário<input type="text" value={approval.user} onChange={(e) => setApproval({ ...approval, user: e.target.value })} /></label>
                      <label>Senha<input type="password" value={approval.password} onChange={(e) => setApproval({ ...approval, password: e.target.value })} /></label>
                      <label>MFA<input type="text" inputMode="numeric" value={approval.mfa} onChange={(e) => setApproval({ ...approval, mfa: e.target.value })} /></label>
                    </div>
                    <p className="muted small">Doação de <b>R$ {don.data.amount}</b> para <b>{don.data.creditor?.name ?? don.data.creditor?.key ?? "recebedor"}</b>
                      {don.data.type !== "immediate" ? ` (${don.data.type === "scheduled" ? "agendada" : "recorrente"})` : ""}.</p>
                    <div className="row">
                      <button className="btn" disabled={busy} onClick={() => donCall(`/api/v1/donations/${donId}/approve?env=${env}&provider=${provider}`, { ...approval, decision: "approve" })}>Autorizar pagamento</button>
                      <button className="btn2" disabled={busy} onClick={() => donCall(`/api/v1/donations/${donId}/approve?env=${env}&provider=${provider}`, { decision: "reject" })}>Recusar</button>
                    </div>
                  </div>)}
                {don.data?.approval?.mode === "redirect_banco_pagador" && (
                  <div className="notice"><b>3 · Aprovar no banco do pagador:</b> {don.data.approval.note}
                    {JSON.stringify(don.data).match(/https?:\/\/[^"\s]+/) && <> Link retornado na resposta JSON abaixo (redirectURI).</>}</div>)}

                {(don.data?.timeline || donStatus) && (
                  <>
                    <h3 className="sub">4 · Status {donStatus && <span className={"tag " + (donStatus === "ACCP" ? "ok" : donStatus === "RJCT" || donStatus === "CANC" ? "miss" : "")}>{donStatus}</span>}</h3>
                    {don.data?.timeline && <ol className="timeline">
                      {don.data.timeline.map((t: any, i: number) => <li key={i}><code>{t.status}</code> {t.label} <span className="muted small">{new Date(t.at).toLocaleString("pt-BR")}</span></li>)}
                    </ol>}
                    <div className="row">
                      {donId && provider === "mock" && <button className="btn2" disabled={busy} onClick={async () => { setBusy(true); try { const r = await fetch(`/api/v1/donations/${donId}?env=${env}&provider=${provider}`); setDon({ status: r.status, data: await r.json() }); } finally { setBusy(false); } }}>Consultar status</button>}
                      {["PDNG", "SCHEDULED"].includes(donStatus) && donId && <button className="btn2" disabled={busy} onClick={() => donCall(`/api/v1/donations/${donId}/cancel?env=${env}&provider=${provider}`, { confirmProduction: confirmProd })}>Cancelar (antes de liquidar)</button>}
                      {donStatus === "ACCP" && donId && <button className="btn2" disabled={busy} onClick={() => donCall(`/api/v1/donations/${donId}/refund?env=${env}&provider=${provider}`, { amount: don.data.amount, reason: "MD06", confirmProduction: confirmProd })}>Devolver R$ {don.data.amount}</button>}
                    </div>
                  </>)}

                {["ACCP", "SCHEDULED", "RJCT", "CANC", "REFUNDED"].includes(donStatus) && (
                  <div className="receipt">
                    <h3 className="sub">5 · Comprovante da doação</h3>
                    <table><tbody>
                      <tr><td>Valor</td><td><b>R$ {don.data.amount}</b> ({don.data.type === "immediate" ? "Pix imediato" : don.data.type === "scheduled" ? "Pix agendado" : "Pix recorrente"})</td></tr>
                      <tr><td>Status</td><td>{donStatus}{don.data.endToEndId ? <> · endToEndId <code>{don.data.endToEndId}</code></> : ""}</td></tr>
                      <tr><td>Pagador</td><td>{don.data.payer?.name ?? "—"}{don.data.payer?.participantName ? ` · ${don.data.payer.participantName}` : ""}</td></tr>
                      <tr><td>Recebedor</td><td>{don.data.creditor?.name ?? "—"}{don.data.creditor?.key ? <> · chave <code>{don.data.creditor.key}</code></> : ""}</td></tr>
                      <tr><td>Descrição</td><td>{don.data.description ?? "—"}</td></tr>
                      <tr><td>IDs</td><td className="small">donationId <code>{don.data.donationId}</code> · paymentId <code>{don.data.paymentId}</code> · consentId <code>{don.data.consentId}</code></td></tr>
                      {don.data.refund && <tr><td>Devolução</td><td>R$ {don.data.refund.amount} ({don.data.refund.reason}) · <code>{don.data.refund.refundId}</code></td></tr>}
                    </tbody></table>
                    <p className="muted small">{don.data.note ?? SETTLEMENT[provider]}</p>
                  </div>)}

                <div className="cols" style={{ marginTop: 14 }}>
                  <div className="col">
                    <h3 className="sub">Requisição (payload pagador/favorecido/pagamento)</h3>
                    <pre>{JSON.stringify(don.data?.requestPayload ?? donReq ?? {}, null, 2)}</pre>
                    <div className="row"><button className="btn2" onClick={() => navigator.clipboard.writeText(donCurl)}>Copiar cURL</button></div>
                    <pre>{donCurl}</pre>
                    <h3 className="sub" style={{ marginTop: 12 }}>Código JavaScript</h3>
                    <pre>{donJs}</pre>
                  </div>
                  <div className="col">
                    <h3 className="sub">Resposta</h3>
                    <p className="muted small">HTTP {don.status} · env={env} · provider={provider}</p>
                    <details open={!don.data?.missing}>
                      <summary className="small">JSON técnico completo</summary>
                      <pre>{JSON.stringify(don.data, null, 2)}</pre>
                    </details>
                  </div>
                </div>
              </>)}
          </section>

          <section className="panel">
            <h2>Conectar conta</h2>
            <p className="muted">Via Pluggy Connect: gere o token de conexão e abra o widget com a conta do usuário
              (sandbox: conector Pluggy Sandbox, <code>user-ok</code> / <code>password-ok</code> / MFA <code>123456</code>).
              Sem credenciais Pluggy, a demonstração usa o banco mock.</p>
            <div className="row">
              <button className="btn2" disabled={busy} onClick={() => call(`/api/v1/connect/token?env=${env}&provider=${provider}`, "POST", {})}>Gerar token de conexão</button>
              <button className="btn2" disabled={busy} onClick={() => call(`/api/v1/pluggy/connectors?env=${env}`, "GET")}>Listar conectores Pluggy</button>
            </div>
          </section>

          <section className="panel">
            <h2>Ambientes e credenciais</h2>
            {envStatus ? (
              <table><thead><tr><th>Provedor</th><th>Status em {env}</th><th>Detalhe</th></tr></thead><tbody>
                {Object.entries(envStatus.providers).map(([name, p]: any) => (
                  <tr key={name}><td><b>{name}</b></td>
                    <td><span className={"tag " + (p.configured ? "ok" : "miss")}>{p.configured ? "configurado" : "não configurado"}</span></td>
                    <td className="muted small">{p.missing?.length ? <>Faltam: {p.missing.map((m: string) => <code key={m} style={{ marginRight: 6 }}>{m}</code>)}</> : p.baseUrl ?? p.note ?? ""}</td></tr>))}
              </tbody></table>
            ) : <p className="muted">Carregando…</p>}
            <p className="muted small">Sandbox e produção têm credenciais separadas (<code>EFI_SANDBOX_*</code> × <code>EFI_PRODUCTION_*</code>,
              <code>PLUGGY_SANDBOX_*</code> × <code>PLUGGY_PRODUCTION_*</code>). Configure na Vercel em Settings → Environment Variables; nunca no código.</p>
          </section>

          <section className="panel">
            <h2>Planos e chave de API da ferramenta</h2>
            <table><thead><tr><th>Plano</th><th>Preço</th><th>Chamadas/dia</th><th>Ambientes</th></tr></thead><tbody>
              <tr><td><b>Free Sandbox</b></td><td>R$ 0</td><td>200</td><td>sandbox</td></tr>
              <tr><td><b>Dev</b></td><td>R$ 29/mês*</td><td>5.000</td><td>sandbox + produção</td></tr>
              <tr><td><b>Pro</b></td><td>R$ 99/mês*</td><td>50.000</td><td>sandbox + produção</td></tr>
            </tbody></table>
            <p className="muted small">*Estrutura pronta, sem cobrança ativa nesta versão. Efí e Pluggy têm planos e contratos próprios —
              esta ferramenta não revende acesso a eles; você conecta suas credenciais.</p>
            <div className="row">
              <button className="btn2" disabled={busy} onClick={async () => { const d = await call("/api/v1/keys", "POST", { plan: "free" }); if (d?.apiKey) setApiKey(d.apiKey); }}>Gerar minha API key (Free)</button>
              {apiKey && <span className="small">Chave ativa nesta sessão: <code>{apiKey.slice(0, 12)}…</code></span>}
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
