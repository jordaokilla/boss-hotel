// Provas das reservas, do mapa e da reserva online do BOSS Hotel, feitas pela API como a aplicação e o website.
// Uso: URL=https://<projecto>.supabase.co CHAVE=<chave publicável> SENHA=<senha dos utilizadores de teste> node provas_reservas.mjs
// Corre contra a base de testes depois de provas_base.mjs. Pode repetir-se: cria um tipo de quarto e dois quartos
// só seus e usa datas afastadas escolhidas ao acaso. Nunca contra a base do BOSS.
const URL = process.env.URL, CHAVE = process.env.CHAVE, SENHA = process.env.SENHA;
if (!URL || !CHAVE || !SENHA) { console.error("Faltam URL, CHAVE ou SENHA."); process.exit(2); }

let passou = 0, falhou = 0;
const ok = (cond, nome, extra = "") => { cond ? passou++ : falhou++; console.log(`${cond ? "✓" : "✗"} ${nome}${cond ? "" : "  → " + extra}`); };
const js = (x) => JSON.stringify(x).slice(0, 240);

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
    ver: async (tabela, q = "select=*") => ler(await fetch(`${URL}/rest/v1/${tabela}?${q}`, { headers: { ...h, "Accept-Profile": "hotel" } })),
    criar: async (tabela, linhas) => ler(await fetch(`${URL}/rest/v1/${tabela}`, { method: "POST", headers: { ...h, "Content-Profile": "hotel", Prefer: "return=representation" }, body: JSON.stringify(linhas) })),
  };
}

const dono = cliente(await entrar("dono@hotel.teste"));
const rececao = cliente(await entrar("rececao@hotel.teste"));
const limpeza = cliente(await entrar("limpeza@hotel.teste"));
const kianda = cliente(await entrar("dono@kianda.teste"));
const publico = cliente(null);
let r;

// --- preparação: papéis, um tipo de quarto com dois quartos só desta prova
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const s = Math.random().toString(36).slice(2, 6);
const produto = ((await dono.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo").product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Prova ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Prova ${s}`);
await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `P${s}-1` });
r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `P${s}-2` });
const [Q1, Q2] = ["1", "2"].map((n) => (r.d ?? []).find((q) => q.nome === `P${s}-${n}`));
ok(!!tipo && !!Q1 && !!Q2, "preparação: tipo de quarto e dois quartos", js(r));

const dia = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const base = 120 + Math.floor(Math.random() * 200); // entre 4 e 11 meses à frente
const E = dia(base), S = dia(base + 3); // 3 noites
const marcar = (quem, campos) => quem.rpc("reserva_guardar", { p: { tipo_id: tipo.id, entrada: E, saida: S, adultos: 2, telefone: "923 000 111", origem: "telefone", ...campos } });

// --- quem pode
ok(!!(await publico.rpc("reservas", { p_de: E, p_ate: S })).erro, "sem login, as reservas não se lêem");
for (const [fn, args] of [["reservas", { p_de: E, p_ate: S }], ["mapa", { p_de: E }], ["disponibilidade", { p_entrada: E, p_saida: S }], ["pedidos_online", {}]]) {
  ok(!!(await limpeza.rpc(fn, args)).erro, `a limpeza não vê ${fn} (nem preços nem hóspedes)`);
}
for (const [fn, args] of [["_livres", { p_hotel: tipo.id, p_tipo: tipo.id, p_entrada: E, p_saida: S }], ["_trancar", { p_hotel: tipo.id }], ["mensagens_reclamar", {}]]) {
  ok(!!(await publico.rpc(fn, args)).erro && !!(await dono.rpc(fn, args)).erro, `as funções internas não se chamam de fora (${fn})`);
}
for (const t of ["reservas", "hospedes", "mensagens"]) {
  r = await dono.ver(t);
  ok(!!r.erro || (r.d ?? []).length === 0, `a tabela ${t} não se lê directamente`, js(r));
}
ok(!!(await dono.criar("reservas", [{ tipo_id: tipo.id, entrada: E, saida: S }])).erro, "a tabela das reservas não se escreve directamente");
ok(!!(await kianda.rpc("reservas", { p_de: E, p_ate: S })).erro, "outra empresa (sem hotel) não vê as reservas");

