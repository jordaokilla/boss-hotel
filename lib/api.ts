"use client";
import { supabase, supabasePublico } from "./supabase";
import { marcarLigado, marcarSemRede } from "./sem-rede/ligacao";
import type {
  DefinicoesPequenoAlmoco, PequenoAlmocoReserva, RelatorioPequenoAlmoco,
  CancelamentoPrevisto, RegraCancelamento, Cliente, Conta, CreditoEmpresa, EmpresaDetalhe, Epoca, Disponibilidade, DisponibilidadePublica, Eu, Fecho, FechoGuardado, Forma, Hospede, HotelPublico, Mapa, Ocupacao,
  ItemVerificacao, EstadoItem, RespostaSemRede, CopiaReservas, AvisoSemRede, MembroEquipa, Ocorrencia, Ocorrencias, Origem, Painel, ProblemasAbertos, VerificacoesDoDia, Papel, SaldosPorPagar, PedidoFeito, ProdutoBoss, Quarto, QuartoLimpeza, Reserva, TipoQuarto, Limpeza, DocIdent,
  AlertaHospede, AvaliacaoGuardada, DadosAvaliacao, NivelAlerta,
} from "./tipos";

export const SEM_LIGACAO = "Sem ligação ao servidor. Verifique a internet e tente de novo.";

/** A falha é de rede (sem internet, servidor fora de alcance), e não uma resposta da base. */
export function eFalhaDeRede(err: unknown): boolean {
  if (err instanceof ErroBase) return err.rede;
  const m = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : String(err ?? "");
  return !m || m === SEM_LIGACAO || /fetch|network|Failed to|Load failed/i.test(m);
}

/** Mensagem para a pessoa: a da base (já em português) ou uma genérica quando a falha é de rede. */
export function mensagem(err: unknown): string {
  const m = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  if (!m || /fetch|network|Failed to|Load failed/i.test(m)) return SEM_LIGACAO;
  if (/JWT|token/i.test(m)) return "A sessão terminou. Entre de novo.";
  return m;
}

