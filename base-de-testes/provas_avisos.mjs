// Provas dos avisos do BOSS Hotel (notificações push): o que nasce na base e para quem. O envio ao Progressier
// não se prova aqui (na base de testes não há a função nem a chave): confere-se depois, com SQL, que cada aviso
// tem o texto, o endereço e as pessoas certas (`hotel.avisos_reclamar`).
// Uso: URL=... CHAVE=... SENHA=... node provas_avisos.mjs   (na base de testes, depois de provas_base.mjs)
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
const publico = cliente(null);
let r;

const s = Math.random().toString(36).slice(2, 6);
const pessoas = (await dono.rpc("equipa_lista")).d ?? [];
const id = (nome) => pessoas.find((p) => p.nome === nome)?.user_id;
await dono.rpc("equipa_definir", { p_user: id("Rui Recepção"), p_papel: "recepcao" });
await dono.rpc("equipa_definir", { p_user: id("Lurdes Limpeza"), p_papel: "limpeza" });
const produto = ((await dono.rpc("produtos_boss")).d ?? []).find((p) => p.nome === "Alojamento · Quarto Duplo").product_id;
r = await dono.rpc("tipo_guardar", { p_tipo: null, p_product: produto, p_nome: `Aviso ${s}`, p_capacidade: 2 });
const tipo = (r.d ?? []).find((t) => t.nome === `Aviso ${s}`);
r = await dono.rpc("quarto_guardar", { p_quarto: null, p_tipo: tipo.id, p_nome: `A${s}` });
const quarto = (r.d ?? []).find((q) => q.nome === `A${s}`);

ok(!!(await rececao.ver("avisos")).erro || ((await rececao.ver("avisos")).d ?? []).length === 0, "a tabela dos avisos não se lê directamente");
ok(!!(await dono.rpc("avisos_reclamar", {})).erro && !!(await publico.rpc("avisos_reclamar", {})).erro, "só o servidor reserva os avisos");

// Pedido online → aviso para a recepção
await dono.rpc("definicoes_guardar", { p: { reservas_online: true, codigo_publico: `aviso-${s}` } });
const hoje = (await rececao.rpc("mapa", { p_de: "2027-01-01", p_dias: 1 })).d?.hoje;
const dia = (n) => new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
r = await publico.rpc("publico_reservar", { p: { codigo: `aviso-${s}`, tipo_id: tipo.id, entrada: dia(40), saida: dia(42), adultos: 2, nome: `Ivo ${s}`, telefone: `92${Math.floor(1000000 + Math.random() * 8999999)}`, email: `ivo.${s}@exemplo.teste` } });
ok(!r.erro && r.d?.estado === "pendente", "chega um pedido online", js(r));
await dono.rpc("definicoes_guardar", { p: { reservas_online: false } });

// Check-in e check-out → quarto por limpar → aviso para a limpeza
const B = (await rececao.rpc("reserva_guardar", { p: { tipo_id: tipo.id, quarto_id: quarto.id, entrada: hoje, saida: dia(1), adultos: 1, nome: `Bia ${s}`, telefone: "923 000 999" } })).d;
await rececao.rpc("checkin", { p_reserva: B.id, p: { documento_tipo: "bi", documento: "123", nacionalidade: "Angolana", mesmo_por_limpar: true } });
r = await rececao.rpc("checkout", { p_reserva: B.id, p: { forma: "numerario" } });
ok(!r.erro, "check-out (o quarto fica por limpar)", js(r.erro));

console.log(`\na conferir na base: aviso de pedido online de «Ivo ${s}» e de quarto «A${s}» por limpar`);
console.log(`${passou} provas passaram, ${falhou} falharam.`);
process.exit(falhou ? 1 : 0);
