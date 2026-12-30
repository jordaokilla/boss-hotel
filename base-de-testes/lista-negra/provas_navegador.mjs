// Prova no navegador da lista negra de hóspedes. Todas as funções do hotel correm num Postgres local com as migrações
// verdadeiras (base «ui_lista», ver LEIAME.md): o pedido do ecrã passa a «select hotel.<função>(...)» com a pessoa
// escolhida (t.uid). Só a sessão do Supabase é simulada. Não toca em nenhuma base do Supabase.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/lista-negra/provas_navegador.mjs <pasta>
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/capturas-lista-negra";
mkdirSync(PASTA, { recursive: true });
const BD = process.env.BD ?? "ui_lista";
const PESSOA = { recepcao: "00000000-0000-0000-0000-0000000003f1", gerente: "00000000-0000-0000-0000-0000000003f2" };
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + String(extra).slice(0, 400)}`); };
const lit = (v) => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
const hojeLuanda = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
function sql(corpo, papel = "gerente") {
  const uid = PESSOA[papel];
  const s = `set t.hoje = '${hojeLuanda()}'; set t.hora = '10:00'; set t.uid = '${uid}'; set t.gere = '${papel === "gerente" ? uid : ""}'; ${corpo}`;
  try { return { ok: true, body: execFileSync("psql", ["-d", BD, "-At", "-v", "ON_ERROR_STOP=1", "-c", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").pop() || "null" }; }
  catch (e) { const m = String(e.stderr).match(/ERROR:\s+(.*)/); if (process.env.DEPURAR) console.log("  [base]", m?.[1], corpo.slice(0, 200)); return { ok: false, body: JSON.stringify({ message: m ? m[1] : "erro", code: "P0001" }) }; }
}
/** Argumento do PostgREST → SQL: objectos em jsonb, listas em uuid[], o resto como literal. */
const arg = (v) => v === null || v === undefined ? "null" : Array.isArray(v) ? `array[${v.map(lit).join(",")}]::uuid[]` : typeof v === "object" ? `${lit(JSON.stringify(v))}::jsonb` : lit(v);
const reserva = (nome) => sql(`select r.id from hotel.reservas r join hotel.hospedes h on h.id = r.hospede_id where h.nome = ${lit(nome)} and r.company_id = '00000000-0000-0000-0000-0000000003e0' order by r.numero desc limit 1`).body;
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
const browser = await chromium.launch();
try {
  // 1. Hoje: as chegadas marcadas
  for (const [nome, opc] of [["l01-hoje-tel", {}], ["l02-hoje-pc-escuro", { largura: 1280, escuro: true }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/hoje`); await page.getByText("Chegadas (").waitFor({ timeout: 15000 }); await page.getByText("Lista negra").first().waitFor({ timeout: 8000 }).catch(() => {}); await espera(400);
    if (nome === "l01-hoje-tel") {
      const linhas = await page.locator("li").filter({ hasText: "Check-in" }).allTextContents();
      const de = (n) => linhas.find((l) => l.includes(n)) ?? "";
      ok(/Lista negra/.test(de("Mário")) && /Atenção/.test(de("Joana")), "Hoje: o Mário aparece com «Lista negra» e a Joana com «Atenção»", linhas.join(" | "));
      ok(!/Lista negra|Atenção/.test(de("Ana Paula")), "Hoje: quem não foi avaliado não tem marca", de("Ana Paula"));
      ok(!/Lista negra|Atenção/.test(de("Carlos")), "Hoje: só o nome igual não marca a linha", de("Carlos"));
    }
    await foto(page, nome); await ctx.close();
  }

  // 2. A reserva do Mário: aviso forte
  const rMario = reserva("Mário Kiala Lopes");
  for (const [nome, opc] of [["l03-reserva-tel", {}], ["l04-reserva-pc", { largura: 1280 }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${rMario}`); await page.getByText("Lista negra: Mário Kiala Lopes").waitFor({ timeout: 15000 }).catch(() => {}); await espera(300);
    if (nome === "l03-reserva-tel") {
      const t = await texto(page);
      ok(/Lista negra: Mário Kiala Lopes/.test(t) && /Partiu a televisão/.test(t) && /Danos no quarto/.test(t), "Reserva: mostra o aviso, o que aconteceu e os motivos", t.slice(0, 500));
      ok(/Registado por Helena Gerente/.test(t) && /Reconhecido pelo telefone/.test(t), "Reserva: diz quem registou e por onde o reconheceu", t.slice(0, 600));
      ok(await page.getByRole("button", { name: "Fazer o check-in" }).isVisible(), "Reserva: o check-in continua disponível (só avisa)");
    }
    await foto(page, nome); await ctx.close();
  }

  // 3. A reserva do Carlos: só o nome coincide (aviso fraco), e o BI no check-in confirma
  {
    const ctx = await contexto(browser, { escuro: true }); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${reserva("Carlos Manuel Neto")}`); await page.getByText("Pode ser alguém da lista").waitFor({ timeout: 15000 }).catch(() => {}); await espera(300);
    const t = await texto(page);
    ok(/Pode ser alguém da lista: Carlos Manuel Neto/.test(t) && /confirme o documento/.test(t), "Reserva: só com o nome, o aviso pede para confirmar o documento", t.slice(0, 500));
    await foto(page, "l05-reserva-so-nome-tel-escuro");
    await page.getByRole("button", { name: "Fazer o check-in" }).click();
    await page.getByLabel("Número do documento").fill("007 700 123 LA 039");
    await page.locator("dialog[open]").getByText("Lista negra: Carlos Manuel Neto").waitFor({ timeout: 8000 }).catch(() => {});
    const d = (await page.locator("dialog[open]").textContent()) ?? "";
    ok(/Lista negra: Carlos Manuel Neto/.test(d) && /número do documento/.test(d), "Check-in: o BI escrito confirma a lista negra", d.slice(0, 500));
    await espera(300); await foto(page, "l06-checkin-bi-tel-escuro"); await ctx.close();
  }

  // 4. Nova reserva: o aviso aparece ao escrever o telefone
  {
    const ctx = await contexto(browser); const page = await ctx.newPage();
    await page.goto(`${BASE}/reservas?nova=1`); await page.getByLabel("Telefone").first().waitFor({ timeout: 15000 });
    await page.getByLabel("Nome do hóspede").fill("Mário Lopes");
    await page.getByLabel("Telefone").first().fill("923 111 222");
    await page.getByText("Lista negra: Mário Kiala Lopes").waitFor({ timeout: 8000 }).catch(() => {});
    const d = await texto(page);
    ok(/Lista negra: Mário Kiala Lopes/.test(d), "Nova reserva: o telefone escrito dá o aviso antes de reservar", d.slice(0, 300));
    await page.getByText("Lista negra: Mário Kiala Lopes").scrollIntoViewIfNeeded().catch(() => {}); await espera(300);
    await foto(page, "l07-nova-reserva-tel"); await ctx.close();
  }

  // 5. Avaliar a Ana (recepção) e o aviso aparece na própria reserva
  {
    const ctx = await contexto(browser); const page = await ctx.newPage();
    await page.goto(`${BASE}/reserva?r=${reserva("Ana Paula Dias")}`); await page.getByRole("button", { name: /lista negra/ }).waitFor({ timeout: 15000 });
    ok(!/Lista negra:|Atenção:/.test(await texto(page)), "Reserva da Ana: sem avisos antes de avaliar");
    await page.getByRole("button", { name: /lista negra/ }).click();
    const folha = page.locator("dialog[open]");
    await folha.getByRole("radio", { name: "Atenção" }).click();
    await folha.getByRole("button", { name: "Fumou no quarto" }).click();
    await folha.getByLabel("Descrição do que aconteceu").fill("Fumou no quarto 12; foi preciso limpar as cortinas.");
    await espera(200); await foto(page, "l08-avaliar-tel");
    await folha.getByRole("button", { name: "Guardar a avaliação" }).click();
    await page.getByText("Avaliação guardada").waitFor({ timeout: 8000 }).catch(() => {});
    const t = await texto(page);
    ok(/Avaliação guardada/.test(t) && /Atenção: Ana Paula Dias/.test(t) && /Fumou no quarto 12/.test(t), "Avaliar: guarda e o aviso passa a aparecer na reserva", t.slice(0, 500));
    ok(sql(`select count(*) from hotel.hospede_alertas where nome = 'Ana Paula Dias' and criado_por = '${PESSOA.recepcao}' and motivos = '{fumar}'`).body === "1", "Avaliar: fica na base, com quem registou e o motivo");
    await page.evaluate(() => window.scrollTo(0, 0)); await espera(200);
    await foto(page, "l09-avaliada-tel"); await ctx.close();
  }

  // 6. Gestão › Lista negra (gerente): lista, registo à mão e retirar
  for (const [nome, opc] of [["l10-gestao-pc", { largura: 1280, papel: "gerente" }], ["l11-gestao-tel-escuro", { escuro: true, papel: "gerente" }]]) {
    const ctx = await contexto(browser, opc); const page = await ctx.newPage();
    await page.goto(`${BASE}/gestao?aba=lista-negra`); await page.getByText("Partiu a televisão").waitFor({ timeout: 15000 }); await espera(300);
    if (nome === "l10-gestao-pc") {
      const t = await texto(page);
      ok(/Lista negra \(4\)/.test(t) && /Mário Kiala Lopes/.test(t) && /Ana Paula Dias/.test(t), "Gestão: lista as 4 avaliações activas", t.slice(0, 600));
      await foto(page, nome);
      await page.getByRole("button", { name: "Registar" }).click();
      const folha = page.locator("dialog[open]");
      await folha.getByLabel("Nome").fill("Pedro Sem Reserva");
      await folha.getByRole("radio", { name: "Lista negra" }).click();
      await folha.getByLabel("Descrição do que aconteceu").fill("Burla com cartão noutro hotel da cidade (aviso da associação).");
      ok(await folha.getByRole("button", { name: "Pôr na lista negra" }).isDisabled(), "Registar à mão: só com o nome, o botão fica desligado");
      await folha.getByLabel("Telefone").fill("925 555 555");
      await espera(200); await foto(page, "l12-registar-a-mao-pc");
      await folha.getByRole("button", { name: "Pôr na lista negra" }).click();
      await page.getByText("Pedro Sem Reserva").first().waitFor({ timeout: 8000 });
      ok(/Lista negra \(5\)/.test(await texto(page)), "Registar à mão: aparece na lista");
      await page.locator("li").filter({ hasText: "Joana Mbala" }).getByRole("button", { name: "Retirar" }).click();
      await page.locator("dialog[open]").getByLabel("Motivo").fill("Pediu desculpa e pagou os danos.");
      await espera(200); await foto(page, "l13-retirar-pc");
      await page.locator("dialog[open]").getByRole("button", { name: "Retirar a avaliação" }).click();
      await espera(800);
      const depois = await texto(page);
      ok(/Lista negra \(4\)/.test(depois) && !/Joana Mbala/.test(depois), "Retirar: sai da lista activa", depois.slice(0, 400));
      await page.getByLabel("Mostrar também as avaliações retiradas").check(); await page.getByText("Joana Mbala").waitFor({ timeout: 8000 }).catch(() => {});
      ok(/Retirada/.test(await texto(page)) && /Pediu desculpa/.test(await texto(page)), "Retirar: fica nas retiradas, com o motivo");
    } else {
      await foto(page, nome);
    }
    await ctx.close();
  }

  // 7. A recepção não abre a Gestão nem a lista inteira
  {
    const r = sql("select hotel.hospede_alertas_lista(null, false)", "recepcao");
    ok(!r.ok && /Sem permissão/.test(r.body), "A recepção não lê a lista inteira", r.body);
  }
} finally {
  await browser.close();
}
console.log(`\n${passou} certas, ${falhou} erradas`);
process.exit(falhou ? 1 : 0);
