// Prova no navegador das tarifas por época e do preço combinado. As funções do hotel correm num Postgres local
// (base «ui2», ver LEIAME.md): épocas, disponibilidade, reserva_guardar, a reserva e a página pública. Só a sessão e o
// «eu» são simulados. Não toca em nenhuma base do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/tarifas/provas_navegador.mjs <pasta>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-tarifas";
const HOTEL_ID = "00000000-0000-0000-0000-000000000001";
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
const hojeLuanda = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
const dia = (n) => { const d = new Date(Date.now() + 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function sql(corpo, papel = "gerente") {
  const s = `set t.hoje = '${hojeLuanda()}'; set t.hotel = '${HOTEL_ID}'; set t.papel = '${papel}'; set t.uid = '00000000-0000-0000-0000-0000000000f1'; ${corpo}`;
  try { return { ok: true, body: execFileSync("psql", ["-d", "ui2", "-At", "-v", "ON_ERROR_STOP=1", "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").pop() }; }
  catch (e) { const m = String(e.stderr).match(/ERROR:\s+(.*)/); if (process.env.DEPURAR) console.log("  [base]", m?.[1], corpo.slice(0, 160)); return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: "P0001" }) }; }
}
const CONTA = (id) => `select hotel._reserva_json(r) || jsonb_build_object('linhas', hotel._linhas(r, r.saida - r.entrada),
  'total_conta', hotel._estadia_total(r.precos, r.taxa_iva), 'caucao', 0, 'por_pagar', hotel._estadia_total(r.precos, r.taxa_iva),
  'se_sair_hoje', jsonb_build_object('noites', 1, 'total', 0, 'por_pagar', 0, 'devolver', 0), 'caucao_cliente', null, 'ficha', '{}'::jsonb,
  'checkin_em', null, 'checkout_em', null, 'documentos', '[]'::jsonb) from hotel.reservas r where r.id = ${lit(id)}`;
const TIPOS = `select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'descricao', null, 'capacidade', t.capacidade, 'visivel_online', true,
  'activo', true, 'ordem', t.ordem, 'foto', null, 'product_id', t.product_id, 'produto', b.name, 'preco_noite', hotel._preco_final(b.price, b.vat_rate),
  'quartos', (select count(*) from hotel.quartos q where q.tipo_id = t.id)) order by t.ordem) from hotel.tipos t join public.billing_products b on b.id = t.product_id`;
