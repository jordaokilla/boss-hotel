// Provas da base do BOSS Hotel (módulo, equipa, tipos de quarto e quartos), feitas pela API como a aplicação.
// Uso: URL=https://<projecto>.supabase.co CHAVE=<chave publicável> SENHA=<senha dos utilizadores de teste> node provas_base.mjs
// Corre contra a base de testes depois de 02_dados_hotel.sql. Pode repetir-se. Nunca contra a base do BOSS.
const URL = process.env.URL, CHAVE = process.env.CHAVE, SENHA = process.env.SENHA;
if (!URL || !CHAVE || !SENHA) { console.error("Faltam URL, CHAVE ou SENHA."); process.exit(2); }

let passou = 0, falhou = 0;
const ok = (cond, nome, extra = "") => { cond ? passou++ : falhou++; console.log(`${cond ? "✓" : "✗"} ${nome}${cond ? "" : "  → " + extra}`); };
const js = (x) => JSON.stringify(x).slice(0, 200);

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
    pub: async (fn, args = {}) => ler(await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) })),
    verPub: async (tabela, q = "select=*") => ler(await fetch(`${URL}/rest/v1/${tabela}?${q}`, { headers: h })),
    ver: async (tabela, q = "select=*") => ler(await fetch(`${URL}/rest/v1/${tabela}?${q}`, { headers: { ...h, "Accept-Profile": "hotel" } })),
    criar: async (tabela, linhas) => ler(await fetch(`${URL}/rest/v1/${tabela}`, { method: "POST", headers: { ...h, "Content-Profile": "hotel", Prefer: "return=representation" }, body: JSON.stringify(linhas) })),
  };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rececao = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
const semacesso = cliente(await entrar("semacesso@hotel.teste"));
const kianda = cliente(await entrar("dono@kianda.teste"));
const joaoKianda = cliente(await entrar("joao@kianda.teste"));
const publico = cliente(null);
let r;

// --- de fora não se entra
ok(!!(await publico.rpc("eu")).erro, "sem login, o hotel não responde");
for (const [fn, args] of [["_exige", { p_papeis: ["gerente"] }], ["_casa", {}], ["_papel", {}], ["_so_activo", { p_emp: "c8fce3d7-4be4-4cd1-ae92-7044711f619d" }]]) {
  ok(!!(await publico.rpc(fn, args)).erro && !!(await dono.rpc(fn, args)).erro, `as funções internas não se chamam de fora (${fn})`);
}

// --- ligar o módulo
ok(!!(await rececao.rpc("activar")).erro, "quem não é dono nem gestor não liga o hotel");
r = await kianda.rpc("activar");
ok(!!r.erro && /BOSS Start inclui um módulo/.test(r.erro), "o plano BOSS Start com o restaurante ligado não deixa ligar o hotel", js(r));
r = await dono.rpc("activar", { p_nome: "Hotel Kalandula" });
ok(!r.erro && r.d?.activo === true && r.d?.papel === "gerente", "o dono liga o hotel e é gerente", js(r));
const empresa = r.d?.company_id;
r = await dono.rpc("activar");
ok(!r.erro && r.d?.hotel?.nome === "Hotel Kalandula", "ligar de novo não duplica nem muda o nome", js(r));
const codigoInicial = r.d?.hotel?.codigo_publico;
ok(/^[a-z0-9-]{3,40}$/.test(codigoInicial ?? ""), "o hotel nasce com um endereço de reserva online", codigoInicial);
ok(r.d?.hotel?.reservas_online === false, "a reserva online nasce desligada");

// --- as tabelas não se tocam directamente
for (const t of ["definicoes", "equipa", "tipos", "quartos"]) {
  r = await dono.ver(t);
  ok(!!r.erro || (r.d ?? []).length === 0, `a tabela ${t} não se lê directamente`, js(r));
}
ok(!!(await dono.criar("equipa", [{ company_id: empresa, user_id: (await semacesso.rpc("eu")).d?.user_id, papel: "gerente" }])).erro, "a equipa não se escreve directamente");

