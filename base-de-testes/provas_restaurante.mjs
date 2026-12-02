// Provas de «pôr na conta do quarto»: o restaurante e o hotel da mesma empresa (migração 20270210090000_hotel_restaurante.sql).
// Uso: URL=... CHAVE=... SENHA=... node provas_restaurante.mjs   (na base de testes, depois de provas_base.mjs; liga o
// restaurante no Hotel Kalandula na primeira vez). Pode repetir-se.
const URL_BASE = process.env.URL, CHAVE = process.env.CHAVE, SENHA = process.env.SENHA;
if (!URL_BASE || !CHAVE || !SENHA) { console.error("Faltam URL, CHAVE ou SENHA."); process.exit(2); }

let passou = 0, falhou = 0;
const ok = (cond, nome, extra = "") => { cond ? passou++ : falhou++; console.log(`${cond ? "✓" : "✗"} ${nome}${cond ? "" : "  → " + extra}`); };
const js = (x) => String(JSON.stringify(x)).slice(0, 300);

async function entrar(email) {
  const r = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: CHAVE, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: SENHA }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`login ${email}: ${JSON.stringify(j)}`);
  return j.access_token;
}
function cliente(token) {
  const h = { apikey: CHAVE, "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const ler = async (r) => { const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; } return r.ok ? { d } : { erro: d?.message ?? String(t), estado: r.status }; };
  const em = (esq) => ({
    rpc: async (fn, args = {}) => ler(await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...h, "Content-Profile": esq }, body: JSON.stringify(args) })),
    ver: async (t, q = "select=*") => ler(await fetch(`${URL_BASE}/rest/v1/${t}?${q}`, { headers: { ...h, "Accept-Profile": esq } })),
    criar: async (t, linhas) => ler(await fetch(`${URL_BASE}/rest/v1/${t}`, { method: "POST", headers: { ...h, "Content-Profile": esq, Prefer: "return=representation" }, body: JSON.stringify(linhas) })),
  });
  return { hotel: em("hotel"), rest: em("restaurante") };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rui = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
const kianda = cliente(await entrar("joao@kianda.teste"));
let r;

// --- o restaurante no Hotel Kalandula (uma vez): o Rui é também empregado de mesa
r = await dono.rest.rpc("activar", { p_nome: "Restaurante do Kalandula" });
ok(!r.erro && r.d?.activo, "o dono liga o restaurante no hotel", js(r));
const empresa = r.d?.company_id;
const pessoas = (await dono.hotel.rpc("equipa_lista")).d ?? [];
const idRui = pessoas.find((p) => p.nome === "Rui Recepção")?.user_id;
await dono.hotel.rpc("equipa_definir", { p_user: idRui, p_papel: "recepcao" });
await dono.hotel.rpc("equipa_definir", { p_user: pessoas.find((p) => p.nome === "Lurdes Limpeza")?.user_id, p_papel: "limpeza" });
if (!((await dono.rest.ver("equipa", `select=user_id&user_id=eq.${idRui}`)).d ?? []).length) {
  await dono.rest.criar("equipa", [{ company_id: empresa, user_id: idRui, papel: "empregado" }]);
}
const area = (await dono.rest.ver("areas")).d?.[0];
let mesas = (await dono.rest.ver("mesas", "select=*&order=ordem")).d ?? [];
if (!mesas.length) mesas = (await dono.rest.criar("mesas", [1, 2, 3].map((n) => ({ company_id: empresa, area_id: area.id, nome: String(n), ordem: n })))).d ?? [];
const estacao = (await dono.rest.rpc("eu")).d?.estacoes?.find((e) => e.tipo === "bar")?.id;
let menu = (await rui.rest.rpc("menu")).d ?? [];
if (!menu.flatMap((c) => c.itens).length) {
  const cat = (await dono.rest.criar("menu_categorias", [{ company_id: empresa, nome: "Bebidas", estacao_id: estacao, ordem: 1 }])).d?.[0];
  const prods = (await dono.rest.rpc("produtos_boss")).d ?? [];
  await dono.rest.criar("menu_itens", prods.filter((p) => p.nome === "Minibar · Cuca").map((p) => ({ company_id: empresa, product_id: p.product_id, categoria_id: cat.id, ordem: 1 })));
  menu = (await rui.rest.rpc("menu")).d ?? [];
}
const cuca = menu.flatMap((c) => c.itens).find((i) => i.nome === "Minibar · Cuca");
ok(!!cuca && mesas.length >= 3, "preparação: mesas e Cuca no menu", js(menu));