const R2 = sql("select id from hotel.reservas where numero = 2").body, R3 = sql("select id from hotel.reservas where numero = 3").body;
let guardado = null;
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: HOTEL_ID, nome: "Hotel de prova", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", largura_talao: 80, codigo_publico: "teste", email_reservas: null, reservas_online: true };
async function contexto(browser, { escuro = false, largura = 390, papel = "gerente" } = {}) {
  const user_id = "92c86284-f41a-472b-8e5b-9c4a3203f9a4";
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
    const j = (v) => `${lit(JSON.stringify(v))}::jsonb`;
    switch (fn) {
      case "eu": return json(eu);
      case "tipos": return resp(sql(TIPOS, papel));
      case "epocas": return resp(sql("select hotel.epocas()", papel));
      case "epoca_guardar": return resp(sql(`select hotel.epoca_guardar(${j(a.p)})`, papel));
      case "epoca_apagar": return resp(sql(`select hotel.epoca_apagar(${lit(a.p_epoca)})`, papel));
      case "disponibilidade": return resp(sql(`select hotel.disponibilidade(${lit(a.p_entrada)}::date, ${lit(a.p_saida)}::date, ${lit(a.p_excepto)}::uuid)`, papel));
      case "copia_reservas": return resp(sql(`select hotel.copia_reservas(null, 120)`, papel));
      case "reserva_guardar": { guardado = a.p; const r = sql(`select hotel.reserva_guardar(${j(a.p)})`, papel); return resp(r); }
      case "conta": case "reserva": return resp(sql(CONTA(a.p_reserva), papel));
      case "publico_hotel": return resp(sql(`select hotel.publico_hotel(${lit(a.p_codigo)})`));
      case "publico_disponibilidade": return resp(sql(`select hotel.publico_disponibilidade(${lit(a.p_codigo)}, ${lit(a.p_entrada)}::date, ${lit(a.p_saida)}::date, ${a.p_adultos ?? 1}, ${a.p_criancas ?? 0})`));
      default: return json([]);
    }
  });
  return ctx;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png` });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (n) => new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(n)).replace(/\u00a0|\u202f/g, " ");
const totalBase = (corpo) => Number(sql(corpo).body);
const texto = async (page) => (await page.textContent("body")).replace(/\u00a0|\u202f/g, " ");
const browser = await chromium.launch();
try {
  // 1. Gestão › Preços
  for (const [nome, opc] of [["p01-precos-tel", {}], ["p02-precos-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=precos`); await page.getByText("Época alta").first().waitFor({ timeout: 10000 }); await espera(300);
    if (nome === "p01-precos-tel") {
      const t = await texto(page);
      ok(/A decorrer/.test(t) && /Quarto Duplo: 42 000/.test(t) && /Fim de ano/.test(t), "Preços: lista as épocas com o preço de cada tipo e a que está a decorrer", t.slice(0, 400));
      await foto(page, nome);
      await page.getByRole("button", { name: "Época", exact: true }).click(); await page.locator("#e-nome").waitFor();
      await page.locator("#e-nome").fill("Carnaval"); await page.locator("#e-de").fill(dia(60)); await page.locator("#e-ate").fill(dia(63));
      await page.locator("input[id^='e-p-']").first().fill("38 000"); await espera(200);
      await foto(page, "p03-nova-epoca-tel");
      await page.getByRole("button", { name: "Guardar a época" }).click(); await espera(800);
      ok(sql("select count(*) from hotel.epocas where nome = 'Carnaval'").body === "1" && sql("select ep.preco from hotel.epoca_precos ep join hotel.epocas e on e.id = ep.epoca_id where e.nome = 'Carnaval'").body === "38000.00", "Preços: a época nova fica gravada (38 000 escrito com espaço)");
      await page.getByRole("button", { name: "Época", exact: true }).click(); await page.locator("#e-nome").waitFor();
      await page.locator("#e-nome").fill("Cruzada"); await page.locator("#e-de").fill(dia(10)); await page.locator("#e-ate").fill(dia(12));
      await page.locator("input[id^='e-p-']").first().fill("1000");
      await page.getByRole("button", { name: "Guardar a época" }).click(); await espera(800);
      ok(/cruzam-se com a época «Época alta»/.test(await texto(page)), "Preços: uma época que cruza outra mostra o aviso da base");
      await foto(page, "p04-epoca-cruzada-tel");
    } else await foto(page, nome);
    await ctx.close();
  }
  // 2. Nova reserva a cruzar a época, com preço combinado
  {
    const ctx = await contexto(browser, { papel: "recepcao" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservas?nova=1`); await page.locator("#n-entrada").waitFor();
    await page.locator("#n-entrada").fill(dia(19)); await page.locator("#n-saida").fill(dia(23)); await espera(900);
    const t = await texto(page);
    ok(/preço por época/.test(t) && /2 noites a 42 000 Kz · Época alta/.test(t) && /2 noites a 34 200 Kz/.test(t), "Nova reserva: mostra as noites da época e as de fora", t.slice(0, 600));
    await page.getByRole("button", { name: /Quarto Duplo/ }).click(); await espera(300);
    const esperado = fmt(totalBase(`select x ->> 'total' from jsonb_array_elements(hotel.disponibilidade('${dia(19)}', '${dia(23)}')) x where x ->> 'nome' = 'Quarto Duplo'`));
    const total = (await texto(page)).match(/Reservar · ([\d ,]+) Kz/)?.[1];
    ok(total === esperado && /^152 39\d/.test(total), "Nova reserva: o total é o da base, linha a linha como na factura (≈ 2 × 42 000 + 2 × 34 200)", `${total} / ${esperado}`);
    await foto(page, "p05-nova-reserva-epoca-tel");
    await page.locator("#n-combinado").fill("30 000"); await espera(200);
    ok(/Reservar · 120 000 Kz/.test(await texto(page)) , "Nova reserva: com preço combinado, o total passa a 4 × 30 000");
    await page.locator("input[aria-label='Nome do hóspede']").fill("Pedro Lopes"); await page.locator("input[aria-label='Telefone']").fill("923 222 333");
    await page.locator("#n-combinado").scrollIntoViewIfNeeded(); await foto(page, "p06-nova-reserva-combinado-tel");
    await page.getByRole("button", { name: /^Reservar/ }).click(); await page.waitForURL(/\/reserva\?r=/, { timeout: 8000 }).catch(() => {});
    await page.getByText("Pedro Lopes").first().waitFor({ timeout: 8000 }).catch(() => {}); await espera(400);
    const g = sql("select preco_combinado || '|' || jsonb_array_length(precos) from hotel.reservas where numero = 4").body;
    ok(guardado?.preco_combinado === 30000 && g === "30000.00|1", "Nova reserva: o preço combinado vai para a base e vale para todas as noites", `${JSON.stringify(guardado)} ${g}`);
    ok(/Preço combinado por Rosa Recepção/.test(await texto(page)), "Reserva: diz quem combinou o preço", page.url());
    await foto(page, "p07-reserva-combinado-tel");
    await ctx.close();
  }
  // 3. A reserva a cruzar a época e a alteração
  for (const [nome, opc] of [["p08-reserva-epoca-tel", {}], ["p09-reserva-epoca-pc", { largura: 1280 }], ["p10-reserva-epoca-tel-escuro", { escuro: true }]]) {
    const ctx = await contexto(browser, { ...opc, papel: "recepcao" }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${R2}`); await page.getByText("Maria Kiala").first().waitFor(); await espera(400);
    if (nome === "p08-reserva-epoca-tel") {
      const t = await texto(page);
      const tot = fmt(totalBase(`select hotel._estadia_total(precos, taxa_iva) from hotel.reservas where id = '${R2}'`));
      ok(/3 noites a 42 000 Kz · Época alta/.test(t) && /3 noites a 34 200 Kz/.test(t) && t.includes(tot), "Reserva: o preço por troços e o total da base (≈ 3 × 42 000 + 3 × 34 200)", tot + " " + t.slice(-600));
      await foto(page, nome);
      sql("update hotel.epoca_precos set preco = 50000 where tipo_id = '00000000-0000-0000-0000-0000000000a1' and epoca_id = (select id from hotel.epocas where nome = 'Época alta')");
      await page.getByRole("button", { name: "Alterar a reserva" }).click(); await page.getByText("o da reserva").waitFor(); await espera(600);
      await page.locator("#a-entrada").fill(dia(17)); await espera(900);
      const t2 = await texto(page);
      // Noite nova (hoje+17) a 50 000 (a época subiu); as 6 que já tinha mantêm o preço.
      const antes = totalBase(`select hotel._estadia_total(precos, taxa_iva) from hotel.reservas where id = '${R2}'`);
      const mostrado = t2.match(/Guardar a alteração · ([\d ,]+) Kz/)?.[1];
      ok(Math.abs(Number(mostrado.replace(/ /g, "").replace(",", ".")) - (antes + 50000)) < 0.05, "Alterar: a noite nova leva o preço de hoje da época (50 000), as outras mantêm o preço", `${mostrado} / ${antes}`);
      await foto(page, "p11-alterar-epoca-tel");
      await page.getByRole("button", { name: /Guardar a alteração/ }).click(); await espera(900);
      ok(fmt(totalBase(`select hotel._estadia_total(precos, taxa_iva) from hotel.reservas where id = '${R2}'`)) === mostrado, "Alterar: a base grava o mesmo total que o ecrã mostrou", mostrado);
    } else await foto(page, nome);
    await ctx.close();
  }
  // 4. Página pública
  for (const [nome, opc] of [["p12-publico-tel", {}], ["p13-publico-pc", { largura: 1280 }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservar/teste`); await page.getByText("Quarto Duplo").first().waitFor({ timeout: 10000 });
    const ent = page.locator("input[type=date]").first(), sai = page.locator("input[type=date]").nth(1);
    await ent.fill(dia(38)); await sai.fill(dia(42)); await espera(300);
    const ver = page.getByRole("button", { name: /Ver|Procurar|disponib/i }).first(); if (await ver.count()) await ver.click();
    await espera(1200);
    if (nome === "p12-publico-tel") {
      const t = await texto(page);
      const pub = fmt(totalBase(`select x ->> 'total' from jsonb_array_elements(hotel.publico_disponibilidade('teste', '${dia(38)}', '${dia(42)}') -> 'tipos') x where x ->> 'nome' = 'Quarto Duplo'`));
      ok(/média de 44 [0-9]{3}(,\d+)? Kz a noite/.test(t) && t.includes(pub), "Online: duas noites normais e duas do Fim de ano: «média» por noite e o total da base", pub + " " + t.slice(-500));
    }
    await foto(page, nome);
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