// --- equipa
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
// Começa sem papéis (a prova repete-se).
for (const n of ["Rui Recepção", "Lurdes Limpeza", "Simão Sem Acesso"]) await dono.rpc("equipa_definir", { p_user: id(n), p_papel: null });
ok(pessoas.length === 4, "o gerente vê as 4 pessoas da empresa", js(pessoas));
ok(!!(await rececao.rpc("eu")).d && (await rececao.rpc("eu")).d.papel === null, "antes de ter papel, a recepção não tem papel");
ok(!!(await rececao.rpc("quartos")).erro, "sem papel não se vêem os quartos");
r = await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
ok(!r.erro, "o gerente põe o Rui na recepção", js(r));
r = await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
ok(!r.erro, "o gerente põe a Lurdes na limpeza", js(r));
ok((await rececao.rpc("eu")).d?.papel === "recepcao" && (await limpeza.rpc("eu")).d?.papel === "limpeza", "cada um vê o seu papel");
ok(!!(await dono.rpc("equipa_definir", { p_user: id("Helena Dona"), p_papel: "limpeza" })).erro, "o dono é sempre gerente (não se muda)");
ok(!!(await dono.rpc("equipa_definir", { p_user: id("Simão Sem Acesso"), p_papel: "chefe" })).erro, "papel inexistente é recusado");
ok(!!(await rececao.rpc("equipa_definir", { p_user: id("Simão Sem Acesso"), p_papel: "gerente" })).erro, "a recepção não dá papéis");
const joaoId = (await kianda.verPub("profiles", "select=id&email=eq.joao@kianda.teste")).d?.[0]?.id;
ok(!!(await dono.rpc("equipa_definir", { p_user: joaoId ?? "00000000-0000-0000-0000-000000000000", p_papel: "recepcao" })).erro, "não se dá papel a quem é de outra empresa");
ok(!!(await semacesso.rpc("tipos")).erro, "quem não tem papel não vê os tipos de quarto");

// --- tipos de quarto
const produtos = (await dono.rpc("produtos_boss")).d ?? [];
const prod = (nome) => produtos.find((p) => p.nome === nome)?.product_id;
ok(produtos.length >= 6 && produtos.find((p) => p.nome === "Alojamento · Quarto Duplo")?.preco === 45000, "o gerente vê os produtos do BOSS com o preço final (Duplo 45 000 Kz)", js(produtos));
ok(!!(await rececao.rpc("produtos_boss")).erro, "a recepção não mexe no catálogo");
const outroProduto = (await kianda.verPub("billing_products", "select=id&limit=1")).d?.[0]?.id;
const sufixo = Math.random().toString(36).slice(2, 6);
ok(!!(await dono.rpc("tipo_guardar", { p_tipo: null, p_product: outroProduto, p_nome: `Duplo ${sufixo}` })).erro, "não se usa o produto de outra empresa");
ok(!!(await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: "  " })).erro, "o tipo precisa de nome");
ok(!!(await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `X ${sufixo}`, p_capacidade: 0 })).erro, "capacidade 0 é recusada");
ok(!!(await rececao.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `R ${sufixo}` })).erro, "a recepção não cria tipos");
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `Duplo ${sufixo}`, p_capacidade: 2, p_descricao: "Cama de casal" });
const duplo = (r.d ?? []).find((t) => t.nome === `Duplo ${sufixo}`);
ok(!r.erro && duplo?.preco_noite === 45000 && duplo?.capacidade === 2, "o gerente cria o tipo Duplo a 45 000 Kz a noite", js(r));
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Suite"), p_nome: `duplo ${sufixo.toUpperCase()}` });
ok(!!r.erro && /Já existe/.test(r.erro), "não há dois tipos com o mesmo nome (maiúsculas não contam)", js(r));
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: prod("Alojamento · Suite"), p_nome: `Suite ${sufixo}`, p_capacidade: 4 });
const suite = (r.d ?? []).find((t) => t.nome === `Suite ${sufixo}`);
ok(suite?.preco_noite === 75000, "a Suite fica a 75 000 Kz", js(suite));

