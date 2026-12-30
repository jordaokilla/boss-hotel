// Prova no navegador da multa por cancelamento tardio. As funções do hotel correm na base local «provas_hotel»
// (montada pelo appbossao: supabase/tests/hotel/correr.sh --so-montar, mais 20_semente_navegador.sql desta pasta):
// conta, cancelamento_previsto, reserva_cancelar, a regra e a página pública. Só a sessão e o «eu» são simulados.
// Não toca em nenhuma base do Supabase. Ver LEIAME.md.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-multa";
const PSQL = (process.env.PSQL ?? "psql -d provas_hotel").split(" ");
const GERENTE = "00000000-0000-0000-0000-0000000000f2", RECEPCAO = "00000000-0000-0000-0000-0000000000f1";
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
function sql(corpo, papel = "gerente") {
  const uid = papel === "gerente" ? GERENTE : RECEPCAO;
  const s = `select set_config('t.uid', '${uid}', false), set_config('t.gere', '${papel === "gerente" ? GERENTE : ""}', false) \\g /dev/null\n${corpo}`;
  try { return { ok: true, body: execFileSync(PSQL[0], [...PSQL.slice(1), "-At", "-v", "ON_ERROR_STOP=1"], { input: s, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim().split("\n").pop() }; }
  catch (e) { const m = String(e.stderr).match(/ERROR:\s+(.*)/); return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: /caução/.test(m?.[1] ?? "") && /Diga|Escolha:/.test(m?.[1] ?? "") ? "P0003" : "P0001" }) }; }
}
const id = (nome) => sql(`select r.id from hotel.reservas r join hotel.hospedes h on h.id = r.hospede_id where h.nome = ${lit(nome)}`).body;
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: "00000000-0000-0000-0000-000000000001", nome: "Hotel de prova", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", largura_talao: 80, codigo_publico: "teste-hotel", email_reservas: null, reservas_online: true };
async function contexto(browser, { escuro = false, largura = 390, papel = "gerente" } = {}) {
  const user_id = papel === "gerente" ? GERENTE : RECEPCAO;
  const eu = { casa: null, nome: papel === "gerente" ? "Gil Gerente" : "Rosa Recepção", casas: [], hotel: HOTEL, papel, activo: true, modulo: "activo", empresa: "Hotel de prova", user_id, bloqueio: null, sem_casa: false, company_id: "c", demonstracao: false, gere_empresa: papel === "gerente", preso_a_casas: false, ja_configurado: true, hotel_da_empresa: true };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: user_id, aud: "authenticated", role: "authenticated", email: "x@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user_id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s, tema]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); localStorage.setItem("boss-hotel-tema", tema); }, [JSON.stringify(sessao), escuro ? "escuro" : "claro"]);
  await ctx.route(`${SB}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
    const resp = (r) => json(r.body, r.ok ? 200 : 400);
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; let a = {}; try { a = JSON.parse(route.request().postData() || "{}"); } catch {}
    switch (fn) {
      case "eu": return json(eu);
      case "conta": return resp(sql(`select hotel.conta(${lit(a.p_reserva)})`, papel));
      case "cancelamento_previsto": return resp(sql(`select hotel.cancelamento_previsto(${lit(a.p_reserva)})`, papel));
      case "reserva_cancelar": return resp(sql(`select hotel.reserva_cancelar(${lit(a.p_reserva)}, ${lit(a.p_motivo)}, ${lit(a.p_caucao)})`, papel));
      case "cancelamento_regra": return resp(sql(`select hotel.cancelamento_regra()`, papel));
      case "cancelamento_regra_guardar": return resp(sql(`select hotel.cancelamento_regra_guardar(${a.p_horas ?? "null"}, ${a.p_multa ?? "null"})`, papel));
      case "publico_hotel": return resp(sql(`select hotel.publico_hotel(${lit(a.p_codigo)})`));
      case "publico_cancelamento": return resp(sql(`select hotel.publico_cancelamento(${lit(a.p_codigo)})`));
      case "disponibilidade": return resp(sql(`select hotel.disponibilidade(${lit(a.p_entrada)}::date, ${lit(a.p_saida)}::date, ${lit(a.p_excepto)}::uuid)`, papel));
      default: return json([]);
    }
  });
  return ctx;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const texto = async (page) => (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
const abrirCancelar = async (page, nome) => {
  await page.goto(`${BASE}/reserva?r=${id(nome)}`); await page.getByText(nome).first().waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Cancelar", exact: true }).click(); await espera(900);
};
const browser = await chromium.launch();
try {
  // 1. Gestão › Hotel › Cancelamentos
  for (const [nome, opc] of [["c01-regra-tel", {}], ["c02-regra-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=hotel`); await page.getByText("Cancelamentos").first().waitFor({ timeout: 10000 }); await espera(400);
    const t = await texto(page);
    if (nome === "c01-regra-tel") {
      ok(/Cancelamento sem custo até 48 horas antes do check-in\. Depois disso, o hotel fica com metade da caução\./.test(t), "Gestão: mostra a regra do hotel (48 horas, metade)", t.slice(-600));
      await page.getByText("Cancelamentos").first().scrollIntoViewIfNeeded(); await foto(page, nome);
      await page.getByRole("radio", { name: "24 horas antes" }).click().catch(async () => page.getByRole("button", { name: "24 horas antes" }).click());
      await page.getByRole("radio", { name: "A caução toda" }).click().catch(async () => page.getByRole("button", { name: "A caução toda" }).click());
      await espera(200);
      ok(/até 24 horas antes do check-in\. Depois disso, o hotel fica com a caução toda/.test(await texto(page)), "Gestão: a frase muda com a escolha");
      await page.getByRole("button", { name: "Guardar" }).last().click(); await espera(800);
      ok(sql("select cancelamento_horas || '|' || cancelamento_multa from hotel.definicoes").body === "24|100.00" && /Guardado/.test(await texto(page)), "Gestão: a regra nova fica gravada");
      await page.getByRole("radio", { name: "Outro prazo" }).click().catch(async () => page.getByRole("button", { name: "Outro prazo" }).click());
      await page.locator("input[aria-label='Horas antes do check-in']").fill("36");
      await page.getByRole("radio", { name: "Outra parte" }).click().catch(async () => page.getByRole("button", { name: "Outra parte" }).click());
      await page.locator("input[aria-label='Percentagem da caução']").fill("30"); await espera(200);
      ok(/até 36 horas antes do check-in\. Depois disso, o hotel fica com 30 % da caução/.test(await texto(page)), "Gestão: outro prazo e outra parte");
      await page.getByText("Outro prazo").scrollIntoViewIfNeeded(); await foto(page, "c03-regra-outra-tel");
      sql("select hotel.cancelamento_regra_guardar(48, 50)");
    } else { await page.getByText("Cancelamentos").first().scrollIntoViewIfNeeded(); await foto(page, nome); }
    await ctx.close();
  }
  // 2. Cancelar fora do prazo: a recepção
  {
    const ctx = await contexto(browser, { papel: "recepcao" }); const page = await ctx.newPage();
    await abrirCancelar(page, "Carla Tardia");
    const t = await texto(page);
    ok(/O prazo para cancelar sem custo acabou a/.test(t) && /Multa \(factura\)11 400/.test(t.replace(/\s+Kz/g, "")) , "Recepção, fora do prazo: mostra o prazo, a multa e o que se devolve", t.slice(-700));
    ok(await page.getByRole("button", { name: /Cancelar com a multa e devolver/ }).isDisabled(), "Recepção: não pode cancelar com a multa quando há dinheiro a devolver");
    ok(!(await page.getByRole("button", { name: /Dispensar a multa/ }).count()), "Recepção: não vê «Dispensar a multa»");
    await foto(page, "c04-fora-prazo-recepcao-tel");
    await ctx.close();
    const ctx2 = await contexto(browser, { papel: "recepcao" }); const p2 = await ctx2.newPage();
    await abrirCancelar(p2, "Dina Toda");
    ok(/Cancelar e ficar com a caução como multa/.test(await texto(p2)), "Recepção, multa da caução toda: pode cancelar (não sai dinheiro)");
    await foto(p2, "c05-multa-toda-recepcao-tel");
    await p2.getByRole("button", { name: "Cancelar e ficar com a caução como multa" }).click(); await espera(1200);
    const t2 = await texto(p2);
    ok(/Reserva cancelada/.test(t2) && /Multa por cancelamento fora do prazo: 11 400/.test(t2) && !/Devolva/.test(t2), "Recepção: a reserva cancela com a multa e o ecrã mostra a factura", t2.slice(0, 900));
    ok(sql(`select string_agg(papel || ':' || total, ',' order by papel) from hotel.documentos where reserva_id = '${id("Dina Toda")}'`).body === "caucao:11400.00,factura:11400.00,nota_credito:11400.00,recibo:0.00,recibo_caucao:11400.00", "Recepção: na base, FT da multa, NC sobre a caução e recibo; nada devolvido");
    await foto(p2, "c06-cancelada-multa-tel");
    await ctx2.close();
  }
  // 3. Cancelar fora do prazo: o gerente (telemóvel, computador, escuro)
  for (const [nome, opc] of [["c08-fora-prazo-gerente-pc", { largura: 1280 }], ["c09-fora-prazo-gerente-escuro", { escuro: true }], ["c07-fora-prazo-gerente-tel", {}]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await abrirCancelar(page, "Carla Tardia"); await foto(page, nome);
    if (nome === "c07-fora-prazo-gerente-tel") {
      ok(/Dispensar a multa e devolver tudo/.test(await texto(page)), "Gerente: vê «Dispensar a multa»");
      await page.locator("textarea[aria-label='Motivo']").fill("Mudou de planos");
      await page.getByRole("button", { name: /Cancelar com a multa e devolver 11 400/ }).click(); await espera(1200);
      const t = await texto(page);
      ok(/Multa por cancelamento fora do prazo: 11 400/.test(t) && /Devolva 11 400 Kz ao hóspede/.test(t), "Gerente: cancela com a multa e o ecrã diz quanto devolver", t.slice(0, 900));
      await foto(page, "c10-cancelada-devolver-tel");
    }
    await ctx.close();
  }
  {
    const ctx = await contexto(browser); const page = await ctx.newPage();
    await abrirCancelar(page, "Edu Gerente");
    await page.getByRole("button", { name: "Dispensar a multa e devolver tudo" }).click(); await espera(1200);
    const t = await texto(page);
    ok(/Multa dispensada pelo gerente/.test(t) && /Devolva 22 800 Kz/.test(t), "Gerente: dispensa a multa e devolve tudo", t.slice(0, 700));
    ok(sql(`select multa_dispensada_por from hotel.reservas where id = '${id("Edu Gerente")}'`).body === GERENTE, "Gerente: fica quem dispensou");
    await ctx.close();
  }
  // 4. Dentro do prazo
  for (const [nome, papel] of [["c11-dentro-prazo-recepcao-tel", "recepcao"], ["c12-dentro-prazo-gerente-tel", "gerente"]]) {
    const ctx = await contexto(browser, { papel }); const page = await ctx.newPage();
    await abrirCancelar(page, "Bela Cedo");
    const t = await texto(page);
    ok(/Ainda dentro do prazo: cancela-se sem custo até/.test(t) && (papel === "gerente") === /Cancelar e devolver a caução/.test(t), `Dentro do prazo (${papel}): sem multa; devolver só o gerente`, t.slice(-500));
    await foto(page, nome);
    await ctx.close();
  }
  // 5. Página pública
  for (const [nome, opc] of [["c13-publico-tel", {}], ["c14-publico-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservar/teste-hotel`); await page.getByText("Hotel de prova").first().waitFor({ timeout: 10000 }); await espera(600);
    ok(/Cancelamento sem custo até 48 horas antes do check-in\. Depois disso, o hotel fica com metade da caução\./.test(await texto(page)), `Página pública (${nome}): mostra a regra`);
    await foto(page, nome);
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