// --- disponibilidade e regras
r = await rececao.rpc("disponibilidade", { p_entrada: E, p_saida: S });
const d0 = (r.d ?? []).find((t) => t.tipo_id === tipo.id);
ok(d0?.livres === 2 && d0?.noites === 3 && d0?.total === 135000 && d0?.quartos_livres?.length === 2, "disponibilidade: 2 livres, 3 noites, 135 000 Kz", js(d0));
ok(!!(await marcar(rececao, { nome: "Teste", adultos: 3 })).erro, "mais pessoas do que a capacidade é recusado");
ok(!!(await marcar(rececao, { nome: "Teste", entrada: dia(-2), saida: dia(1) })).erro, "entrada antes de hoje é recusada");
ok(!!(await marcar(rececao, { nome: "Teste", saida: E })).erro, "saída igual à entrada é recusada");
ok(!!(await marcar(rececao, { nome: "Teste", saida: dia(base + 91) })).erro, "mais de 90 noites é recusado");
ok(!!(await marcar(rececao, { nome: "" })).erro, "o hóspede precisa de nome");
ok(!!(await marcar(rececao, { nome: "Teste", telefone: "" })).erro, "o hóspede precisa de telefone ou email");

r = await marcar(rececao, { nome: `Ana ${s}` });
const A = r.d;
ok(!r.erro && A?.estado === "confirmada" && A?.total === 135000 && A?.quarto_id === null, "a recepção marca a reserva A (sem quarto)", js(r));
r = await marcar(rececao, { nome: `Bruno ${s}`, telefone: "923 000 222" });
const B = r.d;
ok(!r.erro && B?.numero > A?.numero, "marca a reserva B; os números sobem", js(r));
r = await marcar(rececao, { nome: `Carla ${s}`, telefone: "923 000 333" });
ok(!!r.erro && /Não há quartos/.test(r.erro), "terceira reserva do mesmo tipo nas mesmas noites é recusada (só há 2 quartos)", js(r));
r = await marcar(rececao, { nome: `Carla ${s}`, telefone: "923 000 333", entrada: dia(base + 2), saida: dia(base + 4) });
ok(!!r.erro, "também é recusada se só uma noite se cruzar", js(r));
r = await marcar(rececao, { nome: `Carla ${s}`, telefone: "923 000 333", entrada: S, saida: dia(base + 5) });
const C = r.d;
ok(!r.erro, "no dia da saída já se pode entrar (a noite da saída é livre)", js(r));

// --- quartos
r = await rececao.rpc("reserva_quarto", { p_reserva: A.id, p_quarto: Q1.id });
ok(!r.erro && r.d?.quarto === Q1.nome, "a recepção põe a Ana no quarto 1", js(r));
r = await rececao.rpc("reserva_quarto", { p_reserva: B.id, p_quarto: Q1.id });
ok(!!r.erro && /já está reservado/.test(r.erro), "a base recusa o mesmo quarto em noites sobrepostas", js(r));
r = await rececao.rpc("reserva_quarto", { p_reserva: B.id, p_quarto: Q2.id });
ok(!r.erro && r.d?.quarto === Q2.nome, "o Bruno fica no quarto 2", js(r));
r = await rececao.rpc("reserva_quarto", { p_reserva: C.id, p_quarto: Q1.id });
ok(!r.erro, "a Carla pode ficar no quarto 1 a partir do dia em que a Ana sai", js(r));
r = await rececao.rpc("reserva_guardar", { p: { reserva: C.id, hospede_id: C.hospede.id, tipo_id: tipo.id, quarto_id: Q1.id, entrada: dia(base + 2), saida: dia(base + 5), adultos: 2 } });
ok(!!r.erro, "mudar as datas da Carla para cima da Ana no mesmo quarto é recusado", js(r));
r = await rececao.rpc("reserva_guardar", { p: { reserva: A.id, hospede_id: A.hospede.id, tipo_id: tipo.id, quarto_id: Q1.id, entrada: E, saida: S, adultos: 1, nota: "Chega tarde" } });
ok(!r.erro && r.d?.nota === "Chega tarde" && r.d?.adultos === 1 && r.d?.preco_noite === 45000, "mudar a nota e as pessoas mantém o preço da noite", js(r));
r = await dono.rpc("quarto_guardar", { p_quarto: Q1.id, p_tipo: tipo.id, p_nome: Q1.nome, p_activo: false });
ok(!!r.erro && /reservas ou hóspedes/.test(r.erro), "não se desliga um quarto com reservas por vir", js(r));