// --- um hóspede em casa
const s = Math.random().toString(36).slice(2, 6);
const produto = ((await dono.hotel.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo").product_id;
r = await dono.hotel.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Rest ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Rest ${s}`);
r = await dono.hotel.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `R${s}` });
const quarto = (r.d ?? []).find((q) => q.nome === `R${s}`);
const hoje = (await rui.hotel.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const amanha = new Date(Date.parse(hoje + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
const A = (await rui.hotel.rpc("reserva_guardar", { p: { tipo_id: tipo.id, quarto_id: quarto.id, entrada: hoje, saida: amanha, adultos: 1, nome: `Paulo Kiala ${s}`, telefone: "923 111 000" } })).d;
r = await rui.hotel.rpc("checkin", { p_reserva: A.id, p: { documento_tipo: "bi", documento: "1", nacionalidade: "Angolana", mesmo_por_limpar: true } });
ok(r.d?.estado === "em_casa", "o Paulo fica em casa no quarto", js(r.erro));

// --- quem vê os quartos
r = await rui.rest.rpc("quartos_hospedados");
const meu = (r.d ?? []).find((x) => x.reserva_id === A.id);
ok(!!meu && meu.quarto === `R${s}` && meu.hospede === s && !("telefone" in meu), "o empregado vê o quarto e só o apelido do hóspede", js(meu));
ok(!!(await limpeza.rest.rpc("quartos_hospedados")).erro, "quem não é do restaurante não vê os quartos");
r = await kianda.rest.rpc("quartos_hospedados");
ok(!r.erro && !(r.d ?? []).some((x) => x.reserva_id === A.id), "outra empresa não vê os quartos do Kalandula", js(r));

// --- a conta do jantar vai para o quarto
const abrir = async () => {
  const p = (await rui.rest.rpc("abrir_mesa", { p_mesa: mesas[2].id, p_pessoas: 1 })).d;
  await rui.rest.rpc("adicionar", { p_pedido: p, p_item: cuca.id, p_quantidade: 3 });
  return p;
};
let pedido = await abrir();
ok(!!(await rui.rest.rpc("conta_para_quarto", { p_pedido: pedido, p_reserva: A.id })).erro, "com artigos por enviar, não vai para o quarto");
await rui.rest.rpc("enviar", { p_pedido: pedido });
const totalRest = (await rui.rest.rpc("pedido", { p_pedido: pedido })).d?.total;
r = await rui.rest.rpc("conta_para_quarto", { p_pedido: pedido, p_reserva: A.id });
ok(!r.erro && r.d?.quarto === `R${s}` && r.d?.total === totalRest, `a conta (${totalRest} Kz) vai para o quarto`, js(r));
ok((await rui.rest.rpc("pedido", { p_pedido: pedido })).d?.estado === "fechado", "o pedido fica fechado, sem factura");
ok(((await rui.rest.rpc("conta_quarto_de", { p_pedido: pedido })).d ?? {}).quarto === `R${s}`, "a conta fechada diz para que quarto foi");
r = await rui.hotel.rpc("conta", { p_reserva: A.id });
const linhaRest = (r.d?.linhas ?? []).find((l) => l.origem === "restaurante");
ok(linhaRest?.quantidade === 3 && /Restaurante · Mesa 3 · Minibar · Cuca/.test(linhaRest.descricao) && linhaRest.total === totalRest,
   "a conta do quarto tem a linha do restaurante, com o mesmo valor", js(linhaRest));
ok(!!(await dono.hotel.rpc("conta_anular", { p_linha: linhaRest.id, p_motivo: "teste" })).erro, "o hotel não anula a linha do restaurante (devolve-se lá)");
r = await dono.rest.rpc("fecho_do_dia");
ok((r.d?.conta_quarto?.total ?? 0) >= totalRest, "o fecho do dia do restaurante mostra a conta do quarto à parte", js(r.d?.conta_quarto));

// --- engano: devolver ao restaurante
ok(!!(await rui.rest.rpc("conta_do_quarto_desfazer", { p_pedido: pedido })).erro, "o empregado não desfaz (só o gerente do restaurante)");
r = await dono.rest.rpc("conta_do_quarto_desfazer", { p_pedido: pedido });
ok(!r.erro && r.d?.estado === "conta_pedida" && r.d?.total === totalRest, "o gerente desfaz: a conta volta a «conta pedida»", js(r));
r = await rui.hotel.rpc("conta", { p_reserva: A.id });
ok(!(r.d?.linhas ?? []).some((l) => l.origem === "restaurante"), "e sai da conta do quarto");

// --- de novo para o quarto e check-out com tudo numa factura
r = await rui.rest.rpc("conta_para_quarto", { p_pedido: pedido, p_reserva: A.id });
ok(!r.erro, "volta a pôr na conta do quarto", js(r.erro));
r = await rui.hotel.rpc("checkout", { p_reserva: A.id, p: { forma: "numerario" } });
ok(!r.erro && r.d?.resultado?.total === 45000 + totalRest, `check-out: uma factura com o quarto e o restaurante (${45000 + totalRest} Kz)`, js(r.erro ?? r.d?.resultado));
ok(!!(await dono.rest.rpc("conta_do_quarto_desfazer", { p_pedido: pedido })).erro, "depois do check-out já não se desfaz");
pedido = await abrir();
await rui.rest.rpc("enviar", { p_pedido: pedido });
ok(!!(await rui.rest.rpc("conta_para_quarto", { p_pedido: pedido, p_reserva: A.id })).erro, "a quem já saiu não se põe nada na conta");
await rui.rest.rpc("fechar_conta", { p_pedido: pedido, p_forma: "numerario" });

console.log(`\n${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
