// Provas da verificação dos quartos na limpeza (migração 20270403090000_hotel_verificacao_quartos.sql), pela API como a
// aplicação: a lista de origem, o gerente muda a lista, a limpeza verifica e o quarto fica limpo, tem de responder a
// tudo, os problemas e o «resolvido», os papéis e a outra empresa.
// Uso: URL=https://<projecto>.supabase.co CHAVE=<chave publicável> SENHA=<senha dos utilizadores de teste> node provas_verificacao.mjs
// Corre na base de testes depois de provas_base.mjs. Pode repetir-se (os itens que acrescenta ficam desligados).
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
  return {
    rpc: async (fn, args = {}) => ler(await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...h, "Content-Profile": "hotel" }, body: JSON.stringify(args) })),
    ver: async (tabela) => ler(await fetch(`${URL}/rest/v1/${tabela}?select=*`, { headers: { ...h, "Accept-Profile": "hotel" } })),
  };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rececao = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
const kianda = cliente(await entrar("dono@kianda.teste"));
const anonimo = cliente(null);
let r;

// --- preparação: papéis, um tipo e dois quartos só desta prova
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const s = Math.random().toString(36).slice(2, 6);
const produto = ((await dono.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo")?.product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Verif ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Verif ${s}`);
for (const n of [1, 2]) r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `V${s}-${n}` });
const [Q1, Q2] = [1, 2].map((n) => (r.d ?? []).find((q) => q.nome === `V${s}-${n}`));
ok(!!tipo && !!Q1 && !!Q2, "preparação: tipo e dois quartos", js(r));
for (const q of [Q1, Q2]) await dono.rpc("limpeza_marcar", { p_quarto: q.id, p_estado: "sujo" });

// --- a lista de origem
const ORIGEM = ["Toalhas de banho", "Toalhas de rosto", "Lençóis e fronhas", "Sabonete", "Champô", "Papel higiénico",
  "Televisor a funcionar", "Comando da televisão", "Ar condicionado a funcionar", "Luzes", "Chuveiro e água quente",
  "Minibar (se houver)", "Cofre", "Cartão ou indicação do Wi-Fi"];
r = await dono.rpc("verificacao_itens");
ok(!r.erro && ORIGEM.every((n) => r.d.some((i) => i.nome === n)), "o hotel tem a lista de origem (14 itens)", js(r));
const itensGerente = r.d ?? [];
r = await limpeza.rpc("verificacao_itens");
ok(!r.erro && r.d.length > 0 && r.d.every((i) => i.activo), "a limpeza lê a lista (só os itens ligados)", js(r));
ok(!(await rececao.rpc("verificacao_itens")).erro, "a recepção também lê a lista");

