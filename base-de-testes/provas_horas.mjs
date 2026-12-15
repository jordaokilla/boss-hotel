// Provas do aluguer de quartos por horas do BOSS Hotel (migração 20270401090000_hotel_horas.sql do appbossao).
// Opção do hotel, preço por hora do tipo, alugar agora, quarto ocupado, choque com uma reserva por noites, prolongar,
// conta e saída com Factura-Recibo, painel e mapa, papéis e outra empresa. Os avisos (três por fim, uma vez cada)
// conferem-se depois na base com provas_horas_avisos.sql: o fim deixa aqui os números das estadias.
// Uso: URL=... CHAVE=... SENHA=... node provas_horas.mjs   (na base de testes, depois de provas_base.mjs)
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
const semAcesso = cliente(await entrar("semacesso@hotel.teste"));
const outraEmpresa = cliente(await entrar("dono@kianda.teste"));
const publico = cliente(null);
let r;

// --- preparação: um tipo (o preço da noite é o do Duplo) e três quartos só desta prova
const s = Math.random().toString(36).slice(2, 6);
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const produto = ((await dono.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo").product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Horas ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Horas ${s}`);
for (const n of [1, 2, 3]) r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `H${s}-${n}` });
const [Q1, Q2, Q3] = [1, 2, 3].map((n) => (r.d ?? []).find((q) => q.nome === `H${s}-${n}`));
ok(!!tipo && !!Q3, "preparação: tipo e três quartos", js(r));
const horaEntradaAntes = (await dono.rpc("eu")).d?.hotel?.hora_entrada ?? "14:00";
const hoje = (await rececao.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const dia = (n) => new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const alugar = (cli, campos) => cli.rpc("horas_alugar", { p: { quarto_id: Q1.id, horas: 2, nome: `Hóspede ${s}`, telefone: "923 400 100", ...campos } });

// --- a opção e o preço por hora são do gerente
await dono.rpc("definicoes_guardar", { p: { aluguer_horas: false } });
ok(!!(await rececao.rpc("definicoes_guardar", { p: { aluguer_horas: true } })).erro, "a recepção não liga o aluguer por horas");
ok((await rececao.rpc("eu")).d?.hotel?.aluguer_horas === false, "a opção está desligada");
r = await dono.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: 5700, p_horas_minimas: 2 });
ok(!r.erro && r.d?.find((t) => t.id === tipo.id)?.preco_hora === 5700 && r.d?.find((t) => t.id === tipo.id)?.horas_minimas === 2, "o gerente põe 5 700 Kz por hora, mínimo de 2 horas", js(r));
ok(!!(await rececao.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: 1, p_horas_minimas: 1 })).erro, "a recepção não muda o preço por hora");
ok(!!(await dono.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: -5, p_horas_minimas: 1 })).erro, "preço por hora negativo é recusado");
ok(!!(await dono.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: 5700, p_horas_minimas: 13 })).erro, "mínimo acima de 12 horas é recusado");
ok((await limpeza.rpc("tipos")).d?.find((t) => t.id === tipo.id)?.preco_hora == null, "a limpeza não vê o preço por hora");
r = await alugar(rececao, {});
ok(!!r.erro && /não aluga quartos por horas/.test(r.erro), "com a opção desligada, não se aluga por horas", js(r));
ok(((await rececao.rpc("horas_quartos")).d ?? []).length === 0, "com a opção desligada, não há quartos para alugar por horas");

r = await dono.rpc("definicoes_guardar", { p: { aluguer_horas: true } });
ok(!r.erro && r.d?.hotel?.aluguer_horas === true, "o gerente liga «Permitir aluguer por horas»", js(r));
r = await rececao.rpc("horas_quartos");
ok((r.d ?? []).some((q) => q.id === Q1.id && q.preco_hora === 5700), "a recepção vê os quartos que pode alugar, com o preço por hora", js(r));

// --- regras do aluguer
ok(/Escolha de 2 a 24/.test((await alugar(rececao, { horas: 1 })).erro ?? ""), "menos horas do que o mínimo é recusado");
ok(!!(await alugar(rececao, { horas: 25 })).erro, "mais de 24 horas é recusado");
ok(!!(await alugar(rececao, { nome: "" })).erro, "o hóspede precisa de nome");
ok(!!(await alugar(rececao, { telefone: "" })).erro, "o hóspede precisa de telefone ou email");
ok(!!(await alugar(rececao, { adultos: 3 })).erro, "mais pessoas do que a capacidade é recusado");
ok(!!(await alugar(limpeza, {})).erro, "a limpeza não aluga quartos");
ok(!!(await alugar(semAcesso, {})).erro, "quem não tem papel no hotel não aluga quartos");
ok(!!(await alugar(publico, {})).erro, "sem sessão não se aluga nada");
ok(!!(await alugar(outraEmpresa, {})).erro, "outra empresa não aluga um quarto deste hotel");

