// Prova no navegador do check-out sem internet (lib/contingencia.ts), com a base simulada (sem-rede/dados.mjs).
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/contingencia/provas_navegador.mjs <pasta-capturas>
// Não toca em nenhuma base: o navegador recebe as respostas daqui.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fixtures, dia, quartoPorNome } from "../sem-rede/dados.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/provas-hotel-contingencia";
mkdirSync(PASTA, { recursive: true });
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date());
const ANO = Number(HOJE.slice(0, 4));
const SERIE = "88888888-0000-4000-8000-000000000001";
const CODIGO = `BOSS-CT1-${String(ANO % 100).padStart(2, "0")}`;
const KIANDA = { id: "77777777-0000-4000-8000-0000000000a1", nome: "Kianda Comércio, Lda", nif: "5417000001" };
const ivaDe = (b, t) => Math.ceil(Math.round(Math.round(b * 100) * t * 100) / 10000) / 100;

// Três hóspedes em casa: sem caução (201), com caução maior que a conta (301, a da Kianda) e outro sem caução (204).
const estadia = (id, numero, nome, quarto, tipo, entrada, liquido, extras = [], caucao = 0, caucao_cliente = null) => ({
  reserva_id: id, numero, estado: "em_casa", hospede: nome, tipo, quarto, product_id: "p-aloj", taxa: 14, isencao: null,
  entrada, saida: HOJE, ate: dia(HOJE, 21), noites: [{ de: entrada, noites: Math.round((Date.parse(dia(HOJE, 21)) - Date.parse(entrada)) / 864e5), preco: 0, liquido, epoca: null }],
  extras, caucao, caucao_cliente,
});
const ESTADIAS = [
  estadia("e-201", 6801, "Joana Mbala", "201", "Duplo", dia(HOJE, -3), 40000, [{ product_id: "p-agua", descricao: "Água 1,5 L", quantidade: 2, preco: 600, taxa: 14, isencao: null }]),
  estadia("e-301", 6802, "Sophie Martin", "301", "Suite", dia(HOJE, -2), 65000, [], 200000, KIANDA),
  estadia("e-204", 6803, "Edson Manuel", "204", "Duplo", dia(HOJE, -1), 40000),
];
const PREPARAR = {
  ligada: true, motivo: null, limite_dias: 60, aviso_horas: 48, hoje: HOJE,
  series: [{ id: SERIE, ano: ANO, series_code: CODIGO, agt_series_code: "AGT-BOSS-CT1", ultimo_numero: 0, ultimo_hash: null }],
  cliente: { id: "99999999-0000-4000-8000-0000000000cf", name: "Consumidor final", nif: "999999999" },
  company: { name: "Hotel Baía Azul, Lda", nif: "5000000009", address: "Ilha de Luanda, Rua da Praia, 7" },
  settings: { city: "Luanda", phone: "+244 900 000 000" }, establishment: null, regime_sem_iva: null,
  clientes: [KIANDA, { id: "77777777-0000-4000-8000-0000000000a2", nome: "Ana Kiala", nif: "004512345LA041" }], estadias: ESTADIAS,
};

function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }

function contaDe(F, e) {
  const n = Math.max(1, Math.round((Date.parse(HOJE) - Date.parse(e.entrada)) / 864e5));
  const aloj = Math.round(n * e.noites[0].liquido * 100) / 100;
  const extras = e.extras.map((x) => { const s = x.quantidade * x.preco; return { id: `l-${x.product_id}`, descricao: x.descricao, quantidade: x.quantidade, preco: x.preco, taxa: 14, isencao: null, total: s + ivaDe(s, 14), origem: "recepcao", product_id: x.product_id }; });
  const total = aloj + ivaDe(aloj, 14) + extras.reduce((s, x) => s + x.total, 0);
  return {
    id: e.reserva_id, numero: e.numero, estado: "em_casa", origem: "balcao", tipo: e.tipo, tipo_id: "t", quarto: e.quarto, quarto_id: quartoPorNome(e.quarto).id,
    entrada: e.entrada, saida: HOJE, noites: n, adultos: 2, criancas: 0, total, preco_noite: e.noites[0].liquido * 1.14, hospede: { id: "h", nome: e.hospede, telefone: null, email: null },
    ficha: { documento_tipo: "bi", documento: "000", nacionalidade: "Angolana", nascimento: null, morada: null }, caucao: e.caucao, caucao_cliente: e.caucao_cliente,
    linhas: [{ id: null, descricao: `Alojamento · ${e.tipo} · quarto ${e.quarto} (x)`, quantidade: n, preco: e.noites[0].liquido, taxa: 14, isencao: null, total: aloj + ivaDe(aloj, 14), product_id: "p-aloj" }, ...extras],
    total_conta: total, por_pagar: total, documentos: [], se_sair_hoje: { total, noites: n, devolver: Math.max(0, e.caucao - total), por_pagar: Math.max(0, total - e.caucao) },
    fim: null, nota: null, horas: null, inicio: null, motivo: null, por_horas: false, criado_em: HOJE,
  };
}

async function contexto(browser, { escuro = false, largura = 390 } = {}) {
  const F = fixtures(HOJE, "recepcao");
  const estado = { semRede: false, chamadas: [], desconhecidas: new Set(), recusar: new Set() };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: F.eu.user_id, aud: "authenticated", role: "authenticated", email: "recepcao@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user.id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s]) => {
    if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s);
    const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "srcdoc");
    Object.defineProperty(HTMLIFrameElement.prototype, "srcdoc", { set(v) { (window.__impressos ??= []).push(v); d.set.call(this, v); }, get() { return d.get.call(this); } });
    window.print = () => {};
  }, [JSON.stringify(sessao)]);
  await ctx.route(`${SB}/**`, async (route) => {
    if (estado.semRede) return route.abort("internetdisconnected");
    const url = new URL(route.request().url());
    const json = (d, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(d), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/health") return json({ name: "GoTrue" });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    let args = {}; try { args = JSON.parse(route.request().postData() || "{}"); } catch {}
    if (url.pathname === "/functions/v1/contingencia-serie") { estado.chamadas.push({ fn: "contingencia-serie", args }); return json({ ok: true, ligada: true, preparar: PREPARAR, error: null }); }
    if (url.pathname.startsWith("/functions/v1/")) { estado.chamadas.push({ fn: url.pathname, args }); return json({ ok: true }); }
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1];
    estado.chamadas.push({ fn, args });
    switch (fn) {
      case "eu": return json(F.eu);
      case "painel": return json(F.painel);
      case "saldos_por_pagar": return json(F.saldos_por_pagar);
      case "problemas_abertos": return json(F.problemas_abertos);
      case "limpeza_quartos": return json(F.limpeza_quartos);
      case "verificacao_itens": return json(F.verificacao_itens);
      case "reservas": return json(F.reservas);
      case "copia_reservas": return json(F.copia_reservas);
      case "disponibilidade": return json(F.disponibilidade(args.p_entrada, args.p_saida));
      case "envios_avisos": return json([]);
      case "conta": { const e = ESTADIAS.find((x) => x.reserva_id === args.p_reserva); return json(e ? contaDe(F, e) : F.conta(args.p_reserva)); }
      case "checkout_contingencia": {
        if (estado.recusar.has(args.p_numero)) { estado.recusar.delete(args.p_numero); return json({ message: "Erro de prova: a base recusou.", code: "P0001" }, 400); }
        const e = ESTADIAS.find((x) => x.reserva_id === args.p_reserva);
        const usada = Math.min(e.caucao, args.p_total);
        return json({ envio: args.p_envio, accao: "checkout", estado: "feito", mensagem: null, feita_em: args.p_feita_em, recebido_em: new Date().toISOString(), quarto_id: null, reserva_id: args.p_reserva, repetido: false, numero: `FR ${CODIGO}/${args.p_numero}`, invoice_id: `i-${args.p_numero}`, total: args.p_total, caucao_usada: usada, devolver: e.caucao - usada });
      }
      case "contingencia_periodo": return json(null);
      default: estado.desconhecidas.add(fn); return json(null);
    }
  });
  const offline = async (sim) => { estado.semRede = sim; await ctx.setOffline(sim); };
  return { ctx, estado, offline };
}