// --- o gerente muda a lista
// O item da prova tem sempre o mesmo nome, para a lista não crescer a cada vez: na primeira vez acrescenta-se; nas
// seguintes já existe (desligado) e volta a ligar-se.
const ROUPAO = "Roupão (prova)";
let novo = itensGerente.find((i) => i.nome === ROUPAO);
if (!novo) {
  r = await dono.rpc("verificacao_item_guardar", { p_item: null, p_nome: "  Roupão   (prova) " });
  novo = (r.d ?? []).find((i) => i.nome === ROUPAO);
  ok(!r.erro && !!novo && novo.ordem === Math.max(...r.d.map((i) => i.ordem)), "o gerente acrescenta um item (no fim, espaços arrumados)", js(r));
} else {
  r = await dono.rpc("verificacao_item_guardar", { p_item: novo.id, p_nome: ROUPAO, p_activo: true });
  ok(!r.erro && r.d.some((i) => i.id === novo.id && i.activo), "o item da prova (de outra vez) volta a ligar-se", js(r));
}
ok(!!(await dono.rpc("verificacao_item_guardar", { p_item: null, p_nome: "roupão (prova)" })).erro, "não se repete um item com o mesmo nome");
ok(!!(await dono.rpc("verificacao_item_guardar", { p_item: null, p_nome: "   " })).erro, "não se acrescenta um item sem nome");
r = await dono.rpc("verificacao_item_guardar", { p_item: novo.id, p_nome: `Roupão e chinelos ${s}`, p_activo: true });
ok(!r.erro && r.d.some((i) => i.id === novo.id && i.nome === `Roupão e chinelos ${s}`), "o gerente muda o nome", js(r));
const activos = r.d.filter((i) => i.activo);
const ordem = [novo.id, ...activos.filter((i) => i.id !== novo.id).map((i) => i.id)];
r = await dono.rpc("verificacao_itens_ordenar", { p_itens: ordem });
ok(!r.erro && r.d[0]?.id === novo.id, "o gerente muda a ordem (o novo item passa a primeiro)", js(r?.d?.slice(0, 2)));
const cofre = itensGerente.find((i) => i.nome === "Cofre");
r = await dono.rpc("verificacao_item_guardar", { p_item: cofre.id, p_nome: "Cofre", p_activo: false });
ok(!r.erro && r.d.some((i) => i.id === cofre.id && !i.activo), "o gerente desliga um item (o cofre)", js(r));
ok(!((await limpeza.rpc("verificacao_itens")).d ?? []).some((i) => i.id === cofre.id), "a limpeza já não vê o item desligado");
ok(!!(await limpeza.rpc("verificacao_item_guardar", { p_item: null, p_nome: `Limpeza ${s}` })).erro, "a limpeza não muda a lista");
ok(!!(await rececao.rpc("verificacao_item_guardar", { p_item: cofre.id, p_nome: "Cofre", p_activo: true })).erro, "a recepção não muda a lista");
ok(!!(await limpeza.rpc("verificacao_itens_ordenar", { p_itens: ordem })).erro, "a limpeza não muda a ordem");

// --- a limpeza verifica
const lista = (await limpeza.rpc("verificacao_itens")).d;
const resp = (estado = "ok", extra = {}) => lista.map((i) => ({ item: i.id, estado: extra[i.nome] ?? estado, nota: null }));
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp().slice(1) });
ok(!!r.erro && /falta 1/.test(r.erro), "tem de responder a todos os itens (falta 1)", js(r));
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: [] });
ok(!!r.erro && /faltam/.test(r.erro), "sem respostas, não verifica", js(r));
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp().map((x, n) => n === 0 ? { ...x, estado: "talvez" } : x) });
ok(!!r.erro, "só «OK», «Falta» ou «Avariado»", js(r));
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: [...resp(), { item: cofre.id, estado: "ok" }] });
ok(!!r.erro && /mudou/.test(r.erro), "um item desligado nas respostas: «a lista mudou»", js(r));
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: [...resp(), resp()[0]] });
ok(!!r.erro, "um item repetido não passa", js(r));
ok(((await limpeza.rpc("limpeza_quartos")).d ?? []).find((q) => q.id === Q1.id)?.limpeza === "sujo", "depois das recusas o quarto continua por limpar");

r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp("ok", { Sabonete: "falta", "Televisor a funcionar": "avariado" }).map((x) => x.estado === "avariado" ? { ...x, nota: "Não liga" } : x), p_nota: "Hóspede pediu mais toalhas" });
const q1 = (r.d?.quartos ?? []).find((q) => q.id === Q1.id);
ok(!r.erro && r.d?.problemas === 2, "a limpeza verifica o quarto com 2 problemas", js(r.erro ?? r.d?.problemas));
ok(q1?.limpeza === "limpo", "o quarto fica limpo mesmo com problemas", js(q1));
ok(q1?.problemas?.length === 2 && q1.problemas.some((p) => p.item === "Sabonete" && p.estado === "falta") && q1.problemas.some((p) => p.item === "Televisor a funcionar" && p.estado === "avariado"), "e fica «com problemas» na lista da limpeza", js(q1?.problemas));
ok(!!q1?.verificado_em, "com a hora da verificação", js(q1));
ok(!JSON.stringify(r.d).match(/preco|hospede|total/i), "a resposta à limpeza não traz preços nem hóspedes");
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q2.id, p_respostas: resp() });
ok(!r.erro && r.d?.problemas === 0 && (r.d.quartos.find((q) => q.id === Q2.id)?.problemas ?? [1]).length === 0, "o outro quarto: tudo OK, sem problemas", js(r.erro ?? r.d));

