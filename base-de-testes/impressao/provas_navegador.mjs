// Prova no navegador da impressão no check-out (A4 ou talão), com a base simulada.
// Uso: npm run build && npx next start -p 3100; depois: node base-de-testes/impressao/provas_navegador.mjs <pasta-capturas>
// Não toca em nenhuma base: as respostas vêm daqui e dos dados do hotel de demonstração.
import { chromium } from "playwright";
import { fixtures } from "../sem-rede/dados.mjs";
const BASE = "http://localhost:3100", SB = "https://zryznrmlesjlgufqykye.supabase.co";
const PASTA = process.argv[2] ?? "/tmp/provas-impressao";
const HOJE = new Date().toISOString().slice(0, 10);
let passou = 0, falhou = 0;
const ok = (c, nome, extra = "") => { c ? passou++ : falhou++; console.log(`${c ? "✓" : "✗"} ${nome}${c ? "" : "  → " + extra}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
function jwt(sub) { const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.x`; }

// PDF mínimo válido (uma página A4 em branco), como o que a função generate-invoice-pdf devolve.
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64");

const FR = { papel: "factura", tipo: "FR", numero: "FR BAIA-26/12", total: 103968, forma: "multicaixa", invoice_id: "inv-fr-12", criado_em: new Date().toISOString(), public_token: null };
const TALAO = {
  invoice: { document_type: "FR", status: "issued", invoice_number: 12, full_number: "FR BAIA-26/12", issue_date: HOJE, currency: "AOA", subtotal: 91200, total_vat: 12768, total: 103968, retention_rate: 0, hash: "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", notes: "Estadia da reserva n.º 6875", payment_method: "MB", invoice_series: { agt_series_code: null } },
  items: [{ description: "Alojamento · Duplo · quarto 208", quantity: 2, unit_price: 45600, vat_rate: 14, discount_percent: 0, tax_exemption_code: null, subtotal: 91200, vat_amount: 12768, total: 103968 }],
  company: { name: "Hotel Baía Azul (Demonstração de teste)", nif: "5000000000", address: "Ilha de Luanda" },
  settings: { city: "Luanda", phone: "+244 900 000 000", agt_certificate_number: null },
  client: { name: "Consumidor final", nif: null }, establishment: null, issuedByName: "Nelson Costa", payments_raw: null,
};

async function contexto(browser, { escuro = false, largura = 390 } = {}) {
  const F = fixtures(HOJE, "recepcao");
  const estado = { chamadas: [], saiu: false };
  const ctx = await browser.newContext({ viewport: { width: largura, height: largura < 600 ? 844 : 900 }, deviceScaleFactor: 2, colorScheme: escuro ? "dark" : "light", locale: "pt-AO", timezoneId: "Africa/Luanda" });
  const user = { id: F.eu.user_id, aud: "authenticated", role: "authenticated", email: "recepcao@hotel.teste", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const sessao = { access_token: jwt(user.id), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user };
  await ctx.addInitScript(([s]) => {
    if (!localStorage.getItem("boss-hotel")) localStorage.setItem("boss-hotel", s);
    // Regista as impressões em vez de abrir a janela do sistema (também dentro das molduras).
    window.print = function () { try { (window.top.__impressoes ||= []).push(document.documentElement?.outerHTML?.slice(0, 20000) ?? ""); } catch { /* */ } };
  }, [JSON.stringify(sessao)]);
  const emCasa = () => {
    const c = F.conta("r-6875");
    return { ...c, estado: estado.saiu ? "saiu" : "em_casa", checkin_em: new Date().toISOString(), entrada: c.entrada, se_sair_hoje: { total: 103968, noites: 2, devolver: 0, por_pagar: 103968 }, documentos: estado.saiu ? [FR] : [] };
  };
  await ctx.route(`${SB}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (d, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(d), headers: { "access-control-allow-origin": "*" } });
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname.startsWith("/auth/v1/")) return json(sessao);
    let args = {}; try { args = JSON.parse(route.request().postData() || "{}"); } catch {}
    if (url.pathname === "/functions/v1/generate-invoice-pdf") { estado.chamadas.push({ fn: "generate-invoice-pdf", args }); return json({ pdf: PDF, filename: "FR_BAIA-26-12.pdf" }); }
    const m = url.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    if (!m) return json(null);
    const fn = m[1]; estado.chamadas.push({ fn, args });
    switch (fn) {
      case "eu": return json(F.eu);
      case "conta": return json(emCasa());
      case "clientes": return json([]);
      case "checkout": estado.saiu = true; return json({ ...emCasa(), resultado: { noites: 2, total: 103968, factura: "FR BAIA-26/12", tipo: "FR", caucao_usada: 0, pago_agora: 103968, a_credito: false, por_pagar: 0, devolver: 0, public_token: null } });
      case "talao": return json(TALAO);
      case "copia_reservas": return json(F.copia_reservas);
      case "envios_avisos": return json([]);
      default: return json(null);
    }
  });
  return { ctx, estado };
}
const foto = (page, nome, fullPage = false) => page.screenshot({ path: `${PASTA}/${nome}.png`, fullPage });

const browser = await chromium.launch();
try {
  // ── Telemóvel, claro: check-out e impressão ──
  const { ctx, estado } = await contexto(browser);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  [erro na página]", e.message));
  await p.goto(`${BASE}/reserva?r=r-6875`);
  await p.getByRole("button", { name: "Fazer o check-out" }).first().click();
  await p.getByRole("radio", { name: "Multicaixa" }).click();
  await p.getByRole("button", { name: "Fazer o check-out" }).last().click();
  await p.getByText("Check-out feito").waitFor({ timeout: 10000 });
  await p.getByRole("heading", { name: "Imprimir a factura" }).waitFor();
  ok(await p.getByRole("radio", { name: "A4" }).getAttribute("aria-checked") === "true", "o A4 vem escolhido por omissão");
  await p.getByRole("heading", { name: "Imprimir a factura" }).scrollIntoViewIfNeeded();
  await foto(p, "i01-checkout-feito-tel");

  // Talão 80 mm: dados do guiché hotel.talao, impresso na moldura
  await p.getByRole("radio", { name: "Talão 80\u00a0mm" }).click();
  await p.getByRole("button", { name: "Imprimir a Factura-Recibo" }).click();
  for (let i = 0; i < 40 && !(await p.evaluate(() => (window.__impressoes ?? []).length)); i++) await espera(150);
  const imp = await p.evaluate(() => window.__impressoes ?? []);
  ok(estado.chamadas.some((c) => c.fn === "talao" && c.args.p_invoice === "inv-fr-12"), "o talão pede os dados a hotel.talao com a factura do check-out");
  ok(imp.length === 1 && imp[0].includes("Factura-Recibo") && imp[0].includes("Alojamento") && imp[0].includes("Nelson Costa"), "o talão sai com a factura, as linhas e quem emitiu", imp[0]?.slice(0, 300));
  ok(/Multicaixa/i.test(imp[0] ?? ""), "o talão diz o meio de pagamento");
  // a escolha fica guardada no aparelho
  await p.reload();
  await p.getByText("Documentos no BOSS").waitFor({ timeout: 10000 });
  await p.getByRole("button", { name: "Imprimir FR BAIA-26/12" }).click();
  ok(await p.getByRole("radio", { name: "Talão 80\u00a0mm" }).getAttribute("aria-checked") === "true", "o tamanho escolhido fica guardado no aparelho");
  await p.getByRole("radio", { name: "A4" }).click();
  await foto(p, "i02-imprimir-documento-tel");
  // A4: PDF da função generate-invoice-pdf (no telemóvel segue pela partilha ou abre-se)
  const popup = p.waitForEvent("popup", { timeout: 5000 }).catch(() => null);
  await p.getByRole("button", { name: "Imprimir", exact: true }).click();
  await popup;
  for (let i = 0; i < 30 && !estado.chamadas.some((c) => c.fn === "generate-invoice-pdf"); i++) await espera(100);
  ok(estado.chamadas.some((c) => c.fn === "generate-invoice-pdf" && c.args.invoice_id === "inv-fr-12"), "o A4 pede o PDF da Facturação do BOSS");
  await ctx.close();

  // ── Telemóvel, escuro ──
  const E = await contexto(browser, { escuro: true });
  const pe = await E.ctx.newPage();
  await pe.goto(`${BASE}/reserva?r=r-6875`);
  await pe.getByRole("button", { name: "Fazer o check-out" }).first().click();
  await pe.getByRole("radio", { name: "Numerário" }).click();
  await pe.getByRole("button", { name: "Fazer o check-out" }).last().click();
  await pe.getByRole("heading", { name: "Imprimir a factura" }).waitFor({ timeout: 10000 });
  await pe.getByRole("heading", { name: "Imprimir a factura" }).scrollIntoViewIfNeeded();
  await foto(pe, "i03-checkout-feito-tel-escuro");
  await E.ctx.close();

  // ── Computador: A4 impresso numa moldura (janela de impressão do sistema) ──
  const C = await contexto(browser, { largura: 1366 });
  const pc = await C.ctx.newPage();
  await pc.goto(`${BASE}/reserva?r=r-6875`);
  await pc.getByRole("button", { name: "Fazer o check-out" }).first().click();
  await pc.getByRole("radio", { name: "Transferência" }).click();
  await pc.getByRole("button", { name: "Fazer o check-out" }).last().click();
  await pc.getByRole("heading", { name: "Imprimir a factura" }).waitFor({ timeout: 10000 });
  await foto(pc, "i04-checkout-feito-pc", true);
  await pc.getByRole("button", { name: "Imprimir a Factura-Recibo" }).click();
  for (let i = 0; i < 30 && !(await pc.locator("iframe[src^='blob:']").count()); i++) await espera(100);
  ok(await pc.locator("iframe[src^='blob:']").count() === 1, "no computador o A4 vai para a impressão numa moldura");
  await C.ctx.close();

  // ── O talão em si (80 e 58 mm), para ver ──
  const T = await browser.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 });
  const pt = await T.newPage();
  await pt.setContent(imp[0] ?? "<p>sem talão</p>");
  await foto(pt, "i05-talao-80mm", true);
  await T.close();
} finally {
  await browser.close();
}
console.log(`\n${passou} passaram, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
