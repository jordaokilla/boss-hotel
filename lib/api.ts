"use client";
import { supabase, supabasePublico } from "./supabase";
import type {
  Cliente, Conta, Disponibilidade, DisponibilidadePublica, Eu, Fecho, FechoGuardado, Forma, Hospede, HotelPublico, Mapa,
  MembroEquipa, Origem, Painel, Papel, PedidoFeito, ProdutoBoss, Quarto, QuartoHoras, QuartoLimpeza, Reserva, TipoQuarto, Limpeza, DocIdent,
} from "./tipos";

/** Mensagem para a pessoa: a da base (já em português) ou uma genérica quando a falha é de rede. */
export function mensagem(err: unknown): string {
  const m = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  if (!m || /fetch|network|Failed to|Load failed/i.test(m)) return "Sem ligação ao servidor. Verifique a internet e tente de novo.";
  if (/JWT|token/i.test(m)) return "A sessão terminou. Entre de novo.";
  return m;
}

/** Erro da base com o código (para os casos que pedem confirmação: quarto por limpar, caução ao cancelar). */
export class ErroBase extends Error {
  constructor(message: string, public codigo: string | null) { super(message); }
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().schema("hotel").rpc(fn, args);
  if (error) throw new ErroBase(mensagem(error), (error as { code?: string }).code ?? null);
  return data as T;
}

async function rpcPublico<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabasePublico().schema("hotel").rpc(fn, args);
  if (error) throw new ErroBase(mensagem(error), (error as { code?: string }).code ?? null);
  return data as T;
}

/** Módulos da empresa no BOSS (esquema public): mudar de estabelecimento. */
export async function escolherCasa(casa: string | null): Promise<void> {
  const { error } = await supabase().rpc("establishment_select", { _establishment: casa });
  if (error) throw new Error(mensagem(error));
}

export interface DadosReserva {
  reserva?: string | null;
  hospede_id?: string | null;
  nome?: string;
  telefone?: string;
  email?: string;
  tipo_id: string;
  quarto_id?: string | null;
  entrada: string;
  saida: string;
  adultos: number;
  criancas: number;
  nota?: string | null;
  origem?: Origem;
}

export interface DadosFicha {
  quarto_id?: string | null;
  documento_tipo: DocIdent;
  documento: string;
  nacionalidade: string;
  nascimento?: string | null;
  morada?: string | null;
  telefone?: string | null;
  email?: string | null;
  mesmo_por_limpar?: boolean;
}

export interface DadosHoras {
  quarto_id: string;
  horas: number;
  hospede_id?: string | null;
  nome?: string;
  telefone?: string;
  adultos: number;
  documento_tipo?: DocIdent | null;
  documento?: string | null;
  nacionalidade?: string | null;
  nota?: string | null;
  mesmo_por_limpar?: boolean;
}

/**
 * Todas as leituras e escritas passam por funções do esquema `hotel`, que conferem o papel de quem chama.
 * Nenhuma tabela se lê directamente.
 */