// --- o relatório do gerente
r = await dono.rpc("verificacoes", {});
const v1 = (r.d?.verificacoes ?? []).find((v) => v.quarto_id === Q1.id);
ok(!r.erro && !!v1 && v1.por === "Lurdes Limpeza" && v1.problemas === 2 && v1.nota === "Hóspede pediu mais toalhas", "o gerente vê a verificação de hoje: quem, problemas e nota", js(v1 ?? r));
ok(v1?.respostas?.length === lista.length && v1.respostas.find((x) => x.item === "Televisor a funcionar")?.nota === "Não liga", "com todas as respostas e a nota do item", js(v1?.respostas?.slice(0, 3)));
r = await dono.rpc("verificacoes", { p_dia: "2020-01-01" });
ok(!r.erro && r.d.verificacoes.length === 0, "outro dia sem verificações: lista vazia", js(r));
ok(!!(await rececao.rpc("verificacoes", {})).erro, "a recepção não vê o histórico das verificações");
ok(!!(await limpeza.rpc("verificacoes", {})).erro, "a limpeza não vê o relatório");

// --- problemas por resolver
r = await rececao.rpc("problemas_abertos");
const dosQ1 = (r.d?.problemas ?? []).filter((p) => p.quarto_id === Q1.id);
ok(!r.erro && dosQ1.length === 2 && r.d.quartos >= 1, "a recepção vê os 2 problemas por resolver do quarto", js(r));
ok(!!(await limpeza.rpc("problemas_abertos")).erro, "a limpeza não abre a lista dos problemas");
const sabonete = dosQ1.find((p) => p.item === "Sabonete");
const tv = dosQ1.find((p) => p.item === "Televisor a funcionar");
ok(!!(await limpeza.rpc("problema_resolver", { p_resposta: sabonete.id })).erro, "a limpeza não marca problemas como resolvidos");
ok(!!(await kianda.rpc("problema_resolver", { p_resposta: sabonete.id })).erro, "outra empresa não resolve");
r = await rececao.rpc("problema_resolver", { p_resposta: sabonete.id });
ok(!r.erro && !r.d.problemas.some((p) => p.id === sabonete.id), "a recepção resolve o sabonete", js(r));
ok(!!(await rececao.rpc("problema_resolver", { p_resposta: sabonete.id })).erro, "não se resolve duas vezes");
r = await dono.rpc("verificacoes", {});
const sab = (r.d?.verificacoes ?? []).find((v) => v.quarto_id === Q1.id)?.respostas?.find((x) => x.item === "Sabonete");
ok(!!sab?.resolvido_em && sab.resolvido_por === "Rui Recepção" && !sab.resolvido_na_verificacao, "fica quem resolveu e quando", js(sab));