// --- mapa
r = await rececao.rpc("mapa", { p_de: E, p_dias: 7 });
const noMapa = (r.d?.reservas ?? []).filter((x) => [A.id, B.id, C.id].includes(x.id));
const livresTipo = (r.d?.livres_por_dia ?? []).find((t) => t.tipo_id === tipo.id)?.dias;
ok(!r.erro && noMapa.length === 3 && r.d.quartos.some((q) => q.id === Q1.id), "o mapa mostra os quartos e as três reservas", js(r.d?.reservas?.length));
ok(JSON.stringify(livresTipo?.slice(0, 5)) === JSON.stringify([0, 0, 0, 1, 1]), "o mapa conta os livres por dia (0,0,0 e depois 1)", js(livresTipo));
ok(!!(await rececao.rpc("mapa", { p_de: E, p_dias: 100 })).erro, "o mapa vai até 62 dias");

// --- cancelar liberta o lugar
r = await rececao.rpc("reserva_cancelar", { p_reserva: B.id, p_motivo: "Desistiu" });
ok(!r.erro && r.d?.estado === "cancelada", "a recepção cancela a reserva do Bruno", js(r));
r = await marcar(rececao, { nome: `Dina ${s}`, telefone: "923 000 444" });
const D = r.d;
ok(!r.erro, "com o cancelamento, volta a haver lugar", js(r));
ok(!!(await rececao.rpc("reserva_cancelar", { p_reserva: B.id })).erro, "uma reserva cancelada não se cancela outra vez");
r = await rececao.rpc("reservas", { p_de: E, p_ate: S, p_texto: `Ana ${s}` });
ok((r.d ?? []).length === 1 && r.d[0].id === A.id, "procura por nome do hóspede", js(r));
r = await rececao.rpc("hospedes_procurar", { p_texto: "000 111" });
ok((r.d ?? []).some((h) => h.nome === `Ana ${s}`), "procura de hóspede pelo telefone", js(r));

// --- reserva online
const codigo = `prova-${s}`;
ok((await publico.rpc("publico_hotel", { p_codigo: codigo })).d === null, "antes de ligar a reserva online, a página não mostra nada");
r = await dono.rpc("definicoes_guardar", { p: { codigo_publico: codigo, reservas_online: true, email_reservas: "reservas@kalandula.teste", telefone: "923 100 100" } });
ok(!r.erro && r.d?.hotel?.reservas_online, "o gerente liga a reserva online", js(r));
r = await publico.rpc("publico_hotel", { p_codigo: codigo.toUpperCase() });
const tPub = (r.d?.tipos ?? []).find((t) => t.id === tipo.id);
ok(!r.erro && r.d?.nome === "Hotel Kalandula" && tPub?.preco_noite === 45000, "a página pública mostra o hotel e o tipo com o preço", js(r));
ok(!JSON.stringify(r.d).includes(Q1.nome) && !JSON.stringify(r.d).includes(`Ana ${s}`), "a página pública não mostra quartos nem hóspedes");

const E2 = dia(base + 10), S2 = dia(base + 12);
r = await publico.rpc("publico_disponibilidade", { p_codigo: codigo, p_entrada: E2, p_saida: S2, p_adultos: 2 });
const dPub = (r.d?.tipos ?? []).find((t) => t.id === tipo.id);
ok(!r.erro && dPub?.disponivel === true && dPub?.total === 90000 && !("livres" in (dPub ?? {})), "disponibilidade pública: sim ou não e o total, sem quantos", js(dPub));
r = await publico.rpc("publico_disponibilidade", { p_codigo: codigo, p_entrada: E, p_saida: S, p_adultos: 2 });
ok((r.d?.tipos ?? []).find((t) => t.id === tipo.id)?.disponivel === false, "nas datas cheias o tipo aparece indisponível", js(r));
ok(!!(await publico.rpc("publico_disponibilidade", { p_codigo: codigo, p_entrada: E2, p_saida: dia(base + 50) })).erro, "online, mais de 30 noites é recusado");

