// Prova no navegador das empresas e do limite de crédito (migração 20270762090000_hotel_empresas_credito.sql).
// Todas as funções do hotel correm na base local «provas_hotel» (appbossao/supabase/tests/hotel/correr.sh + a semente
// 10_semente_navegador.sql desta pasta). Só a sessão e o «eu» são simulados. Não toca em nenhuma base do Supabase.
// Uso: PGHOST=/tmp PGPORT=5499 PGUSER=postgres; npm run build && npx next start -p 3100;
//      node base-de-testes/empresas/provas_navegador.mjs <pasta das capturas>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-empresas";
const HOJE = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
const GERENTE = "00000000-0000-0000-0000-0000000000f2", RECEPCAO = "00000000-0000-0000-0000-0000000000f1";
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + String(extra).slice(0, 400)}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
function valor(v) {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return `array[${v.map(lit).join(", ")}]::text[]`;
  if (typeof v === "object") return `${lit(JSON.stringify(v))}::jsonb`;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return lit(v);
}
function sql(corpo, papel = "gerente") {
  const uid = papel === "gerente" ? GERENTE : RECEPCAO;
  const s = `select set_config('t.uid', '${uid}', false), set_config('t.gere', '${papel === "gerente" ? GERENTE : ""}', false), set_config('t.hoje', '${HOJE}', false), set_config('t.hora', '10:00', false); ${corpo}`;
  try {
    const out = execFileSync("psql", ["-d", "provas_hotel", "-At", "-v", "ON_ERROR_STOP=1", "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).replace(/\n$/, "").split("\n").pop().trim();
    return { ok: true, body: out === "" ? "null" : out };
  } catch (e) {
    const m = String(e.stderr).match(/ERROR:\s+(.*)/);
    if (process.env.DEPURAR) console.log("  [base]", m?.[1], corpo.slice(0, 200));
    return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: "P0001" }) };
  }
}
const rpc = (fn, a, papel) => sql(`select hotel.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${valor(v)}`).join(", ")})`, papel);
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: "00000000-0000-0000-0000-000000000001", nome: "Hotel de prova", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", largura_talao: 80, codigo_publico: "teste-hotel", email_reservas: "reservas@hotel.teste", reservas_online: true, contingencia: false };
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
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; let a = {}; try { a = JSON.parse(route.request().postData() || "{}"); } catch {}
    if (fn === "eu") return json(eu);
    if (["copia_reservas", "envios_avisos", "problemas_abertos", "saldos_por_pagar"].includes(fn)) return json(fn === "copia_reservas" ? { aparelho: null } : []);
    const r = rpc(fn, a, papel);
    return json(r.body, r.ok ? 200 : 400);
  });
  return ctx;
}
const id = (nome) => sql(`select r.id from hotel.reservas r join hotel.hospedes h on h.id = r.hospede_id where h.nome = ${lit(nome)} order by r.numero desc limit 1`).body;
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const texto = async (page) => (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
const folha = (page) => page.locator("dialog[open]");

const browser = await chromium.launch();
try {
  // 1. Gestão › Empresas: a lista e o detalhe
  if (!process.env.SO5) for (const [nome, opc] of [["e01-empresas-tel", {}], ["e02-empresas-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=empresas`); await page.getByText("Unitel Teste, SA").first().waitFor({ timeout: 15000 }).catch(async (e) => { await foto(page, "erro-1"); throw e; }); await espera(400);
    const t = await texto(page);
    if (nome === "e01-empresas-tel") {
      ok(/Passa o limite/.test(t) && /Perto do limite/.test(t) && /57 000/.test(t), "Empresas: a Unitel passa o limite e a Endiama está perto (57 000 de 70 000)", t);
      ok(/1 hóspede em casa/.test(t) && /1 reserva por chegar/.test(t), "Empresas: diz quem está em casa e as reservas por chegar", t);
    }
    await foto(page, nome);
    if (nome === "e01-empresas-tel") {
      await page.getByRole("button", { name: /Unitel Teste, SA/ }).click(); await folha(page).getByText("Facturas por pagar").first().waitFor();
      await espera(300);
      const d = (await folha(page).textContent()).replace(/\u00a0|\u202f/g, " ");
      ok(/Passa o limite de crédito em 17 000/.test(d) && /FT 2027\/\d+/.test(d) && /Paulo Neto/.test(d) && /Teresa Lopes/.test(d), "Empresas: o detalhe da Unitel tem o aviso, a factura por pagar e as estadias", d);
      await foto(page, "e03-empresa-detalhe-tel");
      await folha(page).locator("#emp-limite-d").fill("80 000"); await folha(page).getByRole("button", { name: "Guardar o limite" }).click(); await espera(900);
      ok(sql("select credit_limit from public.billing_clients where name = 'Unitel Teste, SA'").body === "80000.00", "Empresas: o gerente muda o limite para 80 000 (escrito com espaço)");
      ok(/Dentro do limite/.test(await texto(page)), "Empresas: com 80 000 a Unitel volta a «Dentro do limite»", await texto(page));
      await page.keyboard.press("Escape"); await espera(300);
      sql("select hotel.empresa_limite((select id from public.billing_clients where name = 'Unitel Teste, SA'), 40000)");
    }
    await ctx.close();
  }

  // 2. A reserva com empresa: aviso de crédito (recepção)
  if (!process.env.SO5)
  {
    const ctx = await contexto(browser, { papel: "recepcao" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${id("Joana Mateus")}`); await page.getByText("Empresa que paga").first().waitFor({ timeout: 15000 }); await espera(400);
    const t = await texto(page);
    ok(/Endiama Teste, EP · NIF 5410000011/.test(t) && /Passa o limite de crédito em 21 200/.test(t), "Reserva: a da Joana mostra a Endiama e passa o limite (57 000 + 34 200 − 70 000)", t);
    await foto(page, "e04-reserva-passa-tel");
    await ctx.close();
  }
  for (const [nome, opc] of [["e05-reserva-perto-tel-escuro", { escuro: true, papel: "recepcao" }], ["e06-reserva-pc", { largura: 1280, papel: "recepcao" }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${id("Manuel Ventura")}`); await page.getByText("Empresa que paga").first().waitFor({ timeout: 15000 }); await espera(400);
    if (nome === "e05-reserva-perto-tel-escuro") ok(/Perto do limite de crédito/.test(await texto(page)), "Reserva: o Manuel (em casa) mostra a Endiama perto do limite", await texto(page));
    await foto(page, nome);
    await ctx.close();
  }

  // 3. Check-out: a crédito para a empresa já vem marcado, com o aviso
  if (!process.env.SO5)
  // (primeiro o computador, que só olha; o telemóvel faz o check-out)
  for (const [nome, opc] of [["e08-checkout-pc-escuro", { largura: 1280, escuro: true, papel: "recepcao" }], ["e07-checkout-tel", { papel: "recepcao" }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${id("Teresa Lopes")}`); await page.getByText("Empresa que paga").first().waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Fazer o check-out" }).click(); await folha(page).getByText("Facturar a crédito").waitFor(); await espera(700);
    const f = folha(page);
    const marcado = await f.locator("input[type=checkbox]").isChecked();
    const d = (await f.textContent()).replace(/\u00a0|\u202f/g, " ");
    if (nome === "e07-checkout-tel") {
      ok(marcado && /Unitel Teste, SA/.test(d) && /Passa o limite de crédito/.test(d), "Check-out: a crédito para a Unitel já vem marcado, com o aviso do limite", d);
      ok(await f.getByRole("button", { name: "Fazer o check-out na mesma" }).isEnabled(), "Check-out: o aviso não bloqueia («Fazer o check-out na mesma»)");
    }
    await foto(page, nome);
    if (nome === "e07-checkout-tel") {
      await f.getByRole("button", { name: "Fazer o check-out na mesma" }).click(); await page.getByText("Check-out feito").waitFor({ timeout: 15000 });
      ok(/Fica por pagar/.test(await texto(page)), "Check-out: sai a Factura por pagar para a empresa");
      ok(sql("select count(*) from public.invoices i join public.billing_clients c on c.id = i.client_id where c.name = 'Unitel Teste, SA' and i.document_type = 'FT'").body === "2", "Check-out: a Unitel fica com 2 facturas");
      await foto(page, "e09-checkout-feito-tel");
    }
    await ctx.close();
  }

  // 4. Nova reserva: o hóspede que já ficou pela empresa traz a empresa
  if (!process.env.SO5)
  {
    const ctx = await contexto(browser, { papel: "recepcao" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservas?nova=1`); await page.locator("#n-entrada").waitFor({ timeout: 15000 });
    const amanha = new Date(Date.now() + 3600e3 + 86400e3 * 10).toISOString().slice(0, 10), depois = new Date(Date.now() + 3600e3 + 86400e3 * 12).toISOString().slice(0, 10);
    await page.locator("#n-entrada").fill(amanha); await page.locator("#n-saida").fill(depois); await espera(900);
    await page.getByRole("button", { name: /Duplo/ }).first().click(); await espera(300);
    await page.getByLabel("Procurar hóspede").fill("Paulo"); await page.getByRole("button", { name: /Paulo Neto/ }).click(); await espera(900);
    const t = await texto(page);
    ok(/Unitel Teste, SA/.test(t) && /Passa o limite de crédito/.test(t), "Nova reserva: o Paulo traz a Unitel e o aviso do limite", t);
    await page.getByText("Em nome de uma empresa (opcional)").scrollIntoViewIfNeeded();
    await foto(page, "e10-nova-reserva-tel");
    // Mudar de hóspede tira a empresa que o anterior tinha trazido; voltar ao Paulo trá-la de novo.
    await page.locator("form").getByRole("button", { name: "Mudar" }).first().click(); await espera(400);
    const t2 = await page.locator("form").first().innerText();
    ok(!/Passa o limite de crédito/.test(t2) && await page.getByLabel("Procurar empresa").isVisible(), "Nova reserva: ao mudar de hóspede, a empresa do Paulo sai");
    await page.getByLabel("Procurar hóspede").fill("Paulo"); await page.getByRole("button", { name: /Paulo Neto/ }).click(); await espera(900);
    ok(/Unitel Teste, SA/.test(await texto(page)), "Nova reserva: o Paulo volta a trazer a Unitel");
    await page.getByRole("button", { name: /^Reservar/ }).click(); await page.getByText("Empresa que paga").first().waitFor({ timeout: 15000 });
    ok(sql("select c.name from hotel.reservas r join public.billing_clients c on c.id = r.empresa_id join hotel.hospedes h on h.id = r.hospede_id where h.nome = 'Paulo Neto' order by r.numero desc limit 1").body === "Unitel Teste, SA", "Nova reserva: a reserva fica em nome da Unitel");
    await ctx.close();
  }

  // 5. Pôr a empresa numa reserva que não tinha
  {
    sql(`select hotel.reserva_guardar(jsonb_build_object('nome', 'Rui Simões', 'telefone', '+244 923 999 000', 'tipo_id', '00000000-0000-0000-0000-0000000000a1', 'entrada', '${HOJE}', 'saida', (date '${HOJE}' + 2)::text))`, "recepcao");
    const ctx = await contexto(browser, { papel: "recepcao" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${id("Rui Simões")}`);
    await page.getByRole("button", { name: "Em nome de uma empresa" }).waitFor({ timeout: 15000 }).catch(async (e) => { await foto(page, "erro-5"); throw e; });
    await page.getByRole("button", { name: "Em nome de uma empresa" }).click(); await folha(page).getByLabel("Procurar empresa").fill("Endiama"); await espera(600);
    await folha(page).getByRole("button", { name: /Endiama Teste, EP/ }).click(); await espera(800);
    await foto(page, "e11-por-empresa-tel");
    const d = (await folha(page).textContent()).replace(/\u00a0|\u202f/g, " ");
    ok(/Passa o limite/.test(d) && !/Consumidor final/.test(d), "Pôr empresa: mostra o crédito da Endiama com esta estadia", d);
    await folha(page).getByRole("button", { name: /Guardar/ }).click(); await espera(900);
    ok(/Endiama Teste, EP · NIF/.test(await texto(page)), "Pôr empresa: a reserva passa a mostrar a empresa que paga");
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${passou} certas, ${falhou} erradas`);
process.exit(falhou ? 1 : 0);