// O televisor volta a avariar no dia seguinte: uma só linha por resolver, «2 vezes».
await dono.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "sujo" });
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp("ok", { "Televisor a funcionar": "avariado" }) });
ok(!r.erro && r.d.problemas === 1, "nova verificação: o televisor continua avariado", js(r.erro));
let tvs = ((await dono.rpc("problemas_abertos")).d?.problemas ?? []).filter((p) => p.quarto_id === Q1.id);
ok(tvs.length === 1 && tvs[0].vezes === 2 && tvs[0].item === "Televisor a funcionar", "uma só linha por resolver, vista 2 vezes", js(tvs));
// Depois responde «OK»: o problema resolve-se pela verificação.
await dono.rpc("limpeza_marcar", { p_quarto: Q1.id, p_estado: "sujo" });
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp() });
tvs = ((await dono.rpc("problemas_abertos")).d?.problemas ?? []).filter((p) => p.quarto_id === Q1.id);
ok(!r.erro && tvs.length === 0 && (r.d.quartos.find((q) => q.id === Q1.id)?.problemas ?? [1]).length === 0, "«OK» numa verificação seguinte resolve o televisor", js(tvs));
r = await dono.rpc("verificacoes", {});
const tvAntigo = (r.d?.verificacoes ?? []).filter((v) => v.quarto_id === Q1.id).flatMap((v) => v.respostas).filter((x) => x.item === "Televisor a funcionar" && x.estado === "avariado");
ok(tvAntigo.length === 2 && tvAntigo.every((x) => x.resolvido_na_verificacao && x.resolvido_por === "Lurdes Limpeza"), "fica que foi resolvido na verificação, por quem a fez", js(tvAntigo));
void tv;

// Um problema que o gerente resolve directamente.
await dono.rpc("limpeza_marcar", { p_quarto: Q2.id, p_estado: "sujo" });
r = await limpeza.rpc("limpeza_verificar", { p_quarto: Q2.id, p_respostas: resp("ok", { Luzes: "avariado" }) });
const luz = ((await dono.rpc("problemas_abertos")).d?.problemas ?? []).find((p) => p.quarto_id === Q2.id);
r = await dono.rpc("problema_resolver", { p_resposta: luz?.id });
ok(!r.erro && !r.d.problemas.some((p) => p.quarto_id === Q2.id), "o gerente resolve as luzes", js(r));

// --- fora de serviço, outra empresa, sem sessão, tabelas
await dono.rpc("limpeza_marcar", { p_quarto: Q2.id, p_estado: "fora_servico" });
ok(!!(await limpeza.rpc("limpeza_verificar", { p_quarto: Q2.id, p_respostas: resp() })).erro, "não se verifica um quarto fora de serviço");
await dono.rpc("limpeza_marcar", { p_quarto: Q2.id, p_estado: "limpo" });
for (const fn of ["verificacao_itens", "limpeza_quartos", "problemas_abertos", "verificacoes"]) {
  const x = await kianda.rpc(fn);
  ok(!!x.erro && !JSON.stringify(x).includes(`V${s}`), `outra empresa não lê (${fn})`, js(x));
}
ok(!!(await kianda.rpc("limpeza_verificar", { p_quarto: Q1.id, p_respostas: resp() })).erro, "outra empresa não verifica os nossos quartos");
ok(!!(await anonimo.rpc("verificacao_itens")).erro && !!(await anonimo.rpc("problemas_abertos")).erro, "sem sessão, nada");
for (const t of ["verificacao_itens", "verificacoes", "verificacao_respostas"]) {
  const x = await dono.ver(t);
  ok(!!x.erro || (x.d ?? []).length === 0, `a tabela ${t} não se lê directamente`, js(x));
}

// --- arrumação: a lista volta a como estava (o item novo fica desligado, o cofre ligado)
await dono.rpc("verificacao_item_guardar", { p_item: novo.id, p_nome: ROUPAO, p_activo: false });
await dono.rpc("verificacao_item_guardar", { p_item: cofre.id, p_nome: "Cofre", p_activo: true });
r = await dono.rpc("verificacao_itens_ordenar", { p_itens: itensGerente.map((i) => i.id) });
ok(!r.erro && r.d.filter((i) => i.activo).every((i) => i.id !== novo.id) && r.d.find((i) => i.id === cofre.id)?.activo, "arrumação: a lista volta à ordem de antes", js(r.erro));
for (const q of [Q1, Q2]) await dono.rpc("quarto_guardar", { p_quarto: q.id, p_tipo: tipo.id, p_nome: q.nome, p_activo: false });

console.log(`\na conferir na base: três avisos «verificacao» dos quartos «V${s}-1» e «V${s}-2» (hotel.avisos)`);
console.log(`${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