/** Erro da base com o código (para os casos que pedem confirmação: quarto por limpar, caução ao cancelar). */
export class ErroBase extends Error {
  /** true quando o pedido nem chegou à base (sem internet). */
  public rede: boolean;
  constructor(message: string, public codigo: string | null) {
    super(message);
    this.rede = message === SEM_LIGACAO;
  }
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  let resposta;
  try {
    resposta = await supabase().schema("hotel").rpc(fn, args);
  } catch (err) {
    marcarSemRede();
    throw new ErroBase(mensagem(err), null);
  }
  const { data, error } = resposta;
  if (error) {
    const e = new ErroBase(mensagem(error), (error as { code?: string }).code ?? null);
    if (e.rede) marcarSemRede();
    else marcarLigado();
    throw e;
  }
  marcarLigado();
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
  /** Preço por noite (com IVA) combinado; null volta ao preço de tabela; sem o campo, fica o que a reserva tiver. */
  preco_combinado?: number | null;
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

/**
 * Todas as leituras e escritas passam por funções do esquema `hotel`, que conferem o papel de quem chama.
 * Nenhuma tabela se lê directamente.
 */
export const api = {
  // --- pequeno-almoço dos hóspedes (o restaurante pica; o hotel liga, escolhe e vê o relatório)
  pequenoAlmoco: () => rpc<DefinicoesPequenoAlmoco>("pequeno_almoco"),
  pequenoAlmocoGuardar: (p: Partial<Omit<DefinicoesPequenoAlmoco, "produto" | "restaurantes" | "tipos">> & { produto_id?: string | null; tipos?: { id: string; incluido: boolean }[] }) =>
    rpc<DefinicoesPequenoAlmoco>("pequeno_almoco_guardar", { p }),
  pequenoAlmocoRelatorio: (dia?: string | null) => rpc<RelatorioPequenoAlmoco>("pequeno_almoco_relatorio", { p_dia: dia ?? null }),
  reservaPequenoAlmoco: (reserva: string) => rpc<PequenoAlmocoReserva>("reserva_pequeno_almoco", { p_reserva: reserva }),
  /** `incluido` nulo: volta ao que o tipo de quarto diz. */
  reservaPequenoAlmocoDefinir: (reserva: string, incluido: boolean | null) =>
    rpc<PequenoAlmocoReserva>("reserva_pequeno_almoco_definir", { p_reserva: reserva, p_incluido: incluido }),
  // --- o hotel
  eu: () => rpc<Eu | null>("eu"),
  activar: (nome: string) => rpc<Eu>("activar", { p_nome: nome }),
  /** Só na empresa de demonstração: volta a pôr os hóspedes, as reservas e os quartos de exemplo. */
  demoRepor: () => rpc<Eu>("demo_repor"),
  definicoesGuardar: (p: Partial<{ nome: string; hora_entrada: string; hora_saida: string; largura_talao: 58 | 80; reservas_online: boolean; codigo_publico: string; telefone: string; email_reservas: string; morada: string }>) =>
    rpc<Eu>("definicoes_guardar", { p }),

  // --- equipa
  equipa: () => rpc<MembroEquipa[]>("equipa_lista"),
  equipaDefinir: (user: string, papel: Papel | null) => rpc<MembroEquipa[]>("equipa_definir", { p_user: user, p_papel: papel }),

  // --- tipos de quarto e quartos
  produtosBoss: (texto?: string) => rpc<ProdutoBoss[]>("produtos_boss", { p_texto: texto ?? null }),
  tipos: () => rpc<TipoQuarto[]>("tipos"),
  tipoGuardar: (d: { id: string | null; product: string; nome: string; descricao?: string | null; capacidade: number; visivel_online: boolean; activo: boolean; usa_quartos_de?: string | null; limite_noite?: number | null }) =>
    rpc<TipoQuarto[]>("tipo_guardar", { p_tipo: d.id, p_product: d.product, p_nome: d.nome, p_descricao: d.descricao ?? null, p_capacidade: d.capacidade, p_visivel_online: d.visivel_online, p_activo: d.activo, p_usa_quartos_de: d.usa_quartos_de ?? null, p_limite_noite: d.limite_noite ?? null }),
  quartos: () => rpc<Quarto[]>("quartos"),
  quartoGuardar: (d: { id: string | null; tipo: string; nome: string; piso?: string | null; nota?: string | null; activo: boolean }) =>
    rpc<Quarto[]>("quarto_guardar", { p_quarto: d.id, p_tipo: d.tipo, p_nome: d.nome, p_piso: d.piso ?? null, p_nota: d.nota ?? null, p_activo: d.activo }),
  quartosSerie: (tipo: string, de: number, ate: number, piso?: string | null) => rpc<Quarto[]>("quartos_criar_serie", { p_tipo: tipo, p_de: de, p_ate: ate, p_piso: piso ?? null }),

  // --- épocas de preços (só o gerente muda; a recepção vê)
  epocas: () => rpc<Epoca[]>("epocas"),
  epocaGuardar: (p: { id?: string | null; nome: string; de: string; ate: string; precos: { tipo_id: string; preco: number | null }[] }) =>
    rpc<Epoca[]>("epoca_guardar", { p }),
  epocaApagar: (id: string) => rpc<Epoca[]>("epoca_apagar", { p_epoca: id }),

  // --- preços por ocupação (só o gerente muda; a recepção vê)
  ocupacao: () => rpc<Ocupacao>("ocupacao"),
  /** Substitui a tabela do tipo (ou, com `epoca`, a desse tipo nessa época). Preço vazio = sem preço para essa ocupação. */
  ocupacaoGuardar: (tipo: string, precos: { pessoas: number; preco: number | null }[], epoca?: string | null) =>
    rpc<Ocupacao>("ocupacao_guardar", { p_tipo: tipo, p_precos: precos, p_epoca: epoca ?? null }),
  criancasContamGuardar: (valor: boolean) => rpc<Ocupacao>("criancas_contam_guardar", { p_valor: valor }),
  /** Junta o tipo `de` (que usa os quartos de `para`) ao `para`, como o preço de `pessoas`. */
  tipoJuntar: (de: string, para: string, pessoas: number) =>
    rpc<{ reservas: number; de: string; para: string; pessoas: number; ocupacao: Ocupacao }>("tipo_juntar", { p_de: de, p_para: para, p_pessoas: pessoas }),

  // --- reservas
  /** Com `excepto` (a reserva que se está a alterar), os lugares dessa reserva contam como livres. */
  /** Com `pessoas`, o preço é o dessa ocupação; sem elas, o da reserva que se altera (ou o de 1 pessoa). */
  disponibilidade: (entrada: string, saida: string, excepto?: string | null, pessoas?: { adultos: number; criancas: number } | null) =>
    rpc<Disponibilidade[]>("disponibilidade", {
      p_entrada: entrada, p_saida: saida,
      ...(excepto ? { p_excepto: excepto } : {}),
      ...(pessoas ? { p_adultos: pessoas.adultos, p_criancas: pessoas.criancas } : {}),
    }),
  hospedes: (texto: string) => rpc<Hospede[]>("hospedes_procurar", { p_texto: texto }),
  reservaGuardar: (p: DadosReserva) => rpc<Reserva>("reserva_guardar", { p }),
  reservaQuarto: (reserva: string, quarto: string | null) => rpc<Reserva>("reserva_quarto", { p_reserva: reserva, p_quarto: quarto }),
  reservaConfirmar: (reserva: string, quarto?: string | null) => rpc<Reserva>("reserva_confirmar", { p_reserva: reserva, p_quarto: quarto ?? null }),
  reservaRecusar: (reserva: string, motivo?: string | null) => rpc<Reserva>("reserva_recusar", { p_reserva: reserva, p_motivo: motivo ?? null }),
  /** Com caução, a base pede `caucao`: «devolver» ao hóspede, «manter» para regularizar depois no BOSS ou, fora do
   *  prazo da regra de cancelamento, «multa» (fica a multa, devolve-se o resto). */
  reservaCancelar: (reserva: string, motivo?: string | null, caucao?: "devolver" | "manter" | "multa" | null) =>
    rpc<Reserva>("reserva_cancelar", { p_reserva: reserva, p_motivo: motivo ?? null, p_caucao: caucao ?? null }),
  cancelamentoPrevisto: (reserva: string) => rpc<CancelamentoPrevisto>("cancelamento_previsto", { p_reserva: reserva }),
  cancelamentoRegra: () => rpc<RegraCancelamento>("cancelamento_regra"),
  /** Horas e multa a null desligam a regra (as reservas já feitas mantêm a sua). */
  cancelamentoRegraGuardar: (horas: number | null, multa: number | null) =>
    rpc<RegraCancelamento>("cancelamento_regra_guardar", { p_horas: horas, p_multa: multa }),
  reservaNaoCompareceu: (reserva: string) => rpc<Reserva>("reserva_nao_compareceu", { p_reserva: reserva }),
  /** Uma reserva cancelada ou marcada como «não compareceu» volta a confirmada, se ainda houver lugar. */
  reservaRepor: (reserva: string) => rpc<Reserva>("reserva_repor", { p_reserva: reserva }),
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
  checkout: (reserva: string, p: { forma?: Forma | null; cliente_id?: string | null; a_credito?: boolean }) => rpc<Conta>("checkout", { p_reserva: reserva, p }),

  // --- empresas que pagam a estadia e o limite de crédito (migração 20270762090000_hotel_empresas_credito.sql)
  /** O crédito de uma empresa (o que deve + estadias em curso), contando com a reserva se vier. */
  empresaCredito: (cliente: string, reserva?: string | null) => rpc<CreditoEmpresa>("empresa_credito", { p_cliente: cliente, p_reserva: reserva ?? null }),
  /** A empresa que paga a reserva e o crédito dela com esta estadia (null sem empresa). */
  reservaEmpresa: (reserva: string) => rpc<CreditoEmpresa | null>("reserva_empresa", { p_reserva: reserva }),
  /** Põe (ou tira, com null) a empresa que paga; o hóspede fica ligado a ela. */
  reservaEmpresaDefinir: (reserva: string, cliente: string | null) => rpc<CreditoEmpresa | null>("reserva_empresa_definir", { p_reserva: reserva, p_cliente: cliente }),
  /** A empresa com que o hóspede ficou da última vez. */
  hospedeEmpresa: (hospede: string) => rpc<CreditoEmpresa | null>("hospede_empresa", { p_hospede: hospede }),
  empresas: () => rpc<CreditoEmpresa[]>("empresas"),
  empresa: (cliente: string) => rpc<EmpresaDetalhe>("empresa", { p_cliente: cliente }),
  empresaLimite: (cliente: string, limite: number | null) => rpc<CreditoEmpresa>("empresa_limite", { p_cliente: cliente, p_limite: limite }),

  // --- lista negra: avaliar hóspedes e avisar quando voltam (só gerente e recepção)
  /** Os avisos para uma reserva, um hóspede ou os dados que se estão a escrever (nome, documento, telefone, email). */
  hospedeAlertas: (p: { reserva?: string | null; hospede_id?: string | null; nome?: string | null; documento?: string | null; telefone?: string | null; email?: string | null }) =>
    rpc<{ alertas: AlertaHospede[] }>("hospede_alertas", { p }).then((r) => r.alertas),
  /** O nível mais grave de cada reserva de uma lista (só as que têm aviso). */
  alertasReservas: (ids: string[]) => rpc<Record<string, NivelAlerta>>("alertas_reservas", { p_reservas: ids }),
  hospedeAvaliar: (p: DadosAvaliacao) => rpc<{ id: string; alertas: AlertaHospede[] }>("hospede_alerta_registar", { p }),
  /** Só o gerente. Devolve a lista das activas. */
  hospedeAvaliacaoRetirar: (id: string, motivo: string) => rpc<AvaliacaoGuardada[]>("hospede_alerta_retirar", { p_alerta: id, p_motivo: motivo }),
  listaNegra: (texto?: string | null, retirados = false) => rpc<AvaliacaoGuardada[]>("hospede_alertas_lista", { p_texto: texto ?? null, p_retirados: retirados }),

  // --- o dia
  /** A lista da limpeza com os problemas por resolver de cada quarto. */
  limpeza: () => rpc<QuartoLimpeza[]>("limpeza_quartos"),
  limpezaMarcar: async (quarto: string, estado: Limpeza) => {
    await rpc<QuartoLimpeza[]>("limpeza_marcar", { p_quarto: quarto, p_estado: estado });
    return rpc<QuartoLimpeza[]>("limpeza_quartos");
  },
  /** O quarto já está montado para o próximo hóspede (cama posta ou tirada), sem o voltar a limpar. */
  quartoPreparado: (quarto: string) => rpc<QuartoLimpeza[]>("quarto_preparado", { p_quarto: quarto }),
  /** Verifica o quarto (uma resposta por item ligado) e marca-o limpo. */
  limpezaVerificar: (quarto: string, respostas: { item: string; estado: EstadoItem; nota: string | null }[], nota: string | null) =>
    rpc<{ verificacao: string; problemas: number; quartos: QuartoLimpeza[] }>("limpeza_verificar", { p_quarto: quarto, p_respostas: respostas, p_nota: nota }),
  verificacaoItens: () => rpc<ItemVerificacao[]>("verificacao_itens"),
  verificacaoItemGuardar: (id: string | null, nome: string, activo = true) =>
    rpc<ItemVerificacao[]>("verificacao_item_guardar", { p_item: id, p_nome: nome, p_activo: activo }),
  verificacaoItensOrdenar: (ids: string[]) => rpc<ItemVerificacao[]>("verificacao_itens_ordenar", { p_itens: ids }),
  verificacoes: (dia?: string | null) => rpc<VerificacoesDoDia>("verificacoes", { p_dia: dia ?? null }),
  problemasAbertos: () => rpc<ProblemasAbertos>("problemas_abertos"),
  problemaResolver: (resposta: string) => rpc<ProblemasAbertos>("problema_resolver", { p_resposta: resposta }),
  painel: (dia?: string | null) => rpc<Painel>("painel", { p_dia: dia ?? null }),
  /** Hóspedes em casa com conta por pagar se saíssem hoje (o mesmo valor da conta do quarto). */
  saldosPorPagar: () => rpc<SaldosPorPagar>("saldos_por_pagar"),
  fecho: (dia?: string | null) => rpc<Fecho>("fecho", { p_dia: dia ?? null }),
  /** `contado`: o numerário contado na caixa (sem o fundo de troco); a diferença fica gravada e, se houver, vai ao gerente. */
  fechoFechar: (dia?: string | null, nota?: string | null, contado?: number | null) =>
    rpc<Fecho>("fecho_fechar", { p_dia: dia ?? null, p_nota: nota ?? null, p_contado: contado ?? null }),

  // --- para conferir (só o gerente): o rasto das operações que podem esconder dinheiro
  ocorrencias: (todas = false) => rpc<Ocorrencias>("ocorrencias", { p_todas: todas, p_dias: 30 }),
  ocorrenciaConferir: (id: string, nota?: string | null) => rpc<Ocorrencia>("ocorrencia_conferir", { p_id: id, p_nota: nota ?? null }),
  /** Até quanto (%) a recepção baixa o preço combinado abaixo da tabela; abaixo disso, só o gerente. */
  descontoMaxGuardar: (valor: number) => rpc<Ocorrencias>("desconto_max_guardar", { p_valor: valor }),
  /** A limpeza (ou a recepção) diz que um quarto sem hóspede no sistema foi usado: o gerente é avisado. */
  limpezaUso: (quarto: string, nota?: string | null) => rpc<{ ok: boolean; quarto: string }>("limpeza_uso", { p_quarto: quarto, p_nota: nota ?? null }),
  fechos: () => rpc<FechoGuardado[]>("fechos"),

  // --- sem internet (cada envio leva o número único dado no aparelho; repetir não faz duas vezes)
  limpezaSemRede: (envio: string, quarto: string, estado: Limpeza, feitaEm: string, aparelho: string) =>
    rpc<RespostaSemRede & { quartos: QuartoLimpeza[] }>("limpeza_sem_rede", { p_envio: envio, p_quarto: quarto, p_estado: estado, p_feita_em: feitaEm, p_aparelho: aparelho }),
  limpezaVerificarSemRede: (envio: string, quarto: string, respostas: { item: string; estado: EstadoItem; nota: string | null }[], nota: string | null, feitaEm: string, aparelho: string) =>
    rpc<RespostaSemRede & { problemas: number; quartos: QuartoLimpeza[] }>("limpeza_verificar_sem_rede", { p_envio: envio, p_quarto: quarto, p_respostas: respostas, p_nota: nota, p_feita_em: feitaEm, p_aparelho: aparelho }),
  reservaSemRede: (envio: string, p: DadosReserva, feitaEm: string, aparelho: string) =>
    rpc<RespostaSemRede & { reserva: Reserva | null }>("reserva_sem_rede", { p_envio: envio, p, p_feita_em: feitaEm, p_aparelho: aparelho }),
  checkinSemRede: (envio: string, reserva: string, p: DadosFicha, feitaEm: string, aparelho: string) =>
    rpc<RespostaSemRede>("checkin_sem_rede", { p_envio: envio, p_reserva: reserva, p, p_feita_em: feitaEm, p_aparelho: aparelho }),
  copiaReservas: (aparelho: string, dias = 120) => rpc<CopiaReservas>("copia_reservas", { p_aparelho: aparelho, p_dias: dias }),
  aparelhoReservasDefinir: (aparelho: string | null, nome?: string | null) => rpc<CopiaReservas>("aparelho_reservas_definir", { p_aparelho: aparelho, p_nome: nome ?? null }),
  /** Check-out sem internet: a Factura-Recibo emitida no aparelho (lib/contingencia.ts), tal como foi impressa. */
  checkoutContingencia: (p: Record<string, unknown>) => rpc<RespostaSemRede & { numero: string | null; invoice_id: string | null; total?: number; caucao_usada?: number; devolver?: number }>("checkout_contingencia", p),
  enviosAvisos: () => rpc<AvisoSemRede[]>("envios_avisos"),
  envioVisto: (envio: string) => rpc<AvisoSemRede[]>("envio_visto", { p_envio: envio }),
};

/** A reserva online, sem login (página do hotel ou formulário incorporado no website dele). */
export const publico = {
  hotel: (codigo: string) => rpcPublico<HotelPublico | null>("publico_hotel", { p_codigo: codigo }),
  cancelamento: (codigo: string) => rpcPublico<RegraCancelamento | null>("publico_cancelamento", { p_codigo: codigo }),
  disponibilidade: (codigo: string, entrada: string, saida: string, adultos: number, criancas: number) =>
    rpcPublico<DisponibilidadePublica>("publico_disponibilidade", { p_codigo: codigo, p_entrada: entrada, p_saida: saida, p_adultos: adultos, p_criancas: criancas }),
  reservar: (p: { codigo: string; tipo_id: string; entrada: string; saida: string; adultos: number; criancas: number; nome: string; telefone: string; email: string; nota?: string }) =>
    rpcPublico<PedidoFeito>("publico_reservar", { p }),
};
