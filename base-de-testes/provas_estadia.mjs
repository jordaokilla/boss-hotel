// Provas da estadia no BOSS Hotel: check-in com ficha, conta do quarto, caução (FA + RC) e check-out
// (FR sem caução; FT + NC + RC com caução; devolução do que sobra; factura a crédito), feitas pela API como a aplicação.
// Precisa da facturação verdadeira do BOSS (corre num ramo do Supabase com a estrutura da produção, nunca na produção).
// Uso: URL=https://<ramo>.supabase.co CHAVE=<chave publicável> SENHA=<senha> node provas_estadia.mjs
// Antes: 02_dados_hotel.sql no ramo e o hotel ligado com tipos e quartos (provas_base.mjs).
const URL = process.env.URL, CHAVE = process.env.CHAVE, SENHA = process.env.SENHA;
if (!URL || !CHAVE || !SENHA) { console.error("Faltam URL, CHAVE ou SENHA."); process.exit(2); }

let passou = 0, falhou = 0;
const ok = (cond, nome, extra = "") => { cond ? passou++ : falhou++; console.log(`${cond ? "✓" : "✗"} ${nome}${cond ? "" : "  → " + extra}`); };
const js = (x) => JSON.stringify(x).slice(0, 300);

async function entrar(email) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: CHAVE, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: SENHA }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`login ${email}: ${JSON.stringify(j)}`);
  return j.access_token;
}
function cliente(token) {
  const h = { apikey: CHAVE, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const ler = async (r) => { const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; } return r.ok ? { d } : { erro: d?.message ?? String(t), estado: r.status }; };
  return {
    rpc: async (fn, args = {}) => ler(await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...h, "Content-Profile": "hotel" }, body: JSON.stringify(args) })),
    verPub: async (tabela, q = "select=*") => ler(await fetch(`${URL}/rest/v1/${tabela}?${q}`, { headers: h })),
  };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rececao = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
let r;

// --- preparação: um tipo e três quartos só desta prova (o preço é o do Duplo: 45 000 Kz com IVA)
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const s = Math.random().toString(36).slice(2, 6);
const produtos = (await dono.rpc("produtos_boss")).d ?? [];
const prod = (n) => produtos.find((p) => p.nome === n)?.product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `Estadia ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Estadia ${s}`);
for (const n of [1, 2, 3]) r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `E${s}-${n}` });
const [Q1, Q2, Q3] = [1, 2, 3].map((n) => (r.d ?? []).find((q) => q.nome === `E${s}-${n}`));
ok(!!tipo && !!Q3, "preparação: tipo e três quartos", js(r));

const hoje = (await rececao.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const dia = (n) => new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const marcar = (campos) => rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, entrada: hoje, saida: dia(2), adultos: 2, telefone: "923 000 111", ...campos } });
const ficha = { documento_tipo: "bi", documento: "000123456LA042", nacionalidade: "Angolana" };
const doc = (conta, papel) => (conta?.documentos ?? []).filter((d) => d.papel === papel);
const invoice = async (numero) => (await dono.verPub("invoices", `select=id,document_type,status,total,paid_amount,client_id,nc_settlement,nc_excess_amount,credit_note_ref&full_number=eq.${encodeURIComponent(numero)}`)).d?.[0];

