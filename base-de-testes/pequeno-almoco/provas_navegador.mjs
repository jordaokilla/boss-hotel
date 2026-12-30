// Prova no navegador do pequeno-almoço dos hóspedes (lado do hotel: Gestão › Pequeno-almoço, relatório e reserva). Todas as funções do hotel correm num Postgres local com as migrações
// verdadeiras (base «ui_pa», ver LEIAME.md): o pedido do ecrã passa a «select hotel.<função>(...)» com a pessoa
// escolhida (t.uid). Só a sessão do Supabase é simulada. Não toca em nenhuma base do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/pequeno-almoco/provas_navegador.mjs <pasta>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-pequeno-almoco";
mkdirSync(PASTA, { recursive: true });
const BD = process.env.BD ?? "ui_pa";
const PESSOA = { recepcao: "00000000-0000-0000-0000-0000000005f1", gerente: "00000000-0000-0000-0000-0000000005f2" };
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + String(extra).slice(0, 400)}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
const hojeLuanda = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
function sql(corpo, papel = "gerente") {
  const uid = PESSOA[papel];
  const s = `set t.hoje = '${hojeLuanda()}'; set t.hora = '08:00'; set t.uid = '${uid}'; set t.gere = '${papel === "gerente" ? uid : ""}'; ${corpo}`;
  try { return { ok: true, body: execFileSync("psql", ["-d", BD, "-At", "-v", "ON_ERROR_STOP=1", "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").pop() || "null" }; }
  catch (e) { const m = String(e.stderr).match(/ERROR:\s+(.*)/); if (process.env.DEPURAR) console.log("  [base]", m?.[1], corpo.slice(0, 200)); return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: "P0001" }) }; }
}
/** Argumento do PostgREST → SQL: objectos em jsonb, listas em uuid[], o resto como literal. */
const arg = (v) => v === null || v === undefined ? "null" : Array.isArray(v) ? `array[${v.map(lit).join(",")}]::uuid[]` : typeof v === "object" ? `${lit(JSON.stringify(v))}::jsonb` : lit(v);
const reserva = (nome) => sql(`select r.id from hotel.reservas r join hotel.hospedes h on h.id = r.hospede_id where h.nome = ${lit(nome)} and r.company_id = '00000000-0000-0000-0000-0000000005e0' order by r.numero desc limit 1`).body;
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const chamadas = [];
async function contexto(browser, { escuro = false, largura = 390, papel = "recepcao" } = {}) {
  const user_id = PESSOA[papel];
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
    const fn = m[1]; let a = {}; try { a = JSON.parse(route.request().postData() || "{}"); } catch { /* sem corpo */ }
    if (["establishment_select"].includes(fn)) return json(null);
    chamadas.push(fn);
    const args = Object.entries(a).map(([k, v]) => `${k} => ${arg(v)}`).join(", ");
    const r = sql(`select hotel.${fn}(${args})`, papel);
    return json(r.body, r.ok ? 200 : 400);
  });
  return ctx;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const texto = async (page) => (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
const EMP = "00000000-0000-0000-0000-0000000005e0";
const val = (q) => sql(q).body;
/** O restaurante pica (a função interna que restaurante.pequeno_almoco_picar chama), como o empregado Rui. */
const picar = (r, quantos, extra = null, gerente = false) => sql(`select hotel._pa_picar('${EMP}', null, '${gerente ? PESSOA.gerente : PESSOA.recepcao}', ${gerente}, '${r}', ${quantos}, ${lit(extra)}, gen_random_uuid(), null)`);
const browser = await chromium.launch();
try {
  // 1. Gestão › Pequeno-almoço: desligado por omissão.
  for (const [nome, opc] of [["p01-gestao-tel", {}], ["p02-gestao-pc-escuro", { largura: 1280, escuro: true }], ["p01b-gestao-tel-escuro", { escuro: true }], ["p02b-gestao-pc", { largura: 1280 }]]) {
    const ctx = await contexto(browser, { ...opc, papel: "gerente" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=pequeno-almoco`); await page.getByText("Pequeno-almoço dos hóspedes").waitFor({ timeout: 15000 }); await espera(300);
    if (nome === "p01-gestao-tel") {
      ok(!(await page.getByLabel("Ligar o pequeno-almoço").isChecked()), "Gestão: vem desligado por omissão");
      ok(/Aparece em:/.test(await texto(page)), "Gestão: diz em que restaurante aparece");
      ok(!(await page.getByText("Relatório do dia").count()), "Gestão: desligado, sem relatório");
    }
    await foto(page, nome); await ctx.close();
  }
  // 2. Ligar, Single sem pequeno-almoço, e guardar.
  {
    const ctx = await contexto(browser, { papel: "gerente" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=pequeno-almoco`); await page.getByText("Pequeno-almoço dos hóspedes").waitFor({ timeout: 15000 });
    await page.getByLabel("Ligar o pequeno-almoço").check();
    await page.getByLabel("Single").uncheck();
    await page.getByRole("radio", { name: "Cobrar na conta do quarto" }).click();
    ok(await page.getByRole("button", { name: "Guardar" }).isDisabled(), "cobrar sem produto: «Guardar» desligado");
    await page.getByLabel("Procurar produto").fill("pequeno");
    await page.getByRole("button", { name: "Procurar" }).click();
    await page.getByRole("button", { name: /Pequeno-almoço/ }).first().click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByText("Guardado.").waitFor({ timeout: 8000 });
    ok(val(`select pa_ligado and pa_cobrar and pa_product_id = '00000000-0000-0000-0000-0000000005b3' from hotel.definicoes where company_id = '${EMP}'`) === "t", "guardado na base: ligado, cobrar, produto");
    ok(val(`select string_agg(nome || '=' || pa_incluido, ',' order by ordem) from hotel.tipos where company_id = '${EMP}'`) === "Duplo Standard=true,Single=false", "tipos: Single sem pequeno-almoço");
    await page.getByText("Relatório do dia").waitFor();
    ok(/Tomaram\s*0 de 5/.test(await texto(page)), "relatório: 0 de 5 esperados (2 + 3 com a criança; o Single não conta)", (await texto(page)).match(/Tomaram.{0,20}/)?.[0]);
    // hora inválida
    await page.getByLabel("Acaba às").fill("06:00");
    ok(await page.getByRole("button", { name: "Guardar" }).isDisabled() && /fim tem de ser depois/.test(await texto(page)), "fim antes do início: aviso e «Guardar» desligado");
    await ctx.close();
  }
  // 3. O restaurante pica (como o fará o BOSS Restaurante) e o relatório mostra as excepções.
  const r101 = reserva("Ana Paula Silva"), r102 = reserva("João Mendes"), r104 = reserva("Marta Costa");
  ok(picar(r101, 2).ok, "restaurante pica as 2 pessoas do 101");
  ok(!picar(r101, 1).ok, "a 3.ª pessoa no 101 sem escolher é recusada");
  ok(picar(r101, 1, "cobrar").ok, "a 3.ª pessoa no 101 cobrada na conta do quarto");
  ok(picar(r104, 1, "servir", true).ok, "Single sem pequeno-almoço: o gerente serve sem cobrar");
  const reg = val(`select id from hotel.pa_registos where reserva_id = '${r101}' and conta_linha_id is null order by marcado_em limit 1`);
  ok(sql(`select hotel._pa_desfazer('${EMP}', null, '${PESSOA.gerente}', true, '${reg}', 'quarto errado')`).ok, "gerente desfaz um toque com motivo");
  for (const [nome, opc] of [["p03-relatorio-tel", {}], ["p04-relatorio-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, { ...opc, papel: "gerente" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=pequeno-almoco`); await page.getByText("Relatório do dia").waitFor({ timeout: 15000 }); await page.getByText(/Quarto 104/).waitFor({ timeout: 8000 }); await espera(300);
    if (nome === "p03-relatorio-tel") {
      const t = await texto(page);
      ok(/Tomaram\s*1 de 5/.test(t), "relatório: 1 de 5 (um desfeito)", t.match(/Tomaram.{0,20}/)?.[0]);
      ok(/cobrado na conta do quarto/.test(t) && /autorizado por Helena Gerente/.test(t) && /desfeito por Helena Gerente.*quarto errado/.test(t), "relatório: cobrado, autorizado e desfeito com quem e porquê", t.slice(t.indexOf("Relatório"), t.indexOf("Relatório") + 700));
      await page.locator("section").filter({ hasText: "Relatório do dia" }).scrollIntoViewIfNeeded();
    }
    await page.locator("section").filter({ hasText: "Relatório do dia" }).screenshot({ path: `${PASTA}/${nome}.png` });
    await ctx.close();
  }
  // 4. Na reserva (recepção): incluído pelo tipo, hoje x de 3, e a excepção.
  for (const [nome, opc] of [["p05-reserva-tel", {}], ["p06-reserva-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${r102}`); await page.getByRole("heading", { name: "Pequeno-almoço" }).waitFor({ timeout: 15000 }); await espera(300);
    const sec = page.locator("section").filter({ has: page.getByRole("heading", { name: "Pequeno-almoço" }) });
    if (nome === "p05-reserva-tel") {
      ok(/Incluído para 3 pessoas · pelo tipo de quarto/.test(await sec.textContent()), "reserva: incluído para 3 pessoas, pelo tipo", await sec.textContent());
      await sec.getByRole("button", { name: "Mudar" }).click();
      await sec.getByRole("radio", { name: "Não incluir" }).click();
      await sec.getByText("Não incluído · excepção desta reserva").waitFor({ timeout: 8000 });
      ok(val(`select incluido from hotel.pa_reserva where reserva_id = '${r102}'`) === "f", "excepção guardada na base (não inclui)");
      await sec.getByRole("button", { name: "Mudar" }).click();
      await sec.screenshot({ path: `${PASTA}/p05b-reserva-mudar-tel.png` });
      await sec.getByRole("radio", { name: /Como o tipo/ }).click();
      await sec.getByText("Incluído para 3 pessoas · pelo tipo de quarto").waitFor({ timeout: 8000 });
      ok(val(`select count(*) from hotel.pa_reserva where reserva_id = '${r102}'`) === "0", "«Como o tipo» tira a excepção");
    }
    await sec.scrollIntoViewIfNeeded(); await foto(page, nome); await ctx.close();
  }
  // 4b. A excepção mudada aparece no relatório do gerente (quem e quando).
  {
    const ctx = await contexto(browser, { papel: "gerente" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=pequeno-almoco`); await page.getByText("Excepções mudadas neste dia").waitFor({ timeout: 15000 });
    const t = await texto(page);
    ok(/Quarto 102 · deixou de incluir/.test(t) && /Quarto 102 · voltou ao tipo de quarto/.test(t) && /por Rui Recepção/.test(t), "relatório: as mudanças da excepção, com quem", t.slice(t.indexOf("Excepções mudadas"), t.indexOf("Excepções mudadas") + 300));
    await page.locator("section").filter({ hasText: "Relatório do dia" }).screenshot({ path: `${PASTA}/p07-relatorio-excepcoes-tel.png` });
    // Produto desactivado depois de escolhido: o gerente guarda na mesma (desliga a cobrança).
    sql(`update public.billing_products set is_active = false where id = '00000000-0000-0000-0000-0000000005b3'`);
    await page.reload(); await page.getByText("Pequeno-almoço dos hóspedes").waitFor({ timeout: 15000 });
    ok(/Este produto está desactivado/.test(await texto(page)), "produto desactivado: o gerente vê o aviso");
    await page.getByLabel("Ligar o pequeno-almoço").uncheck();
    ok(await page.getByRole("button", { name: "Guardar" }).isEnabled(), "produto desactivado: ainda se pode guardar (por exemplo, desligar)");
    await page.getByLabel("Ligar o pequeno-almoço").check();
    await page.getByRole("radio", { name: "Só registar" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByText("Guardado.").waitFor({ timeout: 8000 });
    ok(val(`select not pa_cobrar from hotel.definicoes where company_id = '${EMP}'`) === "t", "produto desactivado: desliga-se a cobrança e guarda");
    sql(`update public.billing_products set is_active = true where id = '00000000-0000-0000-0000-0000000005b3'`);
    await ctx.close();
  }
  // 5. Desligado: a reserva não mostra nada.
  sql(`update hotel.definicoes set pa_ligado = false where company_id = '${EMP}'`);
  {
    const ctx = await contexto(browser, {}); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${r101}`); await page.getByText("Ana Paula Silva").first().waitFor({ timeout: 15000 }); await espera(1500);
    ok(await page.getByRole("heading", { name: "Pequeno-almoço" }).count() === 0, "desligado: a reserva não mostra o pequeno-almoço");
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