const tel = `92${Math.floor(1000000 + Math.random() * 8999999)}`, email = `hospede.${s}@exemplo.teste`;
const pedir = (campos) => publico.rpc("publico_reservar", { p: { codigo, tipo_id: tipo.id, entrada: E2, saida: S2, adultos: 2, nome: `Eva ${s}`, telefone: tel, email, ...campos } });
ok(!!(await pedir({ email: "sem-arroba" })).erro, "online, o email tem de ser válido");
ok(!!(await pedir({ telefone: "123" })).erro, "online, o telefone tem de ter 9 algarismos");
ok(!!(await pedir({ adultos: 5 })).erro, "online, não passa da capacidade");
ok(!!(await pedir({ entrada: E, saida: S })).erro, "online, nas datas cheias o pedido é recusado logo");
r = await pedir({ nota: "Chegamos às 22h" });
ok(!r.erro && r.d?.estado === "pendente" && r.d?.total === 90000, "o pedido online fica por confirmar", js(r));
const numeroEva = r.d?.numero;
r = await pedir({ entrada: dia(base + 20), saida: dia(base + 21) });
const numeroEva2 = r.d?.numero;
ok(!r.erro, "a mesma pessoa pode ter um segundo pedido", js(r));
r = await pedir({ entrada: dia(base + 30), saida: dia(base + 31) });
ok(!!r.erro && /pedidos à espera/.test(r.erro), "o terceiro pedido pendente da mesma pessoa é recusado", js(r));

r = await rececao.rpc("pedidos_online");
const eva = (r.d ?? []).find((x) => x.numero === numeroEva), eva2 = (r.d ?? []).find((x) => x.numero === numeroEva2);
ok(!!eva && eva.origem === "online" && eva.nota === "Chegamos às 22h" && eva.livres === 2, "a recepção vê os pedidos online com os lugares livres", js(eva));
r = await rececao.rpc("disponibilidade", { p_entrada: E2, p_saida: S2 });
ok((r.d ?? []).find((t) => t.tipo_id === tipo.id)?.livres === 2, "um pedido pendente não ocupa lugar");

// Enche o tipo nessas datas e tenta confirmar: a base volta a verificar.
const F1 = (await marcar(rececao, { nome: `Fábio ${s}`, entrada: E2, saida: S2 })).d;
const F2 = (await marcar(rececao, { nome: `Fátima ${s}`, entrada: E2, saida: S2 })).d;
r = await rececao.rpc("reserva_confirmar", { p_reserva: eva.id });
ok(!!r.erro && /Não há quartos/.test(r.erro), "sem lugar, o pedido online não se confirma", js(r));
await rececao.rpc("reserva_cancelar", { p_reserva: F2.id });
r = await rececao.rpc("reserva_confirmar", { p_reserva: eva.id, p_quarto: Q2.id });
ok(!r.erro && r.d?.estado === "confirmada" && r.d?.quarto === Q2.nome, "com lugar, a recepção confirma e escolhe o quarto", js(r));
ok(!!(await rececao.rpc("reserva_confirmar", { p_reserva: eva.id })).erro, "um pedido já confirmado não se confirma outra vez");
r = await rececao.rpc("reserva_recusar", { p_reserva: eva2.id, p_motivo: "Hotel fechado para obras" });
ok(!r.erro && r.d?.estado === "recusada", "a recepção recusa o outro pedido com motivo", js(r));
await rececao.rpc("reserva_cancelar", { p_reserva: F1.id });

// Desligar a reserva online fecha a página.
await dono.rpc("definicoes_guardar", { p: { reservas_online: false } });
ok((await publico.rpc("publico_hotel", { p_codigo: codigo })).d === null && !!(await pedir({})).erro, "reserva online desligada: a página fecha e não aceita pedidos");

// Arrumação: cancela o que esta prova marcou (os quartos e o tipo ficam, com o sufixo da prova).
for (const x of [A, C, D, eva]) await rececao.rpc("reserva_cancelar", { p_reserva: x.id });
await dono.rpc("quarto_guardar", { p_quarto: Q1.id, p_tipo: tipo.id, p_nome: Q1.nome, p_activo: false });
await dono.rpc("quarto_guardar", { p_quarto: Q2.id, p_tipo: tipo.id, p_nome: Q2.nome, p_activo: false });
await dono.rpc("tipo_guardar", { p_tipo: tipo.id, p_product: produto, p_nome: tipo.nome, p_activo: false });

console.log(`\nemails a conferir na base: reservas n.º ${numeroEva} e ${numeroEva2}`);
console.log(`${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