// === 1. Sem caução: check-in, extras, check-out com Factura-Recibo
let A = (await marcar({ nome: `Ana ${s}`, quarto_id: Q1.id })).d;
ok(A?.estado === "confirmada", "reserva da Ana para hoje, 2 noites, quarto 1", js(A));
ok(!!(await rececao.rpc("checkin", { p_reserva: A.id, p: { ...ficha, documento: "" } })).erro, "check-in sem número de documento é recusado");
ok(!!(await rececao.rpc("checkin", { p_reserva: A.id, p: { ...ficha, nacionalidade: "" } })).erro, "check-in sem nacionalidade é recusado");
ok(!!(await limpeza.rpc("checkin", { p_reserva: A.id, p: ficha })).erro, "a limpeza não faz check-in");
r = await rececao.rpc("checkin", { p_reserva: A.id, p: ficha });
ok(!r.erro && r.d?.estado === "em_casa" && r.d?.ficha?.documento === "000123456LA042", "a recepção faz o check-in com a ficha", js(r));
ok(!!(await rececao.rpc("checkin", { p_reserva: A.id, p: ficha })).erro, "não há segundo check-in");
const cuca = prod("Minibar · Cuca"), lav = prod("Lavandaria (peça)");
ok(!!(await rececao.rpc("conta_lancar", { p_reserva: A.id, p_product: prod("Alojamento · Suite") })).erro === false, "lançar um produto qualquer do BOSS é possível");
r = await rececao.rpc("conta_lancar", { p_reserva: A.id, p_product: cuca, p_quantidade: 2 });
r = await rececao.rpc("conta_lancar", { p_reserva: A.id, p_product: lav, p_quantidade: 3 });
const linhaSuite = (r.d?.linhas ?? []).find((l) => l.descricao === "Alojamento · Suite");
ok(!!(await rececao.rpc("conta_anular", { p_linha: linhaSuite?.id, p_motivo: "Engano" })).erro, "a recepção não anula lançamentos");
r = await dono.rpc("conta_anular", { p_linha: linhaSuite?.id, p_motivo: "Engano" });
// 2 noites × 45 000 + 2 × 1 500 + 3 × 2 000 = 99 000
ok(!r.erro && r.d?.total_conta === 99000, "conta: 2 noites + 2 Cuca + 3 lavandaria = 99 000 Kz (o engano anulado não conta)", js(r.d?.linhas));
ok(r.d?.se_sair_hoje?.noites === 1 && r.d?.se_sair_hoje?.total === 54000, "se sair hoje, paga uma noite (54 000 Kz)", js(r.d?.se_sair_hoje));
ok(!!(await rececao.rpc("checkout", { p_reserva: A.id, p: {} })).erro, "check-out sem forma de pagamento é recusado");
r = await rececao.rpc("checkout", { p_reserva: A.id, p: { forma: "multicaixa" } });
const fr = doc(r.d, "factura")[0];
ok(!r.erro && r.d?.estado === "saiu" && fr?.tipo === "FR" && fr?.total === 54000, "check-out: Factura-Recibo de 54 000 Kz", js(r.erro ?? r.d?.resultado));
const frInv = fr && await invoice(fr.numero);
ok(frInv?.status === "issued" && Number(frInv?.paid_amount) === 54000, "a FR está emitida e paga no BOSS", js(frInv));
ok(((await limpeza.rpc("quartos")).d ?? []).find((q) => q.id === Q1.id)?.limpeza === "sujo", "o quarto da Ana fica por limpar");
r = await rececao.rpc("disponibilidade", { p_entrada: dia(1), p_saida: dia(2) });
ok((r.d ?? []).find((t) => t.tipo_id === tipo.id)?.quartos_livres?.some((q) => q.id === Q1.id), "a noite que a Ana não usou fica livre");

// === 2. Caução que cobre parte: FA + RC; no check-out FT + NC + RC (caução + dinheiro)
let B = (await marcar({ nome: `Bruno ${s}`, quarto_id: Q2.id, telefone: "923 000 222" })).d;
ok(!!(await rececao.rpc("caucao", { p_reserva: B.id, p_valor: 0, p_forma: "numerario" })).erro, "caução de zero é recusada");
ok(!!(await rececao.rpc("caucao", { p_reserva: B.id, p_valor: 20000, p_forma: "cheque" })).erro, "forma de pagamento desconhecida é recusada");
r = await rececao.rpc("caucao", { p_reserva: B.id, p_valor: 20000, p_forma: "numerario" });
const fa = doc(r.d, "caucao")[0], rcFa = doc(r.d, "recibo_caucao")[0];
ok(!r.erro && fa?.tipo === "FA" && fa?.total === 20000 && rcFa?.tipo === "RC" && rcFa?.total === 20000 && r.d?.caucao === 20000,
   "caução de 20 000 Kz: Factura de Adiantamento e Recibo", js(r.erro ?? r.d?.documentos));
const faInv = fa && await invoice(fa.numero);
ok(faInv?.status === "issued" && Number(faInv?.paid_amount) === 20000, "a FA está emitida e paga no BOSS", js(faInv));
await rececao.rpc("checkin", { p_reserva: B.id, p: ficha });
await rececao.rpc("conta_lancar", { p_reserva: B.id, p_product: cuca, p_quantidade: 1 });
r = await rececao.rpc("checkout", { p_reserva: B.id, p: { forma: "numerario" } });
const ftB = doc(r.d, "factura")[0], ncB = doc(r.d, "nota_credito")[0], rcB = doc(r.d, "recibo")[0];
// 1 noite (sai hoje) 45 000 + 1 500 = 46 500; caução 20 000; paga 26 500
ok(!r.erro && ftB?.tipo === "FT" && ftB?.total === 46500 && ncB?.total === 20000 && rcB?.total === 26500,
   "check-out: Factura 46 500, Nota de Crédito 20 000 sobre a FA e Recibo de 26 500", js(r.erro ?? r.d?.documentos));
ok(r.d?.resultado?.caucao_usada === 20000 && r.d?.resultado?.pago_agora === 26500 && r.d?.resultado?.devolver === 0, "o resumo diz caução usada e o que se pagou agora", js(r.d?.resultado));
const ftBInv = ftB && await invoice(ftB.numero), ncBInv = ncB && await invoice(ncB.numero);
ok(ftBInv?.status === "issued" && Number(ftBInv?.paid_amount) === 46500, "a Factura fica paga por inteiro no BOSS", js(ftBInv));
ok(ncBInv?.nc_settlement === "credit" && ncBInv?.credit_note_ref === faInv?.id, "a Nota de Crédito é sobre a FA e deixou crédito", js(ncBInv));