const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });
const impressos = (page) => page.evaluate(() => window.__impressos ?? []);
const sha = (t) => createHash("sha256").update(t).digest("hex");

const browser = await chromium.launch();
try {
  const R = await contexto(browser);
  const p = await R.ctx.newPage();
  p.on("pageerror", (e) => console.log("  [erro na página]", e.message));
  await p.goto(`${BASE}/hoje`);
  await p.getByText("Grace Mendes").first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 40 && !R.estado.chamadas.some((c) => c.fn === "contingencia-serie"); i++) await espera(250);
  const prep = R.estado.chamadas.find((c) => c.fn === "contingencia-serie");
  ok(prep?.args?.aplicacao === "hotel" && /^[0-9a-f-]{36}$/.test(prep?.args?.aparelho ?? ""), "com internet, o aparelho prepara a série dele (contingencia-serie, aplicação hotel)", JSON.stringify(prep?.args));
  await p.evaluate(() => navigator.serviceWorker?.ready.then(() => true)).catch(() => {});
  for (const r of ["e-201", "e-301", "e-204"]) { await p.goto(`${BASE}/reserva?r=${r}`); await p.getByText("Conta do quarto").waitFor({ timeout: 15000 }); }
  await espera(800);

  // ── Sem internet: check-out da Joana (201), sem caução, factura com NIF de um cliente guardado, talão 80 mm
  await R.offline(true);
  await p.reload().catch(() => {});
  await p.goto(`${BASE}/reserva?r=e-201`).catch(() => {});
  await p.getByText("Joana Mbala").first().waitFor({ timeout: 20000 });
  ok(await p.getByText(/o check-out faz-se com a factura emitida neste aparelho/).isVisible().catch(() => false), "sem internet, a reserva diz que o check-out se faz com a factura do aparelho");
  await p.getByRole("button", { name: "Fazer o check-out" }).click();
  await p.getByText("Sem internet: a Factura-Recibo sai deste aparelho.").waitFor({ timeout: 8000 });
  const total1 = Math.round((3 * 40000 + ivaDe(120000, 14) + 1200 + ivaDe(1200, 14)) * 100) / 100;
  const textoFolha = (await p.locator("body").innerText()).replace(/[\u00a0\u202f]/g, " ");
  ok(textoFolha.includes("3 noites") && /Água 1,5 L/.test(textoFolha), "a conta tem as 3 noites e a água", textoFolha.slice(0, 300));
  await p.getByRole("radio", { name: "Numerário" }).click();
  await p.getByRole("button", { name: "Factura com NIF" }).click();
  await p.fill("#co-procura", "kianda");
  await p.getByRole("button", { name: /Kianda Comércio/ }).click();
  await p.getByRole("radio", { name: /Talão 80/ }).click();
  await foto(p, "01-checkout-sem-internet");
  await p.getByRole("button", { name: /Emitir a factura e fazer o check-out/ }).click();
  await p.getByText("Check-out feito sem internet").waitFor({ timeout: 10000 });
  let imp = await impressos(p);
  const talao = imp.at(-1) ?? "";
  ok(talao.includes(`FR ${CODIGO}/1`) || talao.includes("AGT-BOSS-CT1"), "o talão sai com o número da série do aparelho", talao.slice(0, 200));
  ok(talao.includes("Emitido em contingência, pendente de autorização."), "o talão leva a menção de contingência");
  ok(talao.includes("Kianda Comércio, Lda") && talao.includes("5417000001"), "o talão leva o nome e o NIF do cliente");
  ok(talao.includes('alt="QR do documento"'), "o talão leva o QR da AGT");
  ok(await p.getByText(/segue para o BOSS e para a AGT quando a ligação voltar/).first().isVisible(), "a reserva mostra que a factura está por enviar");
  await foto(p, "02-checkout-feito-sem-internet");

  // ── Sophie (301): caução de 200 000 maior que a conta; A4; o cliente é o da caução
  await p.goto(`${BASE}/reserva?r=e-301`).catch(() => {});
  await p.getByText("Sophie Martin").first().waitFor({ timeout: 20000 });
  await p.getByRole("button", { name: "Fazer o check-out" }).click();
  await p.getByText(/A factura vai para o mesmo cliente da caução: Kianda/).waitFor({ timeout: 8000 });
  ok(!(await p.getByRole("radio", { name: "Numerário" }).isVisible().catch(() => false)), "pago só com a caução: não pergunta como pagou");
  ok(await p.getByText("A devolver ao hóspede").isVisible(), "mostra o que se devolve da caução");
  await p.getByRole("radio", { name: "A4" }).click();
  await foto(p, "03-checkout-caucao-sem-internet");
  await p.getByRole("button", { name: /Emitir a factura e fazer o check-out/ }).click();
  await p.getByText("Check-out feito sem internet").waitFor({ timeout: 10000 });
  imp = await impressos(p);
  const a4 = imp.at(-1) ?? "";
  ok(a4.includes("size: A4") && a4.includes(`FR ${CODIGO}/2`) || a4.includes("size: A4") && a4.includes("AGT-BOSS-CT1"), "a factura em A4 é feita no aparelho, com o número seguinte", a4.slice(0, 200));
  ok(a4.includes("Emitido em contingência") && a4.includes("Kianda Comércio, Lda"), "o A4 leva a menção e o cliente da caução");
  ok(await p.getByText(/Devolva .* ao hóspede/).isVisible(), "diz quanto devolver ao hóspede");
  await p.screenshot({ path: `${PASTA}/04-checkout-caucao-feito.png`, fullPage: true });
  const a4page = await R.ctx.newPage();
  await a4page.setViewportSize({ width: 820, height: 1160 });
  await a4page.setContent(a4); await a4page.screenshot({ path: `${PASTA}/05-factura-a4-sem-internet.png`, fullPage: true }); await a4page.close();

  ok(!R.estado.chamadas.some((c) => c.fn === "checkout_contingencia"), "nada foi enviado enquanto não havia internet");
  // Não se sai da conta com facturas por enviar
  let alerta = null;
  p.once("dialog", async (d) => { alerta = d.message(); await d.dismiss(); });
  await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /Sair/.test(x.textContent ?? "")); b?.click(); });
  await espera(500);

  // ── A ligação volta: seguem por ordem, com o hash do aparelho
  await R.offline(false);
  for (let i = 0; i < 80 && R.estado.chamadas.filter((c) => c.fn === "checkout_contingencia").length < 2; i++) await espera(250);
  const envios = R.estado.chamadas.filter((c) => c.fn === "checkout_contingencia");
  ok(envios.length === 2 && envios[0].args.p_numero === 1 && envios[1].args.p_numero === 2, "ao voltar a ligação, as duas facturas seguem por ordem", envios.map((e) => e.args.p_numero).join(","));
  const h1 = sha(`${HOJE};FR ${CODIGO}/1;${total1.toFixed(2)};0`);
  ok(envios[0]?.args.p_hash === h1 && envios[0]?.args.p_total === total1, "o hash e o total são os da base (data;número;total;anterior)", `${envios[0]?.args.p_total} vs ${total1}`);
  ok(envios[1]?.args.p_hash === sha(`${HOJE};FR ${CODIGO}/2;${Number(envios[1]?.args.p_total).toFixed(2)};${h1}`), "a segunda factura encadeia o hash da primeira");
  ok(envios[0]?.args.p_cliente?.id === KIANDA.id && envios[0]?.args.p_pagamentos?.[0]?.forma === "numerario" && envios[0]?.args.p_noites === 3, "leva o cliente guardado, o numerário e as 3 noites", JSON.stringify(envios[0]?.args.p_cliente));
  ok(envios[1]?.args.p_pagamentos?.length === 0 && envios[1]?.args.p_cliente?.id === KIANDA.id, "a da caução vai sem pagamentos e ao cliente da caução");
  await p.goto(`${BASE}/reserva?r=e-201`).catch(() => {});
  await p.getByText(/já chegou ao BOSS/).waitFor({ timeout: 10000 }).catch(() => {});
  ok(await p.getByText(/já chegou ao BOSS/).isVisible().catch(() => false), "depois de enviada, a reserva diz que a factura chegou ao BOSS");

  // ── Recusada: fica, não se arruma, pára a emissão e volta a seguir sozinha
  R.estado.recusar.add(3);
  await R.offline(true);
  await p.goto(`${BASE}/reserva?r=e-204`).catch(() => {});
  await p.getByText("Edson Manuel").first().waitFor({ timeout: 20000 });
  await p.getByRole("button", { name: "Fazer o check-out" }).click();
  await p.getByRole("radio", { name: "Multicaixa" }).click();
  await p.getByRole("button", { name: /Emitir a factura e fazer o check-out/ }).click();
  await p.getByText("Check-out feito sem internet").waitFor({ timeout: 10000 });
  await R.offline(false);
  await p.getByText(/precisa da sua atenção/).first().waitFor({ timeout: 30000 }).catch(() => {});
  await p.getByRole("button", { name: /Ver$/ }).first().click().catch(() => {});
  ok(await p.getByText("Volta a seguir sozinha").first().isVisible().catch(() => false), "a factura recusada fica à vista e não se pode arrumar", "");
  await foto(p, "06-factura-recusada");
  await R.offline(true); await espera(300); await R.offline(false);
  for (let i = 0; i < 60 && R.estado.chamadas.filter((c) => c.fn === "checkout_contingencia" && c.args.p_numero === 3).length < 2; i++) await espera(250);
  ok(R.estado.chamadas.filter((c) => c.fn === "checkout_contingencia" && c.args.p_numero === 3).length === 2, "ao voltar a ligação, a recusada segue outra vez com o mesmo número");
  ok(alerta && /não chegou|não chegaram/.test(alerta), "com facturas por enviar, sair da conta é recusado", String(alerta));
  console.log("RPC desconhecidas:", [...R.estado.desconhecidas].join(", ") || "nenhuma");
  await R.ctx.close();

  // ── Escuro e computador (capturas)
  const E = await contexto(browser, { escuro: true, largura: 1280 });
  const pe = await E.ctx.newPage();
  await pe.goto(`${BASE}/hoje`); await pe.getByText("Grace Mendes").first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 40 && !E.estado.chamadas.some((c) => c.fn === "contingencia-serie"); i++) await espera(250);
  await pe.goto(`${BASE}/reserva?r=e-201`); await pe.getByText("Conta do quarto").waitFor({ timeout: 15000 }); await espera(500);
  await E.offline(true);
  await pe.reload().catch(() => {}); await pe.getByText("Joana Mbala").first().waitFor({ timeout: 20000 });
  await pe.getByRole("button", { name: "Fazer o check-out" }).click();
  await pe.getByText("Sem internet: a Factura-Recibo sai deste aparelho.").waitFor({ timeout: 8000 });
  await pe.getByRole("button", { name: "Factura com NIF" }).click();
  await pe.fill("#co-nif", "004512345LA049"); await pe.fill("#co-nome", "Cliente Novo Prova");
  await foto(pe, "07-checkout-sem-internet-computador-escuro");
  await E.ctx.close();
} finally {
  await browser.close();
}
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
