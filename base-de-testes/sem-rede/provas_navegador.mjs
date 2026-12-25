// Prova no navegador do modo sem internet do BOSS Hotel, com a base simulada (fixtures do hotel de demonstração).
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/sem-rede/provas_navegador.mjs <pasta-capturas>
// Não toca em nenhuma base: o navegador recebe as respostas de dados.mjs.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { fixtures, dia, quartoPorNome } from "./dados.mjs";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/provas-sem-rede/capturas";
const HOJE = new Date().toISOString().slice(0, 10);
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }

async function contexto(browser, papel, { escuro = false, largura = 390 } = {}) {
  const F = fixtures(HOJE, papel);
  const estado = { semRede: false, chamadas: [], desconhecidas: new Set(), avisos: [] };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: F.eu.user_id, aud: "authenticated", role: "authenticated", email: `${papel}@hotel.teste`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user.id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s]) => { if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s); }, [JSON.stringify(sessao)]);
  await ctx.route(`${SB}/**`, async (route) => {
    if (estado.semRede) return route.abort("internetdisconnected");
    const url = new URL(route.request().url());
    const json = (d, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(d), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/health") return json({ name: "GoTrue" });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; let args = {}; try { args = JSON.parse(route.request().postData() || "{}"); } catch {}
    estado.chamadas.push({ fn, args });
    const envio = (accao, extra) => ({ envio: args.p_envio, accao, estado: "feito", mensagem: null, feita_em: args.p_feita_em, recebido_em: new Date().toISOString(), quarto_id: null, reserva_id: null, repetido: false, ...extra });
    switch (fn) {
      case "eu": return json(F.eu);
      case "painel": return json(F.painel);
      case "saldos_por_pagar": return json(F.saldos_por_pagar);
      case "problemas_abertos": return json(F.problemas_abertos);
      case "limpeza_quartos": return json(F.limpeza_quartos);
      case "verificacao_itens": return json(F.verificacao_itens);
      case "reservas": return json(F.reservas);
      case "pedidos_online": return json([]);
      case "mapa": return json(F.mapa);
      case "disponibilidade": return json(F.disponibilidade(args.p_entrada, args.p_saida));
      case "copia_reservas": return json({ ...F.copia_reservas, aparelho: papel === "recepcao" ? { nome: "Balcão da recepção", este: true, definido_em: new Date().toISOString() } : null });
      case "conta": return json(F.conta(args.p_reserva));
      case "checkin_sem_rede": return json(envio("checkin", { reserva_id: args.p_reserva }));
      case "envios_avisos": return json(estado.avisos);
      case "envio_visto": estado.avisos = estado.avisos.filter((a) => a.envio !== args.p_envio); return json(null);
      case "limpeza_sem_rede": return json(envio("limpeza_marcar", { quarto_id: args.p_quarto }));
      case "limpeza_verificar_sem_rede": return json(envio("limpeza_verificar", { quarto_id: args.p_quarto }));
      case "reserva_sem_rede": {
        // O quarto escolhido foi entretanto ocupado online: o BOSS deu outro do mesmo tipo.
        const r = envio("reserva", { estado: "quarto_mudado", reserva_id: "r-nova", quarto_id: quartoPorNome("202").id, mensagem: "O quarto 203 já estava ocupado nessas noites: a reserva ficou no quarto 202, do mesmo tipo." });
        estado.avisos.push({ envio: args.p_envio, accao: "reserva", estado: "quarto_mudado", mensagem: r.mensagem, feita_em: args.p_feita_em, recebido_em: r.recebido_em, reserva_id: "r-nova", por: "Nelson Costa", hospede: args.p?.nome ?? null, telefone: args.p?.telefone ?? null });
        return json(r);
      }
      default: estado.desconhecidas.add(fn); return json(null);
    }
  });
  const offline = async (sim) => { estado.semRede = sim; await ctx.setOffline(sim); };
  return { ctx, estado, offline, F };
}

