// Dados do hotel de demonstração (Hotel Baía Azul, base de testes), simplificados, para simular a base no navegador.
const HOTEL = { id: "42d005f3-dd63-4af6-ac55-d24b843b4260", nome: "Hotel Baía Azul", morada: "Ilha de Luanda, Rua da Praia, 7", telefone: "+244 900 000 000", hora_saida: "12:00", hora_entrada: "14:00", aluguer_horas: true, largura_talao: 80, codigo_publico: "baia-azul", email_reservas: null, reservas_online: true };
const T = { SD: "5b0c2f4e-8a61-4c3e-9d7a-1f2e3d4c5b6a", S: "df79eaec-3678-46f2-a246-9bbdf2c42481", D: "9d519726-205d-458d-9a0c-14b5c5eda516", U: "02dfda3e-71f0-4f52-9e84-e402e75d935a" };
export const TIPOS = [
  { tipo_id: T.S, nome: "Single", capacidade: 1, ordem: 1, preco_noite: 34200 },
  { tipo_id: T.D, nome: "Duplo", capacidade: 2, ordem: 2, preco_noite: 45600 },
  { tipo_id: T.U, nome: "Suite", capacidade: 4, ordem: 3, preco_noite: 74100 },
  // Quartos partilhados: vende os quartos do Single (como o solteiro duplo do Pedras Negras).
  { tipo_id: T.SD, nome: "Single duplo", capacidade: 2, ordem: 4, preco_noite: 39900, usa_quartos_de: T.S, limite_noite: null },
];
const nomeTipo = { [T.SD]: "Single duplo", [T.S]: "Single", [T.D]: "Duplo", [T.U]: "Suite" };
// nome, tipo, limpeza, ocupado, sai_hoje, chega_hoje
const Q = [
  ["101", T.S, "limpo", 0, 0, 0], ["102", T.S, "a_limpar", 1, 0, 0], ["103", T.S, "limpo", 1, 1, 0], ["104", T.S, "limpo", 1, 1, 0], ["105", T.S, "limpo", 1, 1, 0], ["106", T.S, "sujo", 0, 0, 0],
  ["201", T.D, "limpo", 1, 1, 0], ["202", T.D, "limpo", 0, 0, 0], ["203", T.D, "limpo", 1, 1, 0], ["204", T.D, "limpo", 1, 1, 0], ["205", T.D, "sujo", 0, 0, 0], ["206", T.D, "limpo", 1, 1, 0],
  ["207", T.D, "limpo", 1, 1, 0], ["208", T.D, "sujo", 0, 0, 1], ["209", T.D, "limpo", 0, 0, 0], ["210", T.D, "limpo", 1, 1, 0],
  ["301", T.U, "limpo", 1, 1, 0], ["302", T.U, "limpo", 0, 0, 0], ["303", T.U, "limpo", 0, 0, 0], ["304", T.U, "sujo", 0, 0, 0],
];
const qid = (n) => `00000000-0000-4000-8000-000000000${n}`;
export const QUARTOS = Q.map(([nome, tipo_id]) => ({ id: qid(nome), nome, piso: `${nome[0]}.º`, tipo_id }));
export const quartoPorNome = (n) => QUARTOS.find((q) => q.nome === n);