// === 3. Caução maior do que a conta: o que sobra devolve-se
let C = (await marcar({ nome: `Carla ${s}`, quarto_id: Q3.id, telefone: "923 000 333" })).d;
await rececao.rpc("caucao", { p_reserva: C.id, p_valor: 100000, p_forma: "transferencia" });
await rececao.rpc("checkin", { p_reserva: C.id, p: ficha });
r = await rececao.rpc("checkout", { p_reserva: C.id, p: {} });
const ncC = doc(r.d, "nota_credito")[0], devC = doc(r.d, "devolucao")[0], rcC = doc(r.d, "recibo")[0];
ok(!r.erro && ncC?.total === 45000 && rcC?.total === 0 && devC?.total === 55000 && r.d?.resultado?.devolver === 55000,
   "caução de 100 000 para 45 000: abate 45 000, recibo sem dinheiro e devolve 55 000", js(r.erro ?? r.d?.documentos));
const devInv = devC && await invoice(devC.numero);
ok(devInv?.nc_settlement === "refund" && Number(devInv?.nc_excess_amount) === 55000, "a devolução é uma Nota de Crédito com devolução ao cliente", js(devInv));

// === 4. Empresa que paga depois: Factura a crédito
const clientes = (await dono.verPub("billing_clients", "select=id,name")).d ?? [];
const sonangol = clientes.find((c) => c.name === "Sonangol Distribuidora")?.id;
let D = (await marcar({ nome: `Duarte ${s}`, quarto_id: Q1.id, telefone: "923 000 444", entrada: dia(5), saida: dia(7) })).d;
ok(!!(await rececao.rpc("checkin", { p_reserva: D.id, p: ficha })).erro, "check-in antes do dia da entrada é recusado");
await rececao.rpc("reserva_guardar", { p: { reserva: D.id, hospede_id: D.hospede.id, tipo_id: tipo.id, quarto_id: Q1.id, entrada: hoje, saida: dia(2), adultos: 1 } });
r = await rececao.rpc("checkin", { p_reserva: D.id, p: ficha });
ok(!!r.erro && /por limpar/.test(r.erro), "o quarto 1 ainda está por limpar: o check-in pede confirmação", js(r));
r = await rececao.rpc("checkin", { p_reserva: D.id, p: { ...ficha, mesmo_por_limpar: true } });
ok(!r.erro && r.d?.estado === "em_casa", "confirmado, o check-in faz-se", js(r));
ok(!!(await rececao.rpc("checkout", { p_reserva: D.id, p: { a_credito: true } })).erro, "a crédito ao «Consumidor final» é recusado");
r = await rececao.rpc("checkout", { p_reserva: D.id, p: { a_credito: true, cliente_id: sonangol } });
const ftD = doc(r.d, "factura")[0];
const ftDInv = ftD && await invoice(ftD.numero);
ok(!r.erro && ftD?.tipo === "FT" && doc(r.d, "recibo").length === 0 && r.d?.resultado?.por_pagar === 45000, "a crédito: Factura por pagar à Sonangol, sem recibo", js(r.erro ?? r.d?.resultado));
ok(ftDInv?.client_id === sonangol && Number(ftDInv?.paid_amount ?? 0) === 0, "no BOSS a Factura fica em aberto, em nome da empresa", js(ftDInv));

// === 5. Cancelar uma reserva com caução
let E = (await marcar({ nome: `Eva ${s}`, telefone: "923 000 555", entrada: dia(30), saida: dia(32) })).d;
await rececao.rpc("caucao", { p_reserva: E.id, p_valor: 30000, p_forma: "numerario" });
r = await rececao.rpc("reserva_cancelar", { p_reserva: E.id, p_motivo: "Desistiu" });
ok(!!r.erro && /caução/.test(r.erro), "cancelar com caução pergunta o que fazer à caução", js(r));
r = await rececao.rpc("reserva_cancelar", { p_reserva: E.id, p_motivo: "Desistiu", p_caucao: "devolver" });
const contaE = (await rececao.rpc("conta", { p_reserva: E.id })).d;
ok(!r.erro && r.d?.estado === "cancelada" && doc(contaE, "devolucao")[0]?.total === 30000, "devolver: cancelada e Nota de Crédito de devolução de 30 000", js(r.erro ?? contaE?.documentos));

// === 6. Estadia: prolongar e mudar de quarto
let F = (await marcar({ nome: `Fábio ${s}`, quarto_id: Q2.id, telefone: "923 000 666" })).d;
await rececao.rpc("checkin", { p_reserva: F.id, p: { ...ficha, mesmo_por_limpar: true } });
r = await rececao.rpc("estadia_saida", { p_reserva: F.id, p_saida: dia(4) });
ok(!r.erro && r.d?.saida === dia(4), "prolongar a estadia até daqui a 4 dias", js(r));
r = await rececao.rpc("estadia_quarto", { p_reserva: F.id, p_quarto: Q3.id });
ok(!!r.erro === false || /por limpar/.test(r.erro ?? ""), "mudar o Fábio para o quarto 3", js(r));
r = await rececao.rpc("checkout", { p_reserva: F.id, p: { forma: "numerario" } });
ok(!r.erro && r.d?.resultado?.noites === 1, "sai hoje: paga uma noite, mesmo com a estadia prolongada", js(r.erro ?? r.d?.resultado));

console.log(`\n${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
