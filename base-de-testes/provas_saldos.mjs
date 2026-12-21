// Provas dos «Saldos por pagar» do ecrã Hoje (hotel.saldos_por_pagar), feitas pela API como a aplicação.
// Uso: URL=https://<projecto>.supabase.co CHAVE=<chave publicável> SENHA=<senha dos utilizadores de teste> node provas_saldos.mjs
// Corre na base de testes depois de provas_estadia.mjs (usa a facturação para a caução e o check-out). Pode repetir-se.
const URL = process.env.URL, CHAVE = process.env.CHAVE, SENHA = process.env.SENHA;
if (!URL || !CHAVE || !SENHA) { console.error("Faltam URL, CHAVE ou SENHA."); process.exit(2); }

let passou = 0, falhou = 0;
const ok = (cond, nome, extra = "") => { cond ? passou++ : falhou++; console.log(`${cond ? "✓" : "✗"} ${nome}${cond ? "" : "  → " + extra}`); };
const js = (x) => String(JSON.stringify(x)).slice(0, 300);

async function entrar(email) {
  const r = await fetch(`${URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: CHAVE, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: SENHA }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`login ${email}: ${JSON.stringify(j)}`);
  return j.access_token;
}
function cliente(token) {
  const h = { apikey: CHAVE, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const ler = async (r) => { const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; } return r.ok ? { d } : { erro: d?.message ?? String(t), estado: r.status }; };
  return { rpc: async (fn, args = {}) => ler(await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...h, "Content-Profile": "hotel" }, body: JSON.stringify(args) })) };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rececao = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
const anonimo = cliente(null);
let r;

// --- preparação: um tipo e três quartos só desta prova (o preço é o do Duplo: 45 000 Kz com IVA)
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const s = Math.random().toString(36).slice(2, 6);
const produtos = (await dono.rpc("produtos_boss")).d ?? [];
const prod = (n) => produtos.find((p) => p.nome === n)?.product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `Saldos ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Saldos ${s}`);
for (const n of [1, 2, 3]) r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `S${s}-${n}` });
const [Q1, Q2, Q3] = [1, 2, 3].map((n) => (r.d ?? []).find((q) => q.nome === `S${s}-${n}`));
ok(!!tipo && !!Q3, "preparação: tipo e três quartos", js(r));

const hoje = (await rececao.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const dia = (n) => new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const marcar = (campos) => rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, entrada: hoje, saida: dia(2), adultos: 2, telefone: "923 000 888", ...campos } });
const ficha = { documento_tipo: "bi", documento: "000123456LA042", nacionalidade: "Angolana" };
const saldos = async (quem = rececao) => quem.rpc("saldos_por_pagar");
const na = (res, reserva) => (res.d?.saldos ?? []).find((x) => x.id === reserva);

// A: em casa, com extras e sem caução → aparece, com o mesmo «A pagar» da conta do quarto
const A = (await marcar({ nome: `Amélia ${s}`, quarto_id: Q1.id })).d;
r = await rececao.rpc("checkin", { p_reserva: A.id, p: ficha });
ok(!r.erro, "a Amélia faz o check-in", js(r.erro));
r = await rececao.rpc("conta_lancar", { p_reserva: A.id, p_product: prod("Minibar · Cuca"), p_quantidade: 2 });
ok(!r.erro, "lança 2 Cucas na conta do quarto da Amélia", js(r.erro));
const contaA = (await rececao.rpc("conta", { p_reserva: A.id })).d;

// B: em casa, com uma caução que cobre tudo o que gastaria se saísse hoje → não aparece
const B = (await marcar({ nome: `Baltazar ${s}`, quarto_id: Q2.id })).d;
r = await rececao.rpc("caucao", { p_reserva: B.id, p_valor: 200000, p_forma: "numerario" });
ok(!r.erro, "o Baltazar deixa uma caução de 200 000 Kz", js(r.erro));
r = await rececao.rpc("checkin", { p_reserva: B.id, p: ficha });
ok(!r.erro && r.d?.se_sair_hoje?.por_pagar === 0, "a conta do Baltazar não tem nada a pagar se sair hoje", js(r.erro ?? r.d?.se_sair_hoje));

// C: entrou e já saiu (pagou no check-out) → não aparece
const C = (await marcar({ nome: `Celeste ${s}`, quarto_id: Q3.id })).d;
await rececao.rpc("checkin", { p_reserva: C.id, p: ficha });
r = await rececao.rpc("conta_lancar", { p_reserva: C.id, p_product: prod("Minibar · Cuca"), p_quantidade: 1 });
r = await rececao.rpc("checkout", { p_reserva: C.id, p: { forma: "multicaixa" } });
ok(!r.erro, "a Celeste sai e paga", js(r.erro));

r = await saldos();
const a = na(r, A.id);
ok(!r.erro && !!a, "a Amélia (extras, sem caução) aparece nos saldos por pagar", js(r.erro ?? r.d));
ok(a?.por_pagar > 0 && a?.por_pagar === contaA?.se_sair_hoje?.por_pagar, "o valor é o mesmo «A pagar» da conta do quarto", js({ a: a?.por_pagar, conta: contaA?.se_sair_hoje }));
ok(a?.quarto === Q1.nome && a?.hospede === `Amélia ${s}` && a?.saida === dia(2) && a?.sai_hoje === false && a?.atrasada === false, "com o quarto, o hóspede e o dia de saída", js(a));
ok(!na(r, B.id), "o Baltazar (coberto pela caução) não aparece", js(na(r, B.id)));
ok(!na(r, C.id), "a Celeste (já saiu) não aparece", js(na(r, C.id)));
const lista = r.d?.saldos ?? [];
ok(lista.every((x) => x.por_pagar > 0), "na lista só há valores acima de zero", js(lista.filter((x) => !(x.por_pagar > 0))));
ok(Math.abs((r.d?.total ?? -1) - lista.reduce((t, x) => t + x.por_pagar, 0)) < 0.005, "o total é a soma da lista", js(r.d?.total));
ok((await saldos(dono)).d?.saldos?.some((x) => x.id === A.id), "o gerente também vê a lista");

// Só o gerente e a recepção
r = await saldos(limpeza);
ok(!!r.erro && !JSON.stringify(r).includes(`Amélia ${s}`), "a limpeza não vê os saldos (preços e hóspedes)", js(r));
ok(!!(await saldos(anonimo)).erro, "sem sessão, nada");

// A Amélia passa a dever menos do que a caução → sai da lista
r = await rececao.rpc("caucao", { p_reserva: A.id, p_valor: Math.ceil(contaA.se_sair_hoje.por_pagar) + 1000, p_forma: "numerario" });
ok(!r.erro, "a Amélia deixa uma caução que cobre a conta", js(r.erro));
ok(!na(await saldos(), A.id), "e deixa de aparecer nos saldos por pagar");

// Arrumação: os dois saem (a caução cobre tudo; o que sobra devolve-se)
for (const x of [A, B]) {
  r = await rececao.rpc("checkout", { p_reserva: x.id, p: {} });
  ok(!r.erro, `arrumação: check-out da reserva ${x.numero}`, js(r.erro));
}
for (const q of [Q1, Q2, Q3]) await dono.rpc("limpeza_marcar", { p_quarto: q.id, p_estado: "limpo" });

console.log(`\n${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