export const api = {
  // --- o hotel
  eu: () => rpc<Eu | null>("eu"),
  activar: (nome: string) => rpc<Eu>("activar", { p_nome: nome }),
  /** Só na empresa de demonstração: volta a pôr os hóspedes, as reservas e os quartos de exemplo. */
  demoRepor: () => rpc<Eu>("demo_repor"),
  definicoesGuardar: (p: Partial<{ nome: string; hora_entrada: string; hora_saida: string; largura_talao: 58 | 80; reservas_online: boolean; aluguer_horas: boolean; codigo_publico: string; telefone: string; email_reservas: string; morada: string }>) =>
    rpc<Eu>("definicoes_guardar", { p }),

  // --- equipa
  equipa: () => rpc<MembroEquipa[]>("equipa_lista"),
  equipaDefinir: (user: string, papel: Papel | null) => rpc<MembroEquipa[]>("equipa_definir", { p_user: user, p_papel: papel }),

  // --- tipos de quarto e quartos
  produtosBoss: (texto?: string) => rpc<ProdutoBoss[]>("produtos_boss", { p_texto: texto ?? null }),
  tipos: () => rpc<TipoQuarto[]>("tipos"),
  tipoGuardar: (d: { id: string | null; product: string; nome: string; descricao?: string | null; capacidade: number; visivel_online: boolean; activo: boolean }) =>
    rpc<TipoQuarto[]>("tipo_guardar", { p_tipo: d.id, p_product: d.product, p_nome: d.nome, p_descricao: d.descricao ?? null, p_capacidade: d.capacidade, p_visivel_online: d.visivel_online, p_activo: d.activo }),
  /** Preço por hora (com IVA) e mínimo de horas de um tipo; sem preço, o tipo não se aluga por horas. */
  tipoHoras: (tipo: string, precoHora: number | null, horasMinimas: number) =>
    rpc<TipoQuarto[]>("tipo_horas", { p_tipo: tipo, p_preco_hora: precoHora, p_horas_minimas: horasMinimas }),
  quartos: () => rpc<Quarto[]>("quartos"),
  quartoGuardar: (d: { id: string | null; tipo: string; nome: string; piso?: string | null; nota?: string | null; activo: boolean }) =>
    rpc<Quarto[]>("quarto_guardar", { p_quarto: d.id, p_tipo: d.tipo, p_nome: d.nome, p_piso: d.piso ?? null, p_nota: d.nota ?? null, p_activo: d.activo }),
  quartosSerie: (tipo: string, de: number, ate: number, piso?: string | null) => rpc<Quarto[]>("quartos_criar_serie", { p_tipo: tipo, p_de: de, p_ate: ate, p_piso: piso ?? null }),

  // --- reservas
  disponibilidade: (entrada: string, saida: string) => rpc<Disponibilidade[]>("disponibilidade", { p_entrada: entrada, p_saida: saida }),
  hospedes: (texto: string) => rpc<Hospede[]>("hospedes_procurar", { p_texto: texto }),
  reservaGuardar: (p: DadosReserva) => rpc<Reserva>("reserva_guardar", { p }),
  reservaQuarto: (reserva: string, quarto: string | null) => rpc<Reserva>("reserva_quarto", { p_reserva: reserva, p_quarto: quarto }),
  reservaConfirmar: (reserva: string, quarto?: string | null) => rpc<Reserva>("reserva_confirmar", { p_reserva: reserva, p_quarto: quarto ?? null }),
  reservaRecusar: (reserva: string, motivo?: string | null) => rpc<Reserva>("reserva_recusar", { p_reserva: reserva, p_motivo: motivo ?? null }),
  /** Com caução, a base pede `caucao`: «devolver» ao hóspede ou «manter» para regularizar depois no BOSS. */
  reservaCancelar: (reserva: string, motivo?: string | null, caucao?: "devolver" | "manter" | null) =>
    rpc<Reserva>("reserva_cancelar", { p_reserva: reserva, p_motivo: motivo ?? null, p_caucao: caucao ?? null }),
  reservaNaoCompareceu: (reserva: string) => rpc<Reserva>("reserva_nao_compareceu", { p_reserva: reserva }),
  reserva: (reserva: string) => rpc<Reserva>("reserva", { p_reserva: reserva }),
  reservas: (de: string, ate: string, estados?: string[] | null, texto?: string | null) =>
    rpc<Reserva[]>("reservas", { p_de: de, p_ate: ate, p_estados: estados ?? null, p_texto: texto ?? null }),
  pedidosOnline: () => rpc<Reserva[]>("pedidos_online"),
  mapa: (de: string, dias: number) => rpc<Mapa>("mapa", { p_de: de, p_dias: dias }),

  // --- estadia
  conta: (reserva: string) => rpc<Conta>("conta", { p_reserva: reserva }),
  caucao: (reserva: string, valor: number, forma: Forma, cliente?: string | null) =>
    rpc<Conta>("caucao", { p_reserva: reserva, p_valor: valor, p_forma: forma, p_cliente: cliente ?? null }),
  checkin: (reserva: string, p: DadosFicha) => rpc<Conta>("checkin", { p_reserva: reserva, p }),
  estadiaSaida: (reserva: string, saida: string) => rpc<Conta>("estadia_saida", { p_reserva: reserva, p_saida: saida }),
  estadiaQuarto: (reserva: string, quarto: string) => rpc<Conta>("estadia_quarto", { p_reserva: reserva, p_quarto: quarto }),
  produtosExtras: (texto?: string) => rpc<ProdutoBoss[]>("produtos_extras", { p_texto: texto ?? null }),
  contaLancar: (reserva: string, produto: string, quantidade: number) => rpc<Conta>("conta_lancar", { p_reserva: reserva, p_product: produto, p_quantidade: quantidade }),
  contaAnular: (linha: string, motivo: string) => rpc<Conta>("conta_anular", { p_linha: linha, p_motivo: motivo }),
  clientes: (texto?: string) => rpc<Cliente[]>("clientes", { p_texto: texto ?? null }),
  // --- aluguer por horas
  horasQuartos: () => rpc<QuartoHoras[]>("horas_quartos"),
  /** A base pede confirmação (código P0002) quando o quarto ainda está por limpar. */
  horasAlugar: (p: DadosHoras) => rpc<Conta>("horas_alugar", { p }),
  horasProlongar: (reserva: string, horas: number) => rpc<Conta>("horas_prolongar", { p_reserva: reserva, p_horas: horas }),
  checkout: (reserva: string, p: { forma?: Forma | null; cliente_id?: string | null; a_credito?: boolean }) => rpc<Conta>("checkout", { p_reserva: reserva, p }),

  // --- o dia
  limpeza: () => rpc<QuartoLimpeza[]>("limpeza_lista"),
  limpezaMarcar: (quarto: string, estado: Limpeza) => rpc<QuartoLimpeza[]>("limpeza_marcar", { p_quarto: quarto, p_estado: estado }),
  painel: (dia?: string | null) => rpc<Painel>("painel", { p_dia: dia ?? null }),
  fecho: (dia?: string | null) => rpc<Fecho>("fecho", { p_dia: dia ?? null }),
  fechoFechar: (dia?: string | null, nota?: string | null) => rpc<Fecho>("fecho_fechar", { p_dia: dia ?? null, p_nota: nota ?? null }),
  fechos: () => rpc<FechoGuardado[]>("fechos"),
};

/** A reserva online, sem login (página do hotel ou formulário incorporado no website dele). */
export const publico = {
  hotel: (codigo: string) => rpcPublico<HotelPublico | null>("publico_hotel", { p_codigo: codigo }),
  disponibilidade: (codigo: string, entrada: string, saida: string, adultos: number, criancas: number) =>
    rpcPublico<DisponibilidadePublica>("publico_disponibilidade", { p_codigo: codigo, p_entrada: entrada, p_saida: saida, p_adultos: adultos, p_criancas: criancas }),
  reservar: (p: { codigo: string; tipo_id: string; entrada: string; saida: string; adultos: number; criancas: number; nome: string; telefone: string; email: string; nota?: string }) =>
    rpcPublico<PedidoFeito>("publico_reservar", { p }),
};
