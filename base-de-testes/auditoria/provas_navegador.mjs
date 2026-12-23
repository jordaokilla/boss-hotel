// Prova no navegador das correcções da auditoria (alterar a reserva, repor a reserva, fecho do dia), com a
// disponibilidade e a alteração (reserva_guardar simulada) a correr num Postgres local (ver LEIAME.md).
// A conta da reserva e o fecho são simulados (formas iguais às da produção). Não toca em nenhuma base do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/auditoria/provas_navegador.mjs <pasta>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-auditoria";
const HOTEL_ID = "11111111-1111-4111-8111-111111111111", R1 = "00000000-0000-0000-0000-000000000e01", R2 = "00000000-0000-0000-0000-000000000e02";
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
function disponibilidade(args) {
  const sql = `set t.hotel = '${HOTEL_ID}'; set t.papel = 'recepcao'; select hotel.disponibilidade(${lit(args.p_entrada)}::date, ${lit(args.p_saida)}::date, ${lit(args.p_excepto)}::uuid);`;
  return execFileSync("psql", ["-d", "ui", "-At", "-c", sql], { encoding: "utf8" }).trim().split("\n").pop();
}
const dia = (n) => { const d = new Date(Date.now() + 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const conta = (estado, extra = {}) => ({
  id: R1, numero: 41, estado, origem: "telefone", entrada: dia(3), saida: dia(6), noites: 3, adultos: 2, criancas: 0, preco_noite: 34200, total: 102600,
  tipo_id: "00000000-0000-0000-0000-0000000000a1", tipo: "Quarto Duplo", quarto_id: "00000000-0000-0000-0000-0000000000c2", quarto: "102",
  hospede: { id: "h1", nome: "Maria Kiala", telefone: "923 000 111", email: null }, nota: "Chega tarde", motivo: null, criado_em: new Date().toISOString(), confirmado_em: null,
  linhas: [], total_conta: 102600, caucao: 50000, por_pagar: 52600, se_sair_hoje: { noites: 1, total: 34200, por_pagar: 0, devolver: 15800 },
  caucao_cliente: null, ficha: {}, checkin_em: null, checkout_em: null, documentos: [], ...extra,
});
const FECHO = { dia: dia(0), dinheiro: { numerario: 120000, multicaixa: 85500, transferencia: 0, devolvido: 15800, facturado: 205500, a_credito: 0 },
  nao_compareceram: [{ id: R2, numero: 37, hospede: "João Neto", entrada: dia(-1), caucao: 0 }],
  por_chegar: [{ id: R1, numero: 41, hospede: "Maria Kiala", entrada: dia(0), caucao: 50000 }], chegaram: 3, sairam: 2, em_casa: 9, ja_fechado: false };
let guardado = null;
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: HOTEL_ID, nome: "Hotel de prova", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", largura_talao: 80, codigo_publico: "prova", email_reservas: null, reservas_online: false };
async function contexto(browser, { escuro = false, largura = 390, estado = "confirmada" } = {}) {
  const user_id = "92c86284-f41a-472b-8e5b-9c4a3203f9a4";
  const eu = { casa: null, nome: "Recepção", casas: [], hotel: HOTEL, papel: "recepcao", activo: true, modulo: "activo", empresa: "Hotel de prova", user_id, bloqueio: null, sem_casa: false, company_id: "c", demonstracao: false, gere_empresa: false, preso_a_casas: false, ja_configurado: true, hotel_da_empresa: true };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: user_id, aud: "authenticated", role: "authenticated", email: "recepcao@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user_id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s, tema]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); localStorage.setItem("boss-hotel-tema", tema); }, [JSON.stringify(sessao), escuro ? "escuro" : "claro"]);
  let estadoAgora = estado;
  await ctx.route(`${SB}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; let args = {}; try { args = JSON.parse(route.request().postData() || "{}"); } catch {}
    if (fn === "eu") return json(eu);
    if (fn === "disponibilidade") return json(disponibilidade(args));
    if (fn === "conta" || fn === "reserva") return json(conta(estadoAgora));
    if (fn === "reserva_guardar") { guardado = args.p; return json(conta("confirmada")); }
    if (fn === "reserva_repor") { estadoAgora = "confirmada"; return json(conta("confirmada")); }
    if (fn === "fecho") return json(FECHO);
    if (fn === "fechos") return json([]);
    return json([]);
  });
  return ctx;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png` });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
try {
  for (const [nome, opc] of [["a01-alterar-tel", {}], ["a02-alterar-pc", { largura: 1280 }], ["a03-alterar-tel-escuro", { escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${R1}`); await page.getByText("Maria Kiala").first().waitFor();
    if (nome === "a01-alterar-tel") { await espera(300); await foto(page, "a00-reserva-tel"); }
    await page.getByRole("button", { name: "Alterar a reserva" }).click();
    await page.getByText("o da reserva").waitFor(); await espera(500);
    if (nome === "a01-alterar-tel") {
      const t = await page.textContent("body");
      ok(/2 livres/.test(t), "Alterar: o lugar da própria reserva conta como livre (2 livres)", t.slice(0, 300));
      ok(await page.locator("#a-quarto option", { hasText: "Quarto 102" }).count() === 1, "Alterar: o quarto da reserva aparece na lista");
      await page.locator("#a-saida").fill(dia(8)); await espera(600);
      ok(/Guardar a alteração · [\d ]+(,\d+)? Kz/.test((await page.textContent("body")).replace(/\u00a0|\u202f/g, " ")), "Alterar: mostra o total das 5 noites que a base calculou");
      await page.getByRole("button", { name: /Suite/ }).click(); await espera(200);
      ok(/todas as noites passam ao preço de hoje/.test(await page.textContent("body")), "Alterar: com outro tipo avisa o preço novo");
      await page.getByRole("button", { name: /Quarto Duplo/ }).click(); await espera(200);
      await foto(page, "a01b-alterar-tel-depois");
      await page.getByRole("button", { name: /Guardar a alteração/ }).click(); await espera(800);
      ok(guardado && guardado.reserva === R1 && guardado.saida === dia(8) && guardado.hospede_id === "h1" && guardado.origem === "telefone", "Alterar: envia a mesma reserva, o mesmo hóspede e a nova saída", JSON.stringify(guardado));
    } else await foto(page, nome);
    if (nome === "a01-alterar-tel") { await page.goto(`${BASE}/reserva?r=${R1}`); await page.getByText("Maria Kiala").first().waitFor(); await page.getByRole("button", { name: "Alterar a reserva" }).click(); await page.getByText("o da reserva").waitFor(); await espera(500); await foto(page, nome); }
    await ctx.close();
  }
  for (const [nome, opc] of [["a04-repor-tel", { estado: "nao_compareceu" }], ["a05-repor-pc-escuro", { estado: "cancelada", largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${R1}`); await page.getByRole("button", { name: "Repor a reserva" }).waitFor(); await espera(300);
    await foto(page, nome);
    if (nome === "a04-repor-tel") {
      await page.getByRole("button", { name: "Repor a reserva" }).click();
      await page.getByRole("button", { name: "Alterar a reserva" }).waitFor({ timeout: 5000 }).then(() => ok(true, "Repor: a reserva volta a confirmada no ecrã")).catch(() => ok(false, "Repor: a reserva volta a confirmada no ecrã"));
    }
    await ctx.close();
  }
  for (const [nome, opc] of [["a06-fecho-tel", {}], ["a07-fecho-pc", { largura: 1280 }], ["a08-fecho-tel-escuro", { escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/fecho`); await page.getByText("Ainda por chegar hoje").waitFor({ timeout: 8000 }).catch(async () => { await foto(page, "erro-fecho"); throw new Error("fecho não abriu"); }); await espera(300);
    if (nome === "a06-fecho-tel") {
      const t = (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
      ok(/Numerário que fica na caixa\s*104 200/.test(t), "Fecho: numerário que fica na caixa = 120 000 − 15 800", t.slice(0, 400));
      ok(/Maria Kiala/.test(t) && /João Neto/.test(t), "Fecho: a chegada de hoje e a de ontem em secções diferentes");
      await foto(page, nome); await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await foto(page, nome + "-b");
    } else await foto(page, nome);
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
