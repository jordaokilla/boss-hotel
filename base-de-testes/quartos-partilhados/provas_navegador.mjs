// Prova no navegador dos tipos que usam os quartos de outro (solteiro / solteiro duplo), com as funções VERDADEIRAS da
// migração 20270428090000_hotel_quartos_partilhados.sql a correr num Postgres local (ver LEIAME.md). Cada chamada da
// aplicação à base vai para esse Postgres por psql; só «eu» e «produtos_boss» são simulados. Não toca em nenhuma base
// do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/quartos-partilhados/provas_navegador.mjs <pasta>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-quartos";
const PG = (process.env.PG ?? "-h /tmp/pg -p 5499 -U postgres -d ui").split(" ");
const HOTEL_ID = "11111111-1111-4111-8111-111111111111";
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`;

function chamar(papel, fn, args) {
  if (!/^\w+$/.test(fn)) throw new Error("função inválida");
  const params = Object.entries(args).map(([k, v]) => { if (!/^\w+$/.test(k)) throw new Error("parâmetro"); return `${k} => ${lit(v)}`; }).join(", ");
  const sql = `set t.hotel = '${HOTEL_ID}'; set t.papel = '${papel}'; select to_jsonb(hotel.${fn}(${params}));`;
  try {
    const out = execFileSync("psql", [...PG, "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { status: 200, body: out.trim().split("\n").pop() || "null" };
  } catch (e) {
    const m = String(e.stderr).match(/ERROR:\s+(.*)/);
    return { status: 400, body: JSON.stringify({ message: m ? m[1] : String(e.stderr), code: "P0001" }) };
  }
}

function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }
const HOTEL = { id: HOTEL_ID, nome: "Hotel Pedras Negras (cópia de prova)", morada: "Luanda", telefone: null, hora_saida: "12:00", hora_entrada: "14:00", aluguer_horas: false, largura_talao: 80, codigo_publico: "pedras-negras", email_reservas: null, reservas_online: true };

async function contexto(browser, papel, { escuro = false, largura = 390 } = {}) {
  const user_id = "92c86284-f41a-472b-8e5b-9c4a3203f9a4";
  const eu = { casa: null, nome: papel === "limpeza" ? "Rosa Sebastião" : "Jordão", casas: [], hotel: HOTEL, papel, activo: true, modulo: "activo", empresa: "Hotel Pedras Negras", user_id, bloqueio: null, sem_casa: false, company_id: "c", demonstracao: false, gere_empresa: papel === "gerente", preso_a_casas: false, ja_configurado: true, hotel_da_empresa: true };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: user_id, aud: "authenticated", role: "authenticated", email: `${papel}@hotel.teste`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user_id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); }, [JSON.stringify(sessao)]);
  const desconhecidas = new Set();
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
    if (fn === "produtos_boss") return json([{ product_id: "p1", nome: "Quarto Solteiro Duplo", categoria: null, preco: 45000 }]);
    if (["mapa", "limpeza_quartos", "tipos", "quartos", "disponibilidade", "quarto_preparado", "limpeza_lista", "tipo_guardar", "quarto_guardar"].includes(fn)) {
      const r = chamar(papel, fn, args); return json(r.body, r.status);
    }
    desconhecidas.add(fn); return json([]);
  });
  return { ctx, desconhecidas };
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
try {
  // ── Gestão (gerente, computador) ──
  { const { ctx } = await contexto(browser, "gerente", { largura: 1280 });
    const page = await ctx.newPage(); await page.goto(`${BASE}/gestao`); await page.getByText("Tipos de quarto").first().waitFor();
    const t = await page.textContent("main");
    ok(/Usa os 13 quartos de «Quarto solteiro»/.test(t), "Gestão: o duplo usa os 13 quartos do solteiro");
    await foto(page, "q01-gestao-pc");
    await page.getByRole("button", { name: /Quarto solteiro duplo/ }).click();
    await page.locator("#t-usa").waitFor();
    ok((await page.locator("#t-usa").inputValue()) !== "", "Formulário: escolhido «Usa os quartos de…»");
    ok(await page.locator("#t-lim").isVisible(), "Formulário: limite por noite aparece");
    await espera(400); await foto(page, "q02-tipo-pc");
    await ctx.close(); }
  { const { ctx } = await contexto(browser, "gerente", { largura: 390 });
    const page = await ctx.newPage(); await page.goto(`${BASE}/gestao`); await page.getByText("Tipos de quarto").first().waitFor();
    await page.getByRole("button", { name: /Quarto solteiro duplo/ }).click(); await page.locator("#t-usa").waitFor(); await espera(400);
    await page.locator("#t-usa").scrollIntoViewIfNeeded(); await foto(page, "q03-tipo-tel");
    await ctx.close(); }
  // ── Quadro (recepção, computador, claro e escuro) ──
  for (const escuro of [false, true]) {
    const { ctx } = await contexto(browser, "recepcao", { largura: 1280, escuro });
    const page = await ctx.newPage(); await page.goto(`${BASE}/mapa`); await page.getByText("Mapa de quartos").waitFor(); await page.getByText("mesmos quartos").first().waitFor();
    const t = await page.textContent("main");
    if (!escuro) {
      ok(/Quarto solteiro duplo\s*mesmos quartos/.test(t), "Quadro: linha do duplo dentro do solteiro");
      ok(/Maria Kiala · Quarto solteiro duplo/.test(t), "Quadro: a reserva diz que é duplo");
    }
    await foto(page, escuro ? "q05-quadro-pc-escuro" : "q04-quadro-pc");
    await ctx.close();
  }
  // ── Nova reserva (recepção, telemóvel) ──
  { const { ctx } = await contexto(browser, "recepcao", { largura: 390 });
    const page = await ctx.newPage(); await page.goto(`${BASE}/reservas?nova=1`); await page.getByText("Quarto solteiro duplo").first().waitFor({ timeout: 15000 });
    await page.getByText("Quarto solteiro duplo").first().click(); await espera(500);
    const t = await page.textContent("body");
    ok(/Quarto solteiro duplo/.test(t), "Nova reserva: o duplo aparece para escolher");
    await page.getByText("Quarto solteiro duplo").first().scrollIntoViewIfNeeded(); await foto(page, "q06-reserva-tel");
    await ctx.close(); }
  // ── Limpeza (telemóvel claro e escuro, computador) ──
  for (const [largura, escuro, nome] of [[390, false, "q07-limpeza-tel"], [390, true, "q08-limpeza-tel-escuro"], [1280, false, "q09-limpeza-pc"]]) {
    const { ctx } = await contexto(browser, "limpeza", { largura, escuro });
    const page = await ctx.newPage(); await page.goto(`${BASE}/limpeza`); await page.getByRole("heading", { name: "Limpeza" }).waitFor(); await page.getByText("Pôr mais uma cama").first().waitFor();
    const t = await page.textContent("main");
    if (nome === "q07-limpeza-tel") {
      ok(/Pôr mais uma cama/.test(t), "Limpeza: pôr mais uma cama (101 e 103)");
      ok(/Tirar a cama a mais/.test(t), "Limpeza: tirar a cama (104)");
      ok(/2 quartos limpos por preparar/.test(t), "Limpeza: 2 quartos limpos por preparar");
    }
    await foto(page, nome);
    if (nome === "q09-limpeza-pc") {
      await page.locator("li", { hasText: "Quarto 103" }).getByRole("button", { name: "Quarto preparado" }).click();
      await page.getByText("Quarto 103 preparado").waitFor();
      ok(!(await page.locator("li", { hasText: "Quarto 103" }).getByText("Pôr mais uma cama").count()), "Limpeza: 103 preparado, o aviso some");
      await foto(page, "q10-limpeza-preparado-pc");
    }
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`\n${passou} certas, ${falhou} erradas`);
process.exit(falhou ? 1 : 0);
