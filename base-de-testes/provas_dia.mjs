// Provas da limpeza, do painel do dia e do fecho do dia do BOSS Hotel, feitas pela API como a aplicação.
// Uso: URL=https://<projecto>.supabase.co CHAVE=<chave publicável> SENHA=<senha dos utilizadores de teste> node provas_dia.mjs
// Corre na base de testes depois de provas_estadia.mjs (usa a facturação para o dinheiro do dia). Pode repetir-se.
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
let r;

const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const s = Math.random().toString(36).slice(2, 6);
const produto = ((await dono.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo").product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Dia ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Dia ${s}`);
for (const n of [1, 2]) r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `D${s}-${n}` });
const [Q1, Q2] = [1, 2].map((n) => (r.d ?? []).find((q) => q.nome === `D${s}-${n}`));
const hoje = (await rececao.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const dia = (n) => new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const marcar = (campos) => rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, entrada: hoje, saida: dia(2), adultos: 2, telefone: "923 000 777", ...campos } });
const ficha = { documento_tipo: "passaporte", documento: "N1234567", nacionalidade: "Portuguesa" };

// --- limpeza
r = await limpeza.rpc("limpeza_lista");
const l1 = (r.d ?? []).find((q) => q.id === Q1.id);
ok(!r.erro && l1?.limpeza === "limpo" && !JSON.stringify(r.d).includes("preco") && !JSON.stringify(r.d).includes("hospede"), "a limpeza vê os quartos sem preços nem hóspedes", js(l1));
ok(!!(await limpeza.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "sujo" })).erro, "a limpeza não marca «por limpar»");
ok(!!(await rececao.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "fora_servico" })).erro, "a recepção não põe quartos fora de serviço");
r = await rececao.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "sujo" });
ok(!r.erro && (r.d ?? []).find((q) => q.id === Q1.id)?.limpeza === "sujo", "a recepção marca o quarto 1 por limpar");
r = await limpeza.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "a_limpar" });
ok(!r.erro && (r.d ?? []).find((q) => q.id === Q1.id)?.limpeza === "a_limpar", "a limpeza marca «a limpar»");
r = await limpeza.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "limpo" });
ok(!r.erro && (r.d ?? []).find((q) => q.id === Q1.id)?.limpeza === "limpo", "e depois «limpo»");
r = await dono.rpc("limpeza_marcar", { p_quarto: Q2.id, p_estado: "fora_servico" });
ok(!r.erro, "o gerente põe o quarto 2 fora de serviço", js(r));
r = await rececao.rpc("disponibilidade", { p_entrada: dia(10), p_saida: dia(11) });
ok((r.d ?? []).find((t) => t.tipo_id === tipo.id)?.livres === 1, "fora de serviço, o quarto 2 não conta como livre", js(r));
await dono.rpc("limpeza_marcar", { p_quarto: Q2.id, p_estado: "limpo" });

// --- painel
const A = (await marcar({ nome: `Ana ${s}`, quarto_id: Q1.id })).d;
const B = (await marcar({ nome: `Bruno ${s}`, quarto_id: Q2.id })).d;
r = await rececao.rpc("painel");
ok(!r.erro && (r.d?.chegadas ?? []).some((c) => c.id === A.id) && (r.d?.chegadas ?? []).some((c) => c.id === B.id), "o painel mostra as duas chegadas de hoje", js(r.erro ?? r.d?.chegadas?.length));
ok(!!(await limpeza.rpc("painel")).erro, "a limpeza não vê o painel (tem dinheiro e hóspedes)");
const antes = r.d?.dinheiro?.multicaixa ?? 0;
await rececao.rpc("checkin", { p_reserva: A.id, p: ficha });
r = await limpeza.rpc("limpeza_lista");
ok((r.d ?? []).find((q) => q.id === Q1.id)?.ocupado === true, "a limpeza vê o quarto 1 ocupado (sem saber por quem)");
r = await rececao.rpc("checkout", { p_reserva: A.id, p: { forma: "multicaixa" } });
ok(!r.erro, "a Ana sai hoje e paga por Multicaixa", js(r.erro));
r = await rececao.rpc("painel");
ok(r.d?.dinheiro?.multicaixa === antes + 45000, "o dinheiro do dia sobe 45 000 em Multicaixa", js(r.d?.dinheiro));
ok(r.d?.por_limpar >= 1 && ((await limpeza.rpc("limpeza_lista")).d ?? []).find((q) => q.id === Q1.id)?.limpeza === "sujo", "depois da saída, o quarto 1 aparece por limpar");

// --- não compareceu e fecho
const C = (await marcar({ nome: `Carla ${s}`, entrada: dia(3), saida: dia(4) })).d;
ok(!!(await rececao.rpc("reserva_nao_compareceu", { p_reserva: C.id })).erro, "não se marca «não compareceu» antes do dia da chegada");
ok(!!(await rececao.rpc("fecho", { p_dia: dia(1) })).erro, "não se fecha um dia que ainda não chegou");
r = await rececao.rpc("fecho", { p_dia: hoje });
const ja = r.d?.ja_fechado;
ok(!r.erro && (ja || (r.d?.nao_compareceram ?? []).some((x) => x.id === B.id)), "o fecho de hoje mostra o Bruno, que não chegou", js(r.erro ?? r.d));
if (!ja) {
  r = await rececao.rpc("fecho_fechar", { p_dia: hoje, p_nota: "Prova" });
  ok(!r.erro && r.d?.fechado === true, "a recepção fecha o dia", js(r.erro ?? r.d));
  r = await rececao.rpc("reserva", { p_reserva: B.id });
  ok(r.d?.estado === "nao_compareceu", "o Bruno passa a «não compareceu»", js(r.d?.estado));
  ok(!!(await rececao.rpc("fecho_fechar", { p_dia: hoje })).erro, "o mesmo dia não se fecha duas vezes");
  ok(((await dono.rpc("fechos")).d ?? []).some((f) => f.dia === hoje), "o gerente vê o fecho na lista");
} else {
  r = await rececao.rpc("reserva_nao_compareceu", { p_reserva: B.id });
  ok(!r.erro && r.d?.estado === "nao_compareceu", "(dia já fechado por outra prova) o Bruno passa a «não compareceu» à mão", js(r));
}
ok(!!(await rececao.rpc("fechos")).erro, "só o gerente vê a lista dos fechos");

// Arrumação
await rececao.rpc("reserva_cancelar", { p_reserva: C.id });
await dono.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "limpo" });

console.log(`\n${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