// --- quartos
const base = 1000 + Math.floor(Math.random() * 8000);
r = await dono.rpc("quartos_criar_serie", { p_tipo: duplo.id, p_de: base, p_ate: base + 4, p_piso: "1.º" });
const meus = (lista) => (lista ?? []).filter((q) => Number(q.nome) >= base && Number(q.nome) <= base + 9);
ok(!r.erro && meus(r.d).length === 5, "o gerente cria 5 quartos de seguida", js(r));
r = await dono.rpc("quartos_criar_serie", { p_tipo: duplo.id, p_de: base, p_ate: base + 6 });
ok(!r.erro && meus(r.d).length === 7, "repetir a série só junta os números que faltam", js(meus(r.d).map((q) => q.nome)));
ok(!!(await dono.rpc("quartos_criar_serie", { p_tipo: duplo.id, p_de: 1, p_ate: 500 })).erro, "mais de 100 de uma vez é recusado");
r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: suite.id, p_nome: String(base) });
ok(!!r.erro && /Já existe/.test(r.erro), "não há dois quartos com o mesmo número", js(r));
r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: suite.id, p_nome: String(base + 9), p_piso: "2.º", p_nota: "Vista para o mar" });
const q9 = meus(r.d).find((q) => q.nome === String(base + 9));
ok(!r.erro && q9?.tipo === `Suite ${sufixo}` && q9?.limpeza === "limpo", "o gerente cria uma suite à parte, limpa", js(q9));
ok(!!(await limpeza.rpc("quarto_guardar", { p_quarto: null, p_tipo: suite.id, p_nome: "X" + sufixo })).erro, "a limpeza não cria quartos");
r = await dono.rpc("quarto_guardar", { p_quarto: q9.id, p_tipo: duplo.id, p_nome: String(base + 9), p_piso: "2.º" });
ok(!r.erro && meus(r.d).find((q) => q.id === q9.id)?.tipo === `Duplo ${sufixo}`, "o gerente muda o quarto de tipo", js(r));
r = await dono.rpc("tipo_guardar", { p_tipo: duplo.id, p_product: prod("Alojamento · Quarto Duplo"), p_nome: `Duplo ${sufixo}`, p_activo: false });
ok(!!r.erro && /quartos activos/.test(r.erro), "não se desliga um tipo com quartos activos", js(r));

// --- o que cada papel vê
const tiposLimpeza = (await limpeza.rpc("tipos")).d ?? [];
ok(tiposLimpeza.length >= 2 && tiposLimpeza.every((t) => t.preco_noite == null && t.product_id == null), "a limpeza vê os tipos sem preços", js(tiposLimpeza));
ok(((await rececao.rpc("tipos")).d ?? []).some((t) => t.preco_noite === 45000), "a recepção vê os preços");
ok(meus((await limpeza.rpc("quartos")).d).length === 8, "a limpeza vê os quartos");
const euLimpeza = (await limpeza.rpc("eu")).d;
ok(euLimpeza?.hotel?.codigo_publico == null && euLimpeza?.hotel?.telefone == null, "a limpeza não vê os contactos nem a reserva online", js(euLimpeza?.hotel));

// --- dados do hotel e endereço da reserva online
ok(!!(await rececao.rpc("definicoes_guardar", { p: { nome: "X" } })).erro, "a recepção não muda os dados do hotel");
r = await dono.rpc("definicoes_guardar", { p: { codigo_publico: "Mau Endereço!" } });
ok(!!r.erro && /letras minúsculas/.test(r.erro), "endereço com espaços ou maiúsculas é recusado", js(r));
r = await dono.rpc("definicoes_guardar", { p: { hora_entrada: "25:99" } });
ok(!!r.erro && /Hora inválida/.test(r.erro), "hora inválida tem mensagem clara", js(r));
r = await dono.rpc("definicoes_guardar", { p: { email_reservas: "sem-arroba" } });
ok(!!r.erro, "email inválido é recusado", js(r));
const codigo = `kalandula-${sufixo}`;
r = await dono.rpc("definicoes_guardar", { p: { codigo_publico: codigo.toUpperCase(), reservas_online: true, hora_entrada: "15:00", telefone: "923 100 100", email_reservas: "Reservas@Kalandula.teste" } });
ok(!r.erro && r.d?.hotel?.codigo_publico === codigo && r.d?.hotel?.reservas_online === true && r.d?.hotel?.hora_entrada === "15:00"
   && r.d?.hotel?.email_reservas === "reservas@kalandula.teste", "o gerente define endereço, reserva online, hora de entrada e contactos", js(r));
r = await dono.rpc("definicoes_guardar", { p: { nome: "" } });
ok(!r.erro && r.d?.hotel?.nome === "Hotel Kalandula", "nome vazio não apaga o nome");
r = await dono.rpc("definicoes_guardar", { p: { codigo_publico: codigoInicial, reservas_online: false, hora_entrada: "14:00" } });
ok(!r.erro && r.d?.hotel?.codigo_publico === codigoInicial, "volta ao endereço inicial (para a prova se poder repetir)");

console.log(`\n${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