r = await alugar(rececao, { documento_tipo: "bi", documento: "000111222LA040", nacionalidade: "Angolana" });
const X = r.d;
const duracao = X ? (Date.parse(X.fim) - Date.parse(X.inicio)) / 60000 : 0;
ok(!r.erro && X?.estado === "em_casa" && X?.por_horas === true && X?.horas === 2 && duracao === 120 && X?.quarto_id === Q1.id,
  "a recepção aluga o quarto 1 por 2 horas, a começar agora", js(r));
ok(X?.total === 11400 && X?.preco_hora === 5700 && X?.noites === null, "o total é 2 × 5 700 = 11 400 Kz", js(X));
const linha = (X?.linhas ?? [])[0];
ok(linha?.quantidade === 1 && /^Alojamento por horas .* 2 horas \(/.test(linha?.descricao ?? "") && linha?.total === 11400,
  "a conta tem uma linha «Alojamento por horas … 2 horas» de 11 400 Kz certos", js(linha));
ok(/ocupado/.test((await alugar(rececao, { nome: `Outro ${s}` })).erro ?? ""), "o mesmo quarto não se aluga outra vez enquanto está ocupado");
ok(!((await rececao.rpc("horas_quartos")).d ?? []).some((q) => q.id === Q1.id), "o quarto ocupado sai da lista dos que se alugam");
ok(!!(await outraEmpresa.rpc("conta", { p_reserva: X?.id })).erro, "outra empresa não vê a conta desta estadia");
ok((await rececao.ver("reservas")).erro || ((await rececao.ver("reservas")).d ?? []).length === 0, "as reservas não se lêem directamente");

// --- choque com uma reserva por noites no mesmo quarto (a hora de entrada passa para as 00:00: a noite de hoje começa já)
r = await rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, quarto_id: Q2.id, entrada: hoje, saida: dia(1), adultos: 1, nome: `Noite ${s}`, telefone: "923 400 200" } });
const N = r.d;
ok(!r.erro && N?.estado === "confirmada", "uma reserva por noites para hoje no quarto 2", js(r));
await dono.rpc("definicoes_guardar", { p: { hora_entrada: "00:00" } });
r = await alugar(rececao, { quarto_id: Q2.id, nome: `Choque ${s}` });
ok(!!r.erro && /ocupado de/.test(r.erro), "não se aluga por horas um quarto com uma reserva por noites à mesma hora", js(r));
await dono.rpc("definicoes_guardar", { p: { hora_entrada: horaEntradaAntes } });
// Ao contrário: com a noite a começar às 00:00, também não se marca uma noite de hoje no quarto 1, que está alugado.
await dono.rpc("definicoes_guardar", { p: { hora_entrada: "00:00" } });
const choqueNoite = await rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, quarto_id: Q1.id, entrada: hoje, saida: dia(1), adultos: 1, nome: `Noite3 ${s}`, telefone: "923 400 400" } });
await dono.rpc("definicoes_guardar", { p: { hora_entrada: horaEntradaAntes } });
ok(!!choqueNoite.erro && /ocupado de/.test(choqueNoite.erro), "nem se marca uma noite no quarto 1 por cima do aluguer por horas", js(choqueNoite));
if (choqueNoite.d?.id) await rececao.rpc("reserva_cancelar", { p_reserva: choqueNoite.d.id });
await rececao.rpc("reserva_cancelar", { p_reserva: N?.id });
// Uma noite noutro dia no quarto 1 não choca.
r = await rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, quarto_id: Q1.id, entrada: dia(5), saida: dia(6), adultos: 1, nome: `Futuro ${s}`, telefone: "923 400 600" } });
ok(!r.erro, "uma noite noutro dia no mesmo quarto marca-se sem problema", js(r));
if (r.d?.id) await rececao.rpc("reserva_cancelar", { p_reserva: r.d.id });

// --- painel e mapa
r = await rececao.rpc("painel");
const noPainel = (r.d?.por_horas ?? []).find((x) => x.id === X?.id);
ok(r.d?.aluguer_horas === true && noPainel?.relogio === "a_decorrer" && noPainel?.minutos >= 115 && noPainel?.quarto === Q1.nome,
  "o painel mostra o quarto alugado por horas, com o tempo que falta", js(noPainel));