async function swPronto(page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // espera que as páginas fiquem na cache
  for (let i = 0; i < 40; i++) {
    const n = await page.evaluate(async () => { let t = 0; for (const k of await caches.keys()) t += (await (await caches.open(k)).keys()).length; return t; });
    if (n >= 10) return n;
    await espera(250);
  }
  return 0;
}
const foto = (page, nome) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: false });

const browser = await chromium.launch();
try {
  // ── Recepção ──
  const R = await contexto(browser, "recepcao");
  const p = await R.ctx.newPage();
  p.on("pageerror", (e) => console.log("  [erro na página]", e.message));
  await p.goto(`${BASE}/hoje`);
  await p.getByText("Grace Mendes").first().waitFor({ timeout: 15000 });
  const nCache = await swPronto(p);
  ok(nCache >= 10, "o service worker guardou as páginas e os ficheiros", `ficheiros na cache: ${nCache}`);
  for (const c of ["/reservas", "/limpeza", "/mapa"]) { await p.goto(`${BASE}${c}`); await p.waitForLoadState("networkidle"); }
  await p.goto(`${BASE}/hoje`); await p.getByText("Grace Mendes").first().waitFor();
  // a ficha da chegada de hoje fica copiada sozinha (para o check-in sem internet)
  for (let i = 0; i < 40 && !R.estado.chamadas.some((c) => c.fn === "conta"); i++) await espera(250);
  ok(R.estado.chamadas.some((c) => c.fn === "conta" && c.args.p_reserva === "r-6875"), "a ficha da chegada de hoje é copiada para o aparelho");
  await espera(500);

  await R.offline(true);
  await p.reload();
  await p.getByText("Grace Mendes").first().waitFor({ timeout: 15000 });
  ok(await p.getByText(/Sem internet/).first().isVisible(), "sem internet: Hoje abre da cópia, com a faixa");
  ok(await p.getByText(/cópia das/).first().isVisible().catch(() => false), "diz de quando é a cópia");
  await foto(p, "01-hoje-sem-internet");

  await p.getByRole("link", { name: /Reservas/ }).first().click();
  await p.waitForURL(/\/reservas/); await p.getByText("Grace Mendes").first().waitFor({ timeout: 15000 });
  ok(true, "sem internet: navega para Reservas");
  await p.getByRole("button", { name: /Nova reserva/ }).click();
  await p.getByText(/a reserva fica provisória/).waitFor({ timeout: 10000 });
  await p.fill("#n-entrada", dia(HOJE, 1)); await p.fill("#n-saida", dia(HOJE, 3));
  // Quartos partilhados: o «Single duplo» vende os quartos do Single (102 em casa, 105 reservado amanhã).
  await p.getByRole("button", { name: /^Single duplo/ }).click();
  const partilhados = await p.locator("#n-quarto option").allTextContents();
  ok(partilhados.some((o) => o.includes("101")) && partilhados.some((o) => o.includes("106")) && !partilhados.some((o) => o.includes("102")) && !partilhados.some((o) => o.includes("105")) && !partilhados.some((o) => o.includes("203")),
     "quartos partilhados: o Single duplo lista os quartos livres do Single", partilhados.join(" | "));
  ok(await p.getByRole("button", { name: /^Single duplo/ }).getByText(/4 livres/).isVisible().catch(() => false), "quartos partilhados: 4 livres no grupo do Single");
  await foto(p, "15-quartos-partilhados-sem-internet");
  await p.getByRole("button", { name: /^Duplo/ }).click();
  const opcoes = await p.locator("#n-quarto option").allTextContents();
  ok(!opcoes.some((o) => o.includes("208")) && opcoes.some((o) => o.includes("203")), "disponibilidade local: tira os quartos ocupados", opcoes.join(" | "));
  await p.selectOption("#n-quarto", { label: opcoes.find((o) => o.includes("203")) });
  await p.getByLabel("Nome do hóspede").fill("Ana Prova Sem Rede");
  await p.getByLabel("Telefone").fill("923 000 111");
  await foto(p, "02-nova-reserva-sem-internet");
  await p.getByRole("button", { name: /Guardar reserva provisória/ }).click();
  await p.getByText(/Reserva provisória guardada/).waitFor({ timeout: 10000 });
  await foto(p, "03-reserva-provisoria-guardada");
  await p.getByRole("button", { name: "Feito" }).click();
  await p.getByText("Provisórias, por enviar").waitFor({ timeout: 10000 });
  ok(await p.getByText("Ana Prova Sem Rede").isVisible(), "a provisória aparece na lista, por enviar");
  await foto(p, "04-lista-com-provisoria");

  // check-in sem internet da chegada de hoje (quarto atribuído)
  await p.goto(`${BASE}/reserva?r=r-6875`).catch(() => {});
  await p.getByRole("button", { name: "Fazer o check-in" }).waitFor({ timeout: 15000 });
  await p.getByRole("button", { name: "Fazer o check-in" }).click();
  await p.getByText(/o check-in fica guardado neste aparelho/).waitFor({ timeout: 5000 });
  ok(await p.locator("#ci-quarto").isDisabled(), "sem internet o quarto é o da reserva");
  await p.getByLabel("Número do documento").fill("N1234567");
  await foto(p, "13-checkin-sem-internet");
  await p.getByRole("button", { name: "Guardar o check-in" }).click();
  await p.getByText(/Check-in de Grace Mendes guardado neste aparelho/).waitFor({ timeout: 8000 });
  ok(await p.getByText("Check-in por enviar").isVisible(), "a reserva mostra «Check-in por enviar»");
  await foto(p, "14-checkin-guardado");
  await p.getByRole("link", { name: /Reservas/ }).first().click();
  await p.waitForURL(/\/reservas/); await p.getByText("Grace Mendes").first().waitFor({ timeout: 15000 });

  // arranque a frio sem internet (aba nova)
  const p2 = await R.ctx.newPage();
  await p2.goto(`${BASE}/mapa`).catch((e) => console.log("  goto", e.message));
  await p2.getByText("Sem internet").first().waitFor({ timeout: 15000 }).catch(() => {});
  ok(await p2.getByText("Sem internet").first().isVisible().catch(() => false), "arranque a frio sem internet: o Mapa abre");
  await foto(p2, "05-mapa-arranque-a-frio");
  await p2.close();

  ok(!R.estado.chamadas.some((c) => c.fn === "reserva_sem_rede" || c.fn === "checkin_sem_rede"), "nada foi enviado enquanto não havia internet");
  await R.offline(false);
  await p.getByText(/precisa da sua atenção/).first().waitFor({ timeout: 40000 }).catch(() => {});
  ok(await p.getByText(/precisa da sua atenção/).first().isVisible().catch(() => false), "a faixa avisa que uma acção precisa de atenção");
  await p.getByRole("button", { name: "Ver" }).or(p.getByRole("link", { name: "Ver" })).first().click().catch((e) => console.log("  ver:", e.message));
  const envios = R.estado.chamadas.filter((c) => c.fn === "reserva_sem_rede");
  ok(envios.length === 1, "ao voltar a internet a reserva é enviada uma só vez", `envios: ${envios.length}`);
  const ci = R.estado.chamadas.filter((c) => c.fn === "checkin_sem_rede");
  ok(ci.length === 1 && ci[0].args.p_reserva === "r-6875" && ci[0].args.p?.documento === "N1234567" && ci[0].args.p?.quarto_id, "o check-in é enviado uma vez, com a ficha e o quarto", JSON.stringify(ci[0]?.args ?? {}).slice(0, 200));
  ok(envios[0]?.args?.p_aparelho && envios[0]?.args?.p_feita_em && envios[0]?.args?.p_envio, "leva o número do envio, a hora e o aparelho", JSON.stringify(envios[0]?.args ?? {}).slice(0, 200));
  ok(await p.getByText(/quarto 202/).first().isVisible().catch(() => false), "o aviso do quarto mudado aparece");
  await foto(p, "06-aviso-quarto-mudado");
  await p.goto(`${BASE}/hoje`); await p.waitForLoadState("networkidle");
  await foto(p, "07-hoje-feitas-sem-internet");
  await R.ctx.close();

  // ── Limpeza ──
  const L = await contexto(browser, "limpeza");
  const q = await L.ctx.newPage();
  q.on("pageerror", (e) => console.log("  [erro na página]", e.message));
  await q.goto(`${BASE}/limpeza`);
  await q.getByText("Quarto 106").waitFor({ timeout: 15000 });
  await swPronto(q);
  await q.goto(`${BASE}/limpeza`); await q.getByText("Quarto 106").waitFor();
  await L.offline(true);
  await q.reload(); await q.getByText("Quarto 106").waitFor({ timeout: 15000 });
  const card = (n) => q.locator("li", { hasText: `Quarto ${n}` });
  await card("106").getByRole("button", { name: "Comecei a limpar" }).click();
  await card("106").getByText("Por enviar").waitFor({ timeout: 5000 });
  ok(true, "sem internet: «Comecei a limpar» fica por enviar");
  await card("205").getByRole("button", { name: "Está limpo" }).click();
  await q.getByText(/Verificar o quarto 205/).waitFor();
  await foto(q, "08-verificar-sem-internet");
  // marcar tudo OK
  const okBtns = q.getByRole("button", { name: /^OK$|Tudo OK|Está tudo OK/ });
  if (await q.getByRole("button", { name: /Tudo OK|Está tudo/ }).count()) await q.getByRole("button", { name: /Tudo OK|Está tudo/ }).first().click();
  else { const n = await okBtns.count(); for (let i = 0; i < n; i++) await okBtns.nth(i).click(); }
  const gravar = q.getByRole("button", { name: /Guardar|Confirmar|Concluir|Terminar/ }).last();
  await gravar.click();
  await q.getByText(/guardad[ao] neste aparelho/i).first().waitFor({ timeout: 8000 }).catch(() => {});
  await foto(q, "09-limpeza-por-enviar");
  ok(await q.getByText(/Quarto 205 limpo\. Ficou guardado neste aparelho/).isVisible().catch(() => false), "a verificação fica guardada no aparelho");
  ok(await card("205").count() === 0, "o quarto 205 sai da lista por limpar");
  await L.offline(false);
  for (let i = 0; i < 80 && L.estado.chamadas.filter((c) => c.fn.endsWith("_sem_rede")).length < 2; i++) await espera(500);
  const ls = L.estado.chamadas.filter((c) => c.fn.endsWith("_sem_rede")).map((c) => c.fn);
  ok(ls.includes("limpeza_sem_rede") && ls.includes("limpeza_verificar_sem_rede"), "ao voltar a internet a limpeza é enviada", ls.join(","));
  await espera(1500);
  await foto(q, "10-limpeza-enviada");
  // escuro e computador
  for (const [nome, opc, caminho] of [["11-hoje-escuro", { escuro: true }, "/hoje"], ["12-reservas-computador", { largura: 1280 }, "/reservas?nova=1"]]) {
    const X = await contexto(browser, "recepcao", opc); const x = await X.ctx.newPage();
    await x.goto(`${BASE}${caminho}`); await x.waitForLoadState("networkidle"); await swPronto(x);
    await x.goto(`${BASE}${caminho}`); await x.waitForLoadState("networkidle");
    await X.offline(true); await x.reload(); await x.getByText(/Sem internet/).first().waitFor({ timeout: 15000 }).catch(() => {});
    await espera(800); await foto(x, nome); await X.ctx.close();
  }
  console.log("RPC sem simulação:", [...R.estado.desconhecidas, ...L.estado.desconhecidas].join(", ") || "nenhuma");
  await L.ctx.close();
} finally {
  await browser.close();
  console.log(`\n${passou} passaram, ${falhou} falharam`);
}