export function dia(hoje, n) { return new Date(Date.parse(hoje + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }

export function fixtures(hoje, papel = "recepcao") {
  const agora = new Date().toISOString();
  const nome = papel === "limpeza" ? "Rosa Sebastião" : "Nelson Costa";
  const user_id = papel === "limpeza" ? "266be993-e849-42bc-ad66-d6c6b5d2dc10" : "92c86284-f41a-472b-8e5b-9c4a3203f9a4";
  const eu = { casa: null, nome, casas: [], hotel: HOTEL, papel, activo: true, modulo: "activo", empresa: "Hotel Baía Azul (Demonstração de teste)", user_id, bloqueio: null, sem_casa: false, company_id: "0bdbbb25-1aa2-4d6e-a2a2-7c567f3241b8", demonstracao: true, gere_empresa: false, preso_a_casas: false, ja_configurado: true, hotel_da_empresa: true };
  const limpeza_quartos = Q.map(([n, tipo, limpeza, ocupado, sai, chega]) => ({ id: qid(n), nome: n, piso: `${n[0]}.º`, tipo: nomeTipo[tipo], limpeza, ocupado: !!ocupado, sai_hoje: !!sai, chega_hoje: !!chega, problemas: [], limpeza_em: dia(hoje, -1) + "T13:32:23Z", verificado_em: null }));
  const ordem = { sujo: 0, a_limpar: 1, limpo: 2 };
  limpeza_quartos.sort((a, b) => ordem[a.limpeza] - ordem[b.limpeza] || a.nome.localeCompare(b.nome));
  const hosp = (nome, tel) => ({ id: crypto.randomUUID(), nome, email: null, telefone: tel });
  const reservas = [
    { id: "r-6875", numero: 6875, estado: "confirmada", origem: "email", tipo: "Duplo", tipo_id: T.D, quarto: "208", quarto_id: qid("208"), entrada: hoje, saida: dia(hoje, 3), noites: 3, adultos: 2, criancas: 0, total: 136800, preco_noite: 45600, hospede: hosp("Grace Mendes", "+244 930 700 800") },
    { id: "r-6876", numero: 6876, estado: "confirmada", origem: "telefone", tipo: "Single", tipo_id: T.S, quarto: "105", quarto_id: qid("105"), entrada: dia(hoje, 1), saida: dia(hoje, 2), noites: 1, adultos: 1, criancas: 0, total: 34200, preco_noite: 34200, hospede: hosp("Hélder Cardoso", "+244 932 900 100") },
    { id: "r-6877", numero: 6877, estado: "confirmada", origem: "online", tipo: "Suite", tipo_id: T.U, quarto: "303", quarto_id: qid("303"), entrada: dia(hoje, 5), saida: dia(hoje, 8), noites: 3, adultos: 3, criancas: 0, total: 222300, preco_noite: 74100, hospede: hosp("Isabel Ventura", "+244 933 200 300") },
    { id: "r-6878", numero: 6878, estado: "confirmada", origem: "online", tipo: "Duplo", tipo_id: T.D, quarto: "209", quarto_id: qid("209"), entrada: dia(hoje, 7), saida: dia(hoje, 11), noites: 4, adultos: 2, criancas: 0, total: 182400, preco_noite: 45600, hospede: hosp("Kevin Brown", "+1 202 555 0147") },
  ].map((r) => ({ fim: null, nota: null, horas: null, inicio: null, motivo: null, por_horas: false, preco_hora: null, dados_online: null, criado_em: agora, confirmado_em: agora, ...r }));
  // As estadias em casa ocupam os quartos ocupados até amanhã ou depois.
  const emCasa = Q.filter((q) => q[3]).map(([n, tipo, , , sai]) => ({ id: `e-${n}`, quarto_id: qid(n), tipo_id: tipo, entrada: dia(hoje, -3), saida: sai ? hoje : dia(hoje, 2) }));
  const copia_reservas = { hoje, ate: dia(hoje, 120), gerado_em: agora, aparelho: null, tipos: TIPOS, quartos: QUARTOS, reservas: [...emCasa.filter((e) => e.saida > hoje), ...reservas.map((r) => ({ id: r.id, quarto_id: r.quarto_id, tipo_id: r.tipo_id, entrada: r.entrada, saida: r.saida }))] };
  const painel = {
    dia: hoje, hoje, fecho: null, em_casa: 11, quartos: 20, ocupacao: 55, por_limpar: 5, fora_servico: 0, aluguer_horas: true, pedidos_online: 2, por_horas: [], por_horas_marcados: [],
    dinheiro: { a_credito: 0, devolvido: 0, facturado: 0, numerario: 0, multicaixa: 0, transferencia: 0 },
    chegadas: [{ id: "r-6875", tipo: "Duplo", saida: dia(hoje, 3), caucao: 0, numero: 6875, origem: "email", quarto: "208", hospede: "Grace Mendes", pessoas: 2, telefone: "+244 930 700 800" }],
    saidas: [
      { id: "s-6867", tipo: "Duplo", saida: hoje, numero: 6867, quarto: "207", hospede: "Pedro Cassoma", atrasada: false },
      { id: "s-6862", tipo: "Suite", saida: hoje, numero: 6862, quarto: "301", hospede: "Sophie Martin", atrasada: false },
    ],
  };
  const saldos_por_pagar = { hoje, total: 728900, saldos: [
    { id: "s-6867", fim: null, tipo: "Duplo", saida: hoje, total: 364800, caucao: 0, noites: 8, numero: 6867, quarto: "207", hospede: "Pedro Cassoma", atrasada: false, sai_hoje: true, telefone: "+244 931 909 112", por_horas: false, por_pagar: 364800 },
    { id: "s-6862", fim: null, tipo: "Suite", saida: hoje, total: 364100, caucao: 0, noites: 5, numero: 6862, quarto: "301", hospede: "Sophie Martin", atrasada: false, sai_hoje: true, telefone: "+33 6 12 34 56 78", por_horas: false, por_pagar: 364100 },
  ] };
  const verificacao_itens = ["Toalhas de banho", "Toalhas de rosto", "Lençóis e fronhas", "Sabonete", "Champô", "Papel higiénico", "Televisor a funcionar", "Comando da televisão", "Ar condicionado a funcionar", "Luzes", "Chuveiro e água quente", "Minibar (se houver)", "Cofre", "Cartão ou indicação do Wi-Fi"].map((nome, i) => ({ id: `item-${i + 1}`, nome, ordem: i + 1, activo: true }));
  const livres = (de, ate, tipo) => QUARTOS.filter((q) => q.tipo_id === tipo && !copia_reservas.reservas.some((r) => r.quarto_id === q.id && r.entrada < ate && r.saida > de));
  const disponibilidade = (de, ate) => TIPOS.map((t) => { const l = livres(de, ate, t.tipo_id); const noites = Math.max(1, Math.round((Date.parse(ate) - Date.parse(de)) / 86400000)); return { ...t, livres: l.length, noites, total: noites * t.preco_noite, quartos_livres: l.map(({ id, nome, piso }) => ({ id, nome, piso })) }; });
  const mapa = { de: hoje, ate: dia(hoje, 14), hoje, agora, aluguer_horas: true,
    quartos: Q.map(([n, tipo, limpeza]) => ({ id: qid(n), nome: n, piso: `${n[0]}.º`, tipo: nomeTipo[tipo], limpeza, tipo_id: tipo })),
    reservas: [...emCasa.map((e, i) => ({ ...e, fim: null, horas: null, estado: "em_casa", inicio: null, numero: 6800 + i, hospede: ["Joana Mbala", "Pedro Cassoma", "Rita Kalunga", "Edson Manuel", "Paulo Miranda", "Luísa Neto", "Manuel Kiala", "Carlos Domingos", "João Silva", "Sophie Martin", "Prova Ecrã"][i] ?? "Hóspede", pessoas: 2, relogio: null, por_horas: false })),
      ...reservas.map((r) => ({ id: r.id, fim: null, horas: null, saida: r.saida, estado: r.estado, inicio: null, numero: r.numero, entrada: r.entrada, hospede: r.hospede.nome, pessoas: r.adultos, relogio: null, tipo_id: r.tipo_id, por_horas: false, quarto_id: r.quarto_id }))],
    livres_por_dia: TIPOS.map((t) => ({ tipo: t.nome, tipo_id: t.tipo_id, dias: Array.from({ length: 14 }, (_, i) => livres(dia(hoje, i), dia(hoje, i + 1), t.tipo_id).length) })),
  };
  const conta = (id) => {
    const r = reservas.find((x) => x.id === id);
    if (!r) return null;
    return { ...r, ficha: { morada: null, documento: null, nascimento: null, nacionalidade: null, documento_tipo: "passaporte" }, caucao: 0, caucao_cliente: null,
      linhas: [{ id: null, taxa: 14, preco: 40000, total: r.total, isencao: null, descricao: `Alojamento · ${r.tipo} · quarto ${r.quarto}`, product_id: "p-aloj", quantidade: r.noites }],
      por_pagar: r.total, total_conta: r.total, checkin_em: null, checkout_em: null, documentos: [], se_sair_hoje: { total: r.preco_noite, noites: 1, devolver: 0, por_pagar: r.preco_noite } };
  };
  return { eu, conta, limpeza_quartos, reservas, copia_reservas, painel, saldos_por_pagar, verificacao_itens, disponibilidade, mapa, problemas_abertos: { quartos: 0, problemas: [] }, envios_avisos: [], pedidos_online: [], verificacoes: [], tipos: TIPOS.map((t) => ({ id: t.tipo_id, ...t, activo: true, visivel_online: true })), quartos: QUARTOS.map((q) => ({ ...q, tipo: nomeTipo[q.tipo_id], activo: true })) };
}