ok(!(r.d?.saidas ?? []).some((x) => x.id === X?.id) && !(r.d?.chegadas ?? []).some((x) => x.id === X?.id), "o aluguer por horas não aparece nas chegadas nem nas saídas das noites");
r = await rececao.rpc("mapa", { p_de: hoje, p_dias: 3 });
const noMapa = (r.d?.reservas ?? []).find((x) => x.id === X?.id);
ok(noMapa?.por_horas === true && noMapa?.relogio === "a_decorrer" && !!noMapa?.fim, "o mapa mostra o aluguer por horas com o fim", js(noMapa));
ok(!!(await limpeza.rpc("painel")).erro, "a limpeza não vê o painel");
ok((await limpeza.rpc("limpeza_lista")).d?.find((q) => q.id === Q1.id)?.ocupado === true, "a limpeza vê o quarto 1 ocupado");

// --- prolongar
ok(!!(await rececao.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 0 })).erro, "prolongar 0 horas é recusado");
ok(!!(await rececao.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 23 })).erro, "passar das 24 horas é recusado");
ok(!!(await limpeza.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 1 })).erro, "a limpeza não prolonga");
ok(!!(await outraEmpresa.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 1 })).erro, "outra empresa não prolonga");
ok(/por horas/.test((await rececao.rpc("estadia_saida", { p_reserva: X?.id, p_saida: dia(2) })).erro ?? ""), "a data de saída de um aluguer por horas não se muda (prolonga-se)");
r = await rececao.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 1 });
ok(!r.erro && r.d?.horas === 3 && Date.parse(r.d?.fim) === Date.parse(X?.fim) + 3600000 && r.d?.total === 17100,
  "prolonga 1 hora: 3 horas, o fim passa 1 hora e o total 17 100 Kz", js(r));
const Xfim = r.d?.fim;

// --- um segundo aluguer, que fica em casa (para os avisos)
r = await alugar(rececao, { quarto_id: Q3.id, horas: 4, nome: `Fica ${s}`, telefone: "923 400 500" });
const Y = r.d;
ok(!r.erro && Y?.horas === 4, "outro aluguer: quarto 3 por 4 horas", js(r));

// --- saída
r = await rececao.rpc("checkout", { p_reserva: X?.id, p: { forma: "numerario" } });
ok(!r.erro && r.d?.estado === "saiu" && r.d?.resultado?.tipo === "FR" && r.d?.resultado?.total === 17100,
  "a saída emite a Factura-Recibo das 3 horas (17 100 Kz)", js(r.erro ?? r.d?.resultado));
const factura = r.d?.resultado?.factura;
ok((await limpeza.rpc("limpeza_lista")).d?.find((q) => q.id === Q1.id)?.limpeza === "sujo", "depois da saída, o quarto 1 fica por limpar");
ok(!!(await rececao.rpc("horas_prolongar", { p_reserva: X?.id, p_horas: 1 })).erro, "depois da saída já não se prolonga");
ok(!((await rececao.rpc("painel")).d?.por_horas ?? []).some((x) => x.id === X?.id), "depois da saída, o aluguer sai do painel");
r = await alugar(rececao, { quarto_id: Q1.id, nome: `Depois ${s}` });
ok(!!r.erro && /por limpar/.test(r.erro), "o quarto por limpar pede confirmação antes de se alugar outra vez", js(r));
r = await alugar(rececao, { quarto_id: Q1.id, nome: `Depois ${s}`, mesmo_por_limpar: true });
ok(!r.erro && r.d?.estado === "em_casa", "com a confirmação, aluga-se outra vez", js(r));
const Z = r.d;
await rececao.rpc("checkout", { p_reserva: Z?.id, p: { forma: "multicaixa" } });

// --- um tipo sem preço por hora deixa de se alugar
await dono.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: null, p_horas_minimas: 1 });
ok(!((await rececao.rpc("horas_quartos")).d ?? []).some((q) => q.tipo_id === tipo.id), "sem preço por hora, os quartos do tipo saem da lista");
ok(/não se alugam por horas/.test((await alugar(rececao, { quarto_id: Q2.id, nome: `Sem ${s}` })).erro ?? ""), "e não se alugam por horas");
await dono.rpc("tipo_horas", { p_tipo: tipo.id, p_preco_hora: 5700, p_horas_minimas: 2 });

console.log(`\na conferir na base (provas_horas_avisos.sql): estadias n.º ${X?.numero} (saiu; fim ${Xfim}), n.º ${Y?.numero} (em casa, ${Y?.id}), n.º ${Z?.numero}; factura ${factura}`);
console.log(`${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
