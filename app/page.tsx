"use client";
import { useEffect, useMemo, useState } from "react";
import { FLOWS, DIRECTORY, PAYMENT_GUIDES, SETTLEMENT, type Flow } from "@/lib/core";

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
  const [donation, setDonation] = useState({ amount: "0.01", key: "", name: "" });
  const [apiKey, setApiKey] = useState("");
  const groups = useMemo(() => [...new Set(FLOWS.map((f) => f.group))], []);
  const prod = env === "production";

  useEffect(() => { fetch("/api/v1/environments").then((r) => r.json()).then(setEnvs).catch(() => {}); }, []);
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
  const donate = () => call(`/api/v1/donations?env=${env}&provider=${provider}`, "POST", {
    amount: donation.amount, confirmProduction: confirmProd,
    creditor: donation.key ? { key: donation.key, name: donation.name || "Doação" } : undefined,
  });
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

          <section className="panel">
            <h2>Doação de teste — R$ 0,01</h2>
            <p className="muted">Fluxo pré-configurado para validar a iniciação real com o menor valor. No sandbox roda no mock;
              em produção, via Efí (chave Pix do recebedor) ou Pluggy (recipient configurado), sempre com a confirmação acima.
              Recebedor padrão pode vir de <code>DONATION_PIX_KEY</code> / <code>DONATION_RECIPIENT_ID</code>.</p>
            <p className="muted small">{SETTLEMENT[provider]}</p>
            <div className="row">
              <label>Valor (R$) <input type="text" value={donation.amount} onChange={(e) => setDonation({ ...donation, amount: e.target.value })} style={{ width: 90 }} /></label>
              <label>Chave Pix do recebedor <input type="text" placeholder="email, CPF, telefone ou EVP" value={donation.key} onChange={(e) => setDonation({ ...donation, key: e.target.value })} style={{ width: 240 }} /></label>
              <label>Nome <input type="text" value={donation.name} onChange={(e) => setDonation({ ...donation, name: e.target.value })} style={{ width: 180 }} /></label>
              <button className={"btn" + (prod ? " danger" : "")} onClick={donate} disabled={busy}>Doar {donation.amount} via {provider}</button>
            </div>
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
