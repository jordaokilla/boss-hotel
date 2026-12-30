// Prova no navegador do preço por ocupação (migração 20270740090000_hotel_preco_por_ocupacao.sql). As funções do hotel
// correm na base local «provas_hotel», montada por appbossao/supabase/tests/hotel/correr.sh (o hotel «Ocupação» das
// provas 20_provas_ocupacao.sql). Só a sessão e o «eu» são simulados. Não toca em nenhuma base do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/ocupacao/provas_navegador.mjs <pasta>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-ocupacao";
const HOTEL_ID = "00000000-0000-0000-0000-000000000201";
const UID = { gerente: "00000000-0000-0000-0000-0000000002f2", recepcao: "00000000-0000-0000-0000-0000000002f1" };
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
function sql(corpo, papel = "gerente") {
  const s = `set t.hoje = '2027-07-01'; set t.hora = '10:00'; set t.uid = '${UID[papel]}'; set t.gere = '${papel === "gerente" ? UID.gerente : ""}'; ${corpo}`;
  try { return { ok: true, body: execFileSync("psql", ["-h", "/tmp", "-p", "5499", "-U", "postgres", "-d", "provas_hotel", "-At", "-v", "ON_ERROR_STOP=1", "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").pop() || "null" }; }
  catch (e) { const m = String(e.stderr).match(/ERROR:\s+(.*)/); if (process.env.DEPURAR) console.log("  [base]", m?.[1], corpo.slice(0, 200)); return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: "P0001" }) }; }
}
// Chama hotel.<fn> com os argumentos pelo nome, como o PostgREST.
function rpc(fn, a, papel) {
  const args = Object.entries(a).map(([k, v]) => `${k} => ${v !== null && typeof v === "object" ? `${lit(JSON.stringify(v))}::jsonb` : lit(v)}`).join(", ");
  return sql(`select hotel.${fn}(${args})`, papel);
}
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: HOTEL_ID, nome: "Hotel Ocupação", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", largura_talao: 80, codigo_publico: "ocupacao", email_reservas: null, reservas_online: true };
async function contexto(browser, { escuro = false, largura = 390, papel = "gerente" } = {}) {
  const user_id = UID[papel];
  const eu = { casa: null, nome: papel === "gerente" ? "Gina Gerente" : "Rui Recepção", casas: [], hotel: HOTEL, papel, activo: true, modulo: "activo", empresa: "Hotel Ocupação", user_id, bloqueio: null, sem_casa: false, company_id: "c", demonstracao: false, gere_empresa: papel === "gerente", preso_a_casas: false, ja_configurado: true, hotel_da_empresa: true };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: user_id, aud: "authenticated", role: "authenticated", email: "x@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user_id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s, tema]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); localStorage.setItem("boss-hotel-tema", tema); }, [JSON.stringify(sessao), escuro ? "escuro" : "claro"]);
  await ctx.route(`${SB}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; let a = {}; try { a = JSON.parse(route.request().postData() || "{}"); } catch {}
    if (fn === "eu") return json(eu);
    if (["copia_reservas", "envios_avisos", "contingencia_preparar", "hospedes_procurar"].includes(fn)) return json(fn === "hospedes_procurar" ? [] : null);
    const r = rpc(fn, a, papel);
    return json(r.body, r.ok ? 200 : 400);
  });
  return ctx;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png` });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const texto = async (page) => (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
const browser = await chromium.launch();
try {
  // 1. Gestão › Quartos: a lista diz os preços por ocupação; o tipo abre com a tabela.
  for (const [nome, opc] of [["o01-quartos-tel", {}], ["o02-quartos-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=quartos`); await page.getByText("Tipos de quarto").waitFor({ timeout: 15000 }); await espera(400);
    const t = await texto(page);
    if (nome === "o01-quartos-tel") ok(/2 pessoas: 150 000/.test(t), "Quartos: o Standard mostra «2 pessoas: 150 000»", t.slice(0, 500));
    await foto(page, nome);
    await page.getByRole("button", { name: /^Standard\b/ }).first().click(); await page.getByText("Preço da noite por ocupação").waitFor(); await espera(400);
    ok(await page.locator("#t-oc-2").inputValue() === "150000" && (await page.locator("#t-oc-3").getAttribute("placeholder")).replace(/\u00a0|\u202f/g, " ") === "150 000 Kz",
      `${nome}: o tipo abre com 2 pessoas a 150 000 e 3 pessoas vazio a mostrar 150 000 Kz`);
    await page.locator("#t-oc-2").scrollIntoViewIfNeeded(); await foto(page, nome.replace("quartos", "tipo"));
    await ctx.close();
  }
  // 2. Guardar 3 pessoas a 180 000 pelo ecrã.
  {
    const ctx = await contexto(browser); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=quartos`); await page.getByText("Tipos de quarto").waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: /^Standard\b/ }).first().click(); await page.locator("#t-oc-3").fill("180 000");
    await page.getByRole("button", { name: "Guardar", exact: true }).click(); await page.getByText("3 pessoas: 180 000").waitFor({ timeout: 8000 }).catch(() => {});
    ok(sql("select preco from hotel.tipo_ocupacao where tipo_id = '00000000-0000-0000-0000-0000000002a1' and pessoas = 3").body === "180000.00", "guardar pelo ecrã: 3 pessoas a 180 000 na base");
    // 3. Juntar o «Standard duplo».
    await page.getByRole("button", { name: /^Standard duplo/ }).click(); await page.getByRole("button", { name: "Juntar a «Standard»" }).click(); await espera(300);
    await foto(page, "o05-juntar-tel");
    await ctx.close();
  }
  {
    const ctx = await contexto(browser, { largura: 1280, escuro: true }); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=quartos`); await page.getByText("Tipos de quarto").waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: /^Standard duplo/ }).click(); await page.getByRole("button", { name: "Juntar a «Standard»" }).click();
    await page.getByRole("button", { name: "Juntar", exact: true }).click(); await page.getByText(/juntou-se a «Standard»/).waitFor({ timeout: 8000 }).catch(() => {});
    const t = await texto(page);
    ok(/juntou-se a «Standard» como preço de 2 pessoas/.test(t) && /Standard duplo \(desligado\)/.test(t), "juntar pelo ecrã: fecha a folha, diz o que fez e o tipo aparece desligado", t.slice(0, 600));
    ok(sql("select activo from hotel.tipos where id = '00000000-0000-0000-0000-0000000002a2'").body === "f", "o «Standard duplo» fica desligado");
    await foto(page, "o06-juntado-pc-escuro");
    await ctx.close();
  }
  // 4. Gestão › Preços: a época com o preço de 2 pessoas e as crianças.
  for (const [nome, opc] of [["o07-precos-tel", {}], ["o08-precos-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=precos`); await page.getByText("Época alta").first().waitFor({ timeout: 15000 }); await espera(300);
    const t = await texto(page);
    if (nome === "o07-precos-tel") ok(/Standard, 2 pessoas: 160 000/.test(t) && /As crianças contam como pessoa/.test(t), "Preços: a época mostra 2 pessoas a 160 000 e a escolha das crianças", t.slice(0, 600));
    await foto(page, nome);
    await page.getByRole("button", { name: /Época alta/ }).first().click(); await page.getByText("Standard: preço por ocupação nesta época").waitFor({ timeout: 5000 }); await espera(300);
    await page.getByText("Standard: preço por ocupação nesta época").scrollIntoViewIfNeeded();
    ok(await page.locator("#e-oc-00000000-0000-0000-0000-0000000002a1-2").inputValue() === "160000", `${nome}: a época abre com 2 pessoas a 160 000`);
    await foto(page, nome.replace("precos", "epoca"));
    await ctx.close();
  }
  // 5. Nova reserva: o preço muda com as pessoas.
  for (const [nome, opc] of [["o11-nova-reserva-tel", { papel: "recepcao" }], ["o12-nova-reserva-pc-escuro", { papel: "recepcao", largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservas?nova=1&entrada=2027-07-20`); await page.getByLabel("Adultos").waitFor({ timeout: 15000 });
    await page.getByLabel("Entrada").fill("2027-07-20"); await page.getByLabel("Saída").fill("2027-07-22");
    await page.getByLabel("Adultos").fill("1"); await espera(1500);
    const um = await texto(page);
    await page.getByLabel("Adultos").fill("2"); await espera(1500);
    const dois = await texto(page);
    if (nome === "o11-nova-reserva-tel") ok(/100 000 Kz a noite/.test(um) && /150 000 Kz a noite para 2 pessoas/.test(dois), "Nova reserva: 1 adulto 100 000, 2 adultos 150 000 para 2 pessoas", dois.slice(0, 800));
    await page.getByText("Tipo de quarto").scrollIntoViewIfNeeded(); await foto(page, nome);
    await ctx.close();
  }
  // 6. A reserva: o preço diz que é de 2 pessoas.
  {
    const id = sql("select r.id from hotel.reservas r join hotel.hospedes h on h.id = r.hospede_id where h.nome = 'Bruno Duas'").body;
    for (const [nome, opc] of [["o13-reserva-tel", { papel: "recepcao" }], ["o14-reserva-pc-escuro", { papel: "recepcao", largura: 1280, escuro: true }]]) {
      const ctx = await contexto(browser, opc); const page = await ctx.newPage();
      await page.goto(`${BASE}/reserva?r=${id}`); await page.getByText("Bruno Duas").first().waitFor({ timeout: 15000 }); await espera(400);
      const t = await texto(page);
      if (nome === "o13-reserva-tel") ok(/preço de 2 pessoas/.test(t), "Reserva: «preço de 2 pessoas»", t.slice(0, 800));
      await foto(page, nome);
      await ctx.close();
    }
  }
} finally { await browser.close(); }
console.log(`\n${passou} certas, ${falhou} erradas`);
process.exit(falhou ? 1 : 0);
