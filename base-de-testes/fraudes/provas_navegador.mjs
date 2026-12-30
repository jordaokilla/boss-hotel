// Prova no navegador dos ecrãs contra fraudes: «Para conferir» na Gestão, aviso no Hoje, numerário contado no Fecho,
// «Foi usado sem hóspede» na Limpeza e caução ao cancelar (só o gerente devolve).
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/fraudes/provas_navegador.mjs <pasta-capturas>
// Não toca em nenhuma base: o navegador recebe as respostas daqui.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fixtures, dia } from "../sem-rede/dados.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/provas-hotel-fraudes";
mkdirSync(PASTA, { recursive: true });
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date());
const agora = (h) => new Date(Date.now() - h * 3600e3).toISOString();

const OCORRENCIAS = [
  { id: "o1", tipo: "preco_abaixo", texto: "Preço combinado 30 000 Kz por noite, 34 % abaixo da tabela (45 600 Kz).", valor: 15600, feito_em: agora(1), feito_por: "Nelson Costa", reserva_id: "r-6875", reserva_numero: 6875, hospede: "Grace Mendes", quarto: "208", conferido_em: null, conferido_por: null, nota: null, minha: false },
  { id: "o2", tipo: "caucao_devolvida", texto: "Reserva cancelada com a caução devolvida em numerário.", valor: 50000, feito_em: agora(3), feito_por: "Ana Gerente", reserva_id: "r-6876", reserva_numero: 6876, hospede: "Hélder Cardoso", quarto: "105", conferido_em: null, conferido_por: null, nota: null, minha: true },
  { id: "o3", tipo: "quarto_usado", texto: "Quarto 204 encontrado usado sem hóspede no sistema: cama desfeita, duas toalhas usadas.", valor: null, feito_em: agora(5), feito_por: "Rosa Sebastião", reserva_id: null, reserva_numero: null, hospede: null, quarto: "204", conferido_em: null, conferido_por: null, nota: null, minha: false },
  { id: "o4", tipo: "conta_anulada", texto: "Linha anulada na conta: Minibar · Cerveja (2 × 1 500 Kz). Motivo: lançada no quarto errado.", valor: 3420, feito_em: agora(26), feito_por: "Ana Gerente", reserva_id: "r-6877", reserva_numero: 6877, hospede: "Isabel Ventura", quarto: "303", conferido_em: agora(20), conferido_por: "Jordão (dono)", nota: "Visto com o bar.", minha: false },
];

function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }

async function contexto(browser, { papel = "gerente", escuro = false, largura = 390 } = {}) {
  const F = fixtures(HOJE, papel === "limpeza" ? "limpeza" : "recepcao");
  F.eu = { ...F.eu, papel };
  const estado = { chamadas: [], desconhecidas: new Set(), conferidas: new Set(), fechado: null };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: F.eu.user_id, aud: "authenticated", role: "authenticated", email: "equipa@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user.id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); }, [JSON.stringify(sessao)]);
  await ctx.route(`${SB}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (d, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(d), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    if (url.pathname.startsWith("/functions/v1/")) return json({ ok: true, ligada: false });
    let args = {}; try { args = JSON.parse(route.request().postData() || "{}"); } catch {}
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1];
    estado.chamadas.push({ fn, args });
    const lista = () => OCORRENCIAS.map((o) => (estado.conferidas.has(o.id) ? { ...o, conferido_em: new Date().toISOString(), conferido_por: "Ana Gerente" } : o));
    switch (fn) {
      case "eu": return json(F.eu);
      case "painel": return json(F.painel);
      case "saldos_por_pagar": return json(F.saldos_por_pagar);
      case "problemas_abertos": return json(F.problemas_abertos);
      case "limpeza_quartos": return json(F.limpeza_quartos);
      case "verificacao_itens": return json(F.verificacao_itens);
      case "reservas": return json(F.reservas);
      case "copia_reservas": return json(F.copia_reservas);
      case "envios_avisos": return json([]);
      case "alertas_reservas": return json({});
      case "cancelamento_previsto": return json(null);
      case "tipos": return json(F.tipos);
      case "quartos": return json(F.quartos);
      case "conta": { const c = F.conta(args.p_reserva); return json({ ...c, caucao: args.p_reserva === "r-6875" ? 50000 : c.caucao }); }
      case "ocorrencias": {
        if (papel !== "gerente") return json({ message: "Só o gerente.", code: "42501" }, 403);
        const l = lista();
        const por = l.filter((o) => !o.conferido_em);
        return json({ desconto_max_recepcao: 10, por_conferir: por.length, lista: args.p_todas ? l : por });
      }
      case "ocorrencia_conferir": estado.conferidas.add(args.p_id); return json({ ok: true });
      case "desconto_max_guardar": return json({ desconto_max_recepcao: args.p_valor });
      case "limpeza_uso": return json({ ok: true, quarto: "204" });
      case "fecho": return json(fecho());
      case "fechos": return json([]);
      case "fecho_fechar": estado.fechado = args; return json({ ...fecho(), numerario_contado: args.p_contado, diferenca: args.p_contado - 132000, fechado: true, nao_compareceram_n: 0 });
      default: estado.desconhecidas.add(fn); return json(null);
    }
    function fecho() {
        const hojeL = lista().filter((o) => o.feito_em.slice(0, 10) >= dia(HOJE, -1));
        return ({ dia: HOJE, dinheiro: { a_credito: 0, devolvido: 50000, facturado: 412000, numerario: 182000, multicaixa: 230000, transferencia: 0 }, nao_compareceram: [], por_chegar: [], chegaram: 3, sairam: 2, em_casa: 11, ja_fechado: false, numerario_esperado: 132000, para_conferir: hojeL.filter((o) => !o.conferido_em), por_conferir_total: lista().filter((o) => !o.conferido_em).length });
    }
  });
  return { ctx, estado };
}

const foto = (page, nome, completa = false) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: completa });
const texto = async (p) => (await p.locator("body").innerText()).replace(/[\u00a0\u202f]/g, " ");

const browser = await chromium.launch();
try {
  for (const [escuro, largura, suf] of [[false, 390, "telemovel"], [true, 390, "telemovel-escuro"], [false, 1280, "computador"], [true, 1280, "computador-escuro"]]) {
    const primeira = suf === "telemovel";
    // ── Gerente: Hoje com o aviso e Gestão › Para conferir
    const G = await contexto(browser, { papel: "gerente", escuro, largura });
    const p = await G.ctx.newPage();
    p.on("pageerror", (e) => console.log("  [erro na página]", e.message));
    await p.goto(`${BASE}/hoje`);
    await p.getByText("3 operações por conferir").waitFor({ timeout: 20000 });
    if (primeira) ok(true, "Hoje: o gerente vê «3 operações por conferir»");
    await foto(p, `01-hoje-gerente-${suf}`);
    await p.getByText("3 operações por conferir").click();
    await p.waitForURL(/aba=conferir/, { timeout: 10000 });
    await p.getByText(/34 % abaixo da tabela/).waitFor({ timeout: 10000 });
    if (primeira) {
      ok(true, "o aviso leva à Gestão › Para conferir");
      const t = await texto(p);
      ok(t.includes("Grace Mendes") && t.includes("Nelson Costa") && /15 600/.test(t), "a lista mostra o hóspede, quem fez e o valor", t.slice(0, 400));
      ok(!t.includes("Visto com o bar."), "«Por conferir» não mostra as já conferidas");
      ok(/10\s*%|10$/m.test(t) || (await p.locator('input[value="10"]').count()) > 0, "mostra o desconto máximo da recepção (10 %)");
    }
    await foto(p, `02-para-conferir-${suf}`, true);
    if (primeira) {
      const botoes = p.getByRole("button", { name: "Conferir" });
      const n = await botoes.count();
      ok(n === 2, "só aparecem 2 botões «Conferir» (a caução devolvida pelo próprio gerente não tem)", `n=${n}`);
      ok(await p.getByText("Feito por si: confere outro gerente ou o dono.").isVisible(), "a do próprio gerente diz que confere outro gerente ou o dono");
      await botoes.first().click();
      await espera(400);
      const confirmar = p.getByRole("button", { name: "Marcar como conferido" });
      await confirmar.click().catch(() => {});
      for (let i = 0; i < 20 && !G.estado.chamadas.some((c) => c.fn === "ocorrencia_conferir"); i++) await espera(200);
      ok(G.estado.chamadas.some((c) => c.fn === "ocorrencia_conferir" && c.args.p_id === "o1"), "«Conferir» chama ocorrencia_conferir com a ocorrência certa", JSON.stringify(G.estado.chamadas.filter((c) => c.fn.startsWith("ocorr"))));
      await espera(600);
      await p.getByRole("tab", { name: "Últimos 30 dias" }).click().catch(() => p.getByText("Últimos 30 dias").click());
      await p.getByText("Visto com o bar.").waitFor({ timeout: 8000 }).then(() => ok(true, "«Últimos 30 dias» mostra as conferidas, com a nota")).catch(() => ok(false, "«Últimos 30 dias» mostra as conferidas"));
      await foto(p, `03-ultimos-30-dias-${suf}`, true);
    }

    // ── Gerente: Fecho com numerário contado
    await p.goto(`${BASE}/fecho`);
    await p.getByText(/Para o gerente conferir/).waitFor({ timeout: 15000 });
    if (primeira) {
      const t = await texto(p);
      ok(/132 000/.test(t), "Fecho: mostra o numerário esperado (132 000 Kz)", t.slice(0, 500));
    }
    await foto(p, `04-fecho-${suf}`, true);
    if (primeira) {
      await p.getByLabel(/Numerário contado/).fill("130000");
      await p.getByRole("button", { name: /Fechar o dia/ }).last().click();
      await espera(500);
      const conf = p.getByRole("button", { name: /Fechar o dia|Confirmar/ }).last();
      if (!G.estado.fechado) await conf.click().catch(() => {});
      for (let i = 0; i < 20 && !G.estado.fechado; i++) await espera(200);
      ok(G.estado.fechado?.p_contado === 130000, "fecho_fechar recebe o numerário contado", JSON.stringify(G.estado.fechado));
      await espera(800);
      const t2 = await texto(p);
      ok(/Falta/.test(t2) && /2 000/.test(t2), "depois de fechar mostra «Falta 2 000 Kz»", t2.slice(0, 600));
      await foto(p, `05-fecho-fechado-${suf}`, true);
    }
    ok(G.estado.desconhecidas.size === 0 || primeira === false, `sem chamadas desconhecidas (gerente, ${suf})`, [...G.estado.desconhecidas].join(", "));
    await G.ctx.close();

    // ── Recepção: cancelar reserva com caução (sem «devolver») e sem aviso no Hoje
    const R = await contexto(browser, { papel: "recepcao", escuro, largura });
    const pr = await R.ctx.newPage();
    pr.on("pageerror", (e) => console.log("  [erro na página]", e.message));
    await pr.goto(`${BASE}/hoje`);
    await pr.getByText("Grace Mendes").first().waitFor({ timeout: 20000 });
    if (primeira) {
      await espera(800);
      ok(!(await pr.getByText(/por conferir/).count()) && !R.estado.chamadas.some((c) => c.fn === "ocorrencias"), "Hoje: a recepção não vê nem pede «por conferir»");
    }
    await pr.goto(`${BASE}/reserva?r=r-6875`);
    await pr.getByText("Grace Mendes").first().waitFor({ timeout: 15000 });
    await pr.getByRole("button", { name: "Cancelar", exact: true }).click();
    await pr.getByText(/de caução. O que faz com ela/).waitFor({ timeout: 8000 });
    if (primeira) {
      ok((await pr.getByRole("button", { name: "Cancelar e devolver a caução" }).count()) === 0, "recepção: não há «Cancelar e devolver a caução»");
      ok(await pr.getByText("Só um gerente devolve a caução").isVisible(), "recepção: explica que só o gerente devolve");
    }
    await foto(pr, `06-cancelar-recepcao-${suf}`);
    await R.ctx.close();

    // ── Limpeza: «Foi usado sem hóspede»
    const L = await contexto(browser, { papel: "limpeza", escuro, largura });
    const pl = await L.ctx.newPage();
    pl.on("pageerror", (e) => console.log("  [erro na página]", e.message));
    await pl.goto(`${BASE}/limpeza`);
    const botao = pl.getByRole("button", { name: /Foi usado sem hóspede/ }).first();
    await botao.waitFor({ timeout: 20000 });
    await foto(pl, `07-limpeza-${suf}`);
    await botao.click();
    await pl.getByText("O que encontrou (opcional)").waitFor({ timeout: 8000 });
    await pl.locator("textarea").fill("Cama desfeita e duas toalhas usadas");
    await foto(pl, `08-limpeza-usado-${suf}`);
    if (primeira) {
      await pl.getByRole("button", { name: "Avisar o gerente" }).click();
      await pl.getByText(/O gerente foi avisado/).waitFor({ timeout: 8000 }).then(() => ok(true, "limpeza: aviso enviado e confirmação no ecrã")).catch(() => ok(false, "limpeza: confirmação no ecrã"));
      const c = L.estado.chamadas.find((x) => x.fn === "limpeza_uso");
      ok(c?.args?.p_nota === "Cama desfeita e duas toalhas usadas" && !!c?.args?.p_quarto, "limpeza_uso recebe o quarto e a nota", JSON.stringify(c?.args));
      await foto(pl, `09-limpeza-avisado-${suf}`);
    }
    await L.ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${passou} de ${passou + falhou} provas passaram.`);
process.exit(falhou ? 1 : 0);
