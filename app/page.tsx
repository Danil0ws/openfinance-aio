"use client";
import { useEffect, useMemo, useState } from "react";
import { FLOWS, type Flow } from "@/lib/core";

export default function Page() {
  const [sel, setSel] = useState<Flow>(FLOWS[4]);
  const [body, setBody] = useState(JSON.stringify(FLOWS[4].body ?? {}, null, 2));
  const [out, setOut] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState<{ consentId?: string; paymentId?: string; enrollmentId?: string }>({});
  const [adapters, setAdapters] = useState<any>(null);
  const groups = useMemo(() => [...new Set(FLOWS.map((f) => f.group))], []);

  useEffect(() => { fetch("/api/v1/adapters").then((r) => r.json()).then(setAdapters).catch(() => {}); }, []);

  function pick(f: Flow) {
    setSel(f);
    let b = JSON.stringify(f.body ?? {}, null, 2);
    if (ctx.enrollmentId) b = b.replace("{enrollmentId}", ctx.enrollmentId);
    setBody(b); setOut("");
  }
  const resolvedPath = sel.path.replace("{consentId}", ctx.consentId ?? "{consentId}").replace("{paymentId}", ctx.paymentId ?? "{paymentId}");
  const curl = `curl -X ${sel.method} ${typeof window !== "undefined" ? window.location.origin : ""}${resolvedPath}${sel.method !== "GET" && sel.method !== "DELETE" ? ` \\\n  -H 'Content-Type: application/json' \\\n  -d '${body.replace(/\n/g, "")}'` : ""}`;

  async function run() {
    setBusy(true); setOut("executando…");
    try {
      const r = await fetch(resolvedPath, { method: sel.method, headers: { "Content-Type": "application/json" }, body: sel.method === "GET" || sel.method === "DELETE" ? undefined : body });
      const data = await r.json();
      setOut(`HTTP ${r.status}\n\n` + JSON.stringify(data, null, 2));
      setCtx((c) => ({ ...c, consentId: data.consentId ?? data.automaticConsent?.consentId ?? c.consentId, paymentId: data.paymentId ?? data.firstPayment?.paymentId ?? c.paymentId, enrollmentId: data.enrollmentId ?? c.enrollmentId }));
    } catch (e: any) { setOut("Erro: " + e.message); }
    setBusy(false);
  }

  return (
    <>
      <header className="top">
        <div><div className="logo">OpenFinance <span>AIO</span><span className="badge">SANDBOX MOCK</span><span className="badge blue">API + MCP</span></div>
        <div className="sub">Dados · Pix · Consentimento · Discovery/DCR — playground estilo exemplos de integração, com banco mock embutido</div></div>
        <div className="row" style={{ margin: 0 }}>
          <a href="/api/v1/openapi.json" target="_blank">OpenAPI</a>
          <a href="/api/mcp" target="_blank">MCP</a>
          <a href="https://github.com/Danil0ws/openfinance-aio" target="_blank">GitHub</a>
        </div>
      </header>
      <div className="wrap">
        <aside className="side">
          {groups.map((g) => (
            <div key={g}><h3>{g}</h3>
              {FLOWS.filter((f) => f.group === g).map((f) => (
                <button key={f.id} className={"flow" + (f.id === sel.id ? " on" : "")} onClick={() => pick(f)}>
                  <span className={"m " + f.method}>{f.method}</span>{f.title}
                </button>))}
            </div>))}
        </aside>
        <main className="main">
          <div className="grid" style={{ marginBottom: 16 }}>
            <div className="stat"><b>{FLOWS.length}</b>fluxos executáveis</div>
            <div className="stat"><b>4</b>adaptadores (mock · Efí · Pluggy · mock-bank)</div>
            <div className="stat"><b>19</b>tools MCP para agentes</div>
            <div className="stat"><b>R$ 0</b>dinheiro real no sandbox</div>
          </div>
          <div className="notice" style={{ marginBottom: 16 }}>
            ⚠️ <b>Mock ≠ produção.</b> Por padrão tudo roda contra o banco mock embutido (nenhum valor real se move).
            Pagamento/dados reais exigem ser participante autorizado do Open Finance Brasil ou usar um ITP/agregador
            licenciado (ex.: Efí, Pluggy) com credenciais próprias via variáveis de ambiente — veja o README.
          </div>
          <section className="card">
            <div className="sub">{sel.group} · {sel.phase}{sel.real === "publico" ? " · fonte pública real" : " · sandbox mock"}</div>
            <h1>{sel.title}</h1>
            <p className="muted">{sel.desc}</p>
            {sel.scopes && <p className="muted">Escopos: {sel.scopes.map((s) => <code key={s} style={{ marginRight: 8 }}>{s}</code>)}</p>}
            <div className="path"><span className={"m " + sel.method}>{sel.method}</span>{resolvedPath}</div>
            {(ctx.consentId || ctx.paymentId || ctx.enrollmentId) && (
              <p className="muted">Contexto da sessão: {ctx.consentId && <>consentId=<code>{ctx.consentId}</code> </>}{ctx.paymentId && <>paymentId=<code>{ctx.paymentId}</code> </>}{ctx.enrollmentId && <>enrollmentId=<code>{ctx.enrollmentId}</code></>}</p>)}
            {sel.method !== "GET" && sel.method !== "DELETE" && (
              <><h2 style={{ marginTop: 16 }}>Request body</h2><textarea value={body} onChange={(e) => setBody(e.target.value)} /></>)}
            <div className="row">
              <button className="btn" onClick={run} disabled={busy}>{busy ? "Executando…" : "▶ Executar fluxo"}</button>
              <button className="btn2" onClick={() => navigator.clipboard.writeText(curl)}>Copiar cURL</button>
              <button className="btn2" onClick={() => navigator.clipboard.writeText(`const r = await fetch("${resolvedPath}", { method: "${sel.method}", headers: {"Content-Type":"application/json"}${sel.method === "GET" || sel.method === "DELETE" ? "" : `, body: JSON.stringify(${body})`} });\nconsole.log(await r.json());`)}>Copiar código JS</button>
            </div>
            <h2>cURL</h2><pre>{curl}</pre>
            {out && <><h2>Response</h2><pre>{out}</pre></>}
          </section>
          <section className="card">
            <h2>Roteiro rápido (2 minutos)</h2>
            <ol className="muted" style={{ lineHeight: 1.9 }}>
              <li><b>Discovery + DCR</b> — como um cliente se registra num banco FAPI-BR.</li>
              <li><b>Criar consentimento → Aprovar</b> (user-ok / password-ok / MFA 123456, igual sandbox Pluggy).</li>
              <li><b>Dados</b> — contas, extrato, cartões, crédito, investimentos, câmbio, seguros, previdência.</li>
              <li><b>Pix</b> — imediato, agendado, recorrente, Automático e JSR/biometria; depois consultar, cancelar e devolver.</li>
            </ol>
            {adapters && <><h2>Adaptadores</h2><pre>{JSON.stringify(adapters, null, 2)}</pre></>}
          </section>
        </main>
      </div>
    </>
  );
}
