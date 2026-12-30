// Formas do que as funções do esquema `hotel` devolvem (migrações *_hotel*.sql do repositório appbossao).

export type Papel = "gerente" | "recepcao" | "limpeza";
export type Forma = "numerario" | "multicaixa" | "transferencia";
export type EstadoReserva = "pendente" | "confirmada" | "em_casa" | "saiu" | "cancelada" | "recusada" | "nao_compareceu";
export type Origem = "balcao" | "telefone" | "email" | "online" | "outro";
export type Limpeza = "limpo" | "sujo" | "a_limpar" | "fora_servico";
export type DocIdent = "bi" | "passaporte" | "cartao_residente" | "outro";

/** Estabelecimento da empresa no BOSS (Configurações › Estabelecimentos): cada um tem o seu hotel. */
export interface Casa { id: string; nome: string }

export interface DadosHotel {
  id: string;
  nome: string;
  hora_entrada: string;
  hora_saida: string;
  largura_talao: 58 | 80;
  /** Nulos para a limpeza. */
  reservas_online: boolean | null;
  codigo_publico: string | null;
  telefone: string | null;
  email_reservas: string | null;
  morada: string | null;
}

export interface Eu {
  user_id: string;
  nome: string | null;
  company_id: string | null;
  empresa: string | null;
  gere_empresa: boolean;
  /** O hotel está configurado e o módulo não está desligado. */
  activo: boolean;
  /** «suspenso» = o plano já não inclui o módulo (terminam-se as estadias, mas não se marcam novas). */
  modulo: "activo" | "suspenso" | "desligado";
  ja_configurado: boolean;
  demonstracao: boolean;
  /** Porque é que o módulo não se pode ligar agora (plano, subscrição); nulo = pode. */
  bloqueio: string | null;
  papel: Papel | null;
  hotel: DadosHotel | null;
  casa?: Casa | null;
  preso_a_casas?: boolean;
  casas?: (Casa & { configurado: boolean })[];
  sem_casa?: boolean;
  /** A empresa tem um hotel sem estabelecimento. */
  hotel_da_empresa?: boolean;
}

export interface TipoQuarto {
  id: string;
  nome: string;
  descricao: string | null;
  capacidade: number;
  visivel_online: boolean;
  activo: boolean;
  ordem: number;
  foto: string | null;
  /** Nulos para a limpeza. */
  product_id: string | null;
  produto: string | null;
  preco_noite: number | null;
  /** Quartos do grupo: os do próprio tipo ou, se usa os quartos de outro, os desse. */
  quartos: number;
  /** O tipo de que este usa os quartos (por exemplo «solteiro duplo» usa os do «solteiro»). Nulo: tem quartos próprios. */
  usa_quartos_de?: string | null;
  usa_quartos_de_nome?: string | null;
  /** Até quantas reservas deste tipo por noite (só num tipo que usa os quartos de outro). Nulo: sem limite. */
  limite_noite?: number | null;
}

export interface Quarto {
  id: string;
  nome: string;
  piso: string | null;
  nota: string | null;
  activo: boolean;
  ordem: number;
  tipo_id: string;
  tipo: string;
  capacidade: number;
  limpeza: Limpeza;
  limpeza_em: string | null;
}

export interface Hospede { id: string; nome: string; telefone: string | null; email: string | null; documento?: string | null; nacionalidade?: string | null }

/** O que a base fez ao cancelar (hotel.reserva_cancelar com a regra de cancelamento). */
export interface ResultadoCancelamento {
  multa: number;
  factura_multa: string | null;
  devolvido: number;
  dispensada: boolean;
}

export interface Reserva {
  /** Só na resposta de reserva_cancelar. */
  cancelamento?: ResultadoCancelamento;
  id: string;
  numero: number;
  estado: EstadoReserva;
  origem: Origem;
  entrada: string;
  saida: string;
  noites: number;
  adultos: number;
  criancas: number;
  /** Preço da primeira noite (com IVA). Com várias épocas ou preço combinado, ver `precos`. */
  preco_noite: number;
  total: number;
  /** O preço de cada noite, por troços: as noites seguidas com o mesmo preço. Fica o da altura da reserva. */
  precos?: TrocoPreco[];
  /** Preço por noite (com IVA) combinado com o hóspede; nulo = preço de tabela. */
  preco_combinado?: number | null;
  preco_combinado_por?: string | null;
  preco_combinado_em?: string | null;
  tipo_id: string;
  tipo: string;
  quarto_id: string | null;
  quarto: string | null;
  hospede: Hospede;
  nota: string | null;
  motivo: string | null;
  criado_em: string;
  confirmado_em: string | null;
  /** Só nos pedidos online: quartos desse tipo ainda livres nessas noites. */
  livres?: number;
}

/** Noites seguidas com o mesmo preço (época, preço de sempre ou preço combinado). */
export interface TrocoPreco {
  de: string;
  noites: number;
  /** Com IVA, por noite. */
  preco: number;
  liquido: number;
  /** Nome da época, ou nulo (preço de sempre ou combinado). */
  epoca: string | null;
  combinado: boolean;
  /** Só quando o preço é de ocupação (2 ou mais pessoas com preço próprio). */
  pessoas?: number;
}

/** Época de preços: período com o preço por noite (com IVA) de cada tipo. `ate` é a última noite. */
export interface Epoca {
  id: string;
  nome: string;
  de: string;
  ate: string;
  noites: number;
  passada: boolean;
  a_decorrer: boolean;
  precos: { tipo_id: string; tipo: string; preco: number }[];
}

export interface LinhaConta {
  id: string | null;
  product_id: string | null;
  descricao: string;
  quantidade: number;
  preco: number;
  taxa: number;
  isencao: string | null;
  total: number;
  lancado_em?: string;
  /** «restaurante»: veio do BOSS Restaurante (conta do quarto); só o gerente do restaurante a devolve.
   *  «lavandaria»: veio do BOSS Lavandaria; só o gerente da lavandaria a tira da conta (lá, com o hóspede em casa). */
  origem?: "hotel" | "restaurante" | "lavandaria";
}

export type PapelDocumento = "caucao" | "recibo_caucao" | "factura" | "nota_credito" | "devolucao" | "recibo";

export interface DocumentoEstadia {
  papel: PapelDocumento;
  tipo: string;
  numero: string;
  total: number;
  forma: Forma | null;
  invoice_id: string | null;
  criado_em: string;
  public_token: string | null;
}

export interface Ficha {
  documento_tipo: DocIdent | null;
  documento: string | null;
  nacionalidade: string | null;
  nascimento: string | null;
  morada: string | null;
}

export interface Conta extends Reserva {
  linhas: LinhaConta[];
  total_conta: number;
  caucao: number;
  por_pagar: number;
  se_sair_hoje: { noites: number; total: number; por_pagar: number; devolver: number };
  caucao_cliente: string | null;
  ficha: Ficha;
  checkin_em: string | null;
  checkout_em: string | null;
  documentos: DocumentoEstadia[];
  /** Só na resposta do check-out. */
  resultado?: {
    noites: number;
    total: number;
    factura: string;
    tipo: "FR" | "FT";
    caucao_usada: number;
    pago_agora: number;
    a_credito: boolean;
    por_pagar: number;
    devolver: number;
    public_token: string | null;
  };
}

export interface Disponibilidade {
  tipo_id: string;
  /** O tipo de que este usa os quartos: os seus quartos_livres são os desse. */
  usa_quartos_de?: string | null;
  nome: string;
  capacidade: number;
  ordem: number;
  preco_noite: number;
  /** O preço de cada noite nessas datas (épocas). Com `excepto`, o da reserva que se altera. */
  precos?: TrocoPreco[];
  noites: number;
  total: number;
  livres: number;
  quartos_livres: { id: string; nome: string; piso: string | null }[];
  /** As pessoas que contam para o preço (as que se pediram, ou as da reserva que se altera). */
  pessoas?: number | null;
}

/** Preços por ocupação (Gestão): 1 pessoa é sempre o preço do produto; aqui só 2 ou mais. */
export interface PrecoOcupacao { tipo_id: string; pessoas: number; preco: number }
export interface Ocupacao {
  criancas_contam: boolean;
  tipos: PrecoOcupacao[];
  epocas: (PrecoOcupacao & { epoca_id: string })[];
}

export interface Mapa {
  de: string;
  ate: string;
  hoje: string;
  quartos: { id: string; nome: string; piso: string | null; tipo_id: string; tipo: string; limpeza: Limpeza; montado_como?: string | null }[];
  reservas: { id: string; numero: number; estado: EstadoReserva; quarto_id: string | null; tipo_id: string; tipo?: string; entrada: string; saida: string; hospede: string; pessoas: number }[];
  /** Os tipos que usam os quartos de outro (usa_quartos_de) aparecem por baixo dos quartos desse. */
  livres_por_dia: { tipo_id: string; tipo: string; usa_quartos_de?: string | null; dias: number[] }[];
}

export interface MembroEquipa {
  user_id: string;
  nome: string | null;
  email: string | null;
  gere_empresa: boolean;
  papel: Papel | null;
  activo: boolean;
  casas: Casa[];
}

export interface ProdutoBoss { product_id: string; nome: string; categoria: string | null; tipo?: string | null; preco: number; isento?: boolean }

export interface Cliente { id: string; nome: string; nif: string | null; consumidor_final: boolean }

/** Situação do crédito de uma empresa: sem limite, dentro, perto (80 %) ou acima do limite. Passar avisa, não bloqueia. */
export type EstadoCredito = "sem_limite" | "ok" | "perto" | "passa";

/** O crédito de uma empresa (cliente do BOSS com NIF): o que deve, as estadias em curso e, se pedida, esta estadia. */
export interface CreditoEmpresa {
  id: string;
  nome: string;
  nif: string | null;
  limite: number | null;
  em_divida: number;
  facturas_por_pagar: number;
  em_curso: number;
  estadias_em_curso: number;
  esta_estadia: number;
  total: number;
  disponivel: number | null;
  estado: EstadoCredito;
  /** Só em Gestão › Empresas. */
  em_casa?: number;
  por_chegar?: number;
  estadias_12_meses?: number;
  hospedes?: number;
}

export interface EmpresaDetalhe extends CreditoEmpresa {
  /** Os hóspedes ligados a esta empresa neste hotel. */
  pessoas: { id: string; nome: string; telefone: string | null; email: string | null }[];
  reservas: { id: string; numero: number; estado: EstadoReserva; entrada: string; saida: string; hospede: string; quarto: string | null; por_pagar: number | null }[];
  facturas: { id: string; numero: string; data: string; vencimento: string | null; total: number; por_pagar: number; public_token: string | null }[];
}

export interface QuartoLimpeza {
  id: string;
  nome: string;
  piso: string | null;
  tipo: string;
  limpeza: Limpeza;
  limpeza_em: string | null;
  ocupado: boolean;
  sai_hoje: boolean;
  chega_hoje: boolean;
  /** O próximo hóspede comprou outro tipo do mesmo grupo: o quarto tem de ser montado para ele (pôr ou tirar a cama). */
  preparar?: { tipo: string; capacidade: number; antes: string; capacidade_antes: number } | null;
  /** Problemas por resolver da última verificação (só o item e o estado). */
  problemas?: { item: string; estado: Exclude<EstadoItem, "ok"> }[];
  verificado_em?: string | null;
  /** Só no aparelho: mudou aqui sem internet e ainda não chegou ao BOSS. */
  por_enviar?: boolean;
}

/** Resposta a um item da verificação do quarto. */
export type EstadoItem = "ok" | "falta" | "avariado";

/** Item da lista de verificação (Gestão › Verificação). A limpeza e a recepção só recebem os ligados. */
export interface ItemVerificacao { id: string; nome: string; ordem: number; activo: boolean }

export interface RespostaVerificacao {
  id: string;
  item: string;
  estado: EstadoItem;
  nota: string | null;
  resolvido_em: string | null;
  resolvido_por: string | null;
  /** Resolvido porque uma verificação seguinte respondeu «OK». */
  resolvido_na_verificacao: boolean;
}

export interface Verificacao {
  id: string;
  quarto_id: string;
  quarto: string;
  piso: string | null;
  tipo: string;
  feito_em: string;
  por: string | null;
  nota: string | null;
  problemas: number;
  respostas: RespostaVerificacao[];
}

export interface VerificacoesDoDia { dia: string; hoje: string; verificacoes: Verificacao[] }

/** Um problema por resolver: o mais recente de cada quarto e item. */
export interface ProblemaAberto {
  id: string;
  quarto_id: string;
  quarto: string;
  piso: string | null;
  item: string;
  estado: Exclude<EstadoItem, "ok">;
  nota: string | null;
  desde: string;
  visto_em: string;
  por: string | null;
  vezes: number;
  fora_servico: boolean;
}

export interface ProblemasAbertos { quartos: number; problemas: ProblemaAberto[] }

export interface Dinheiro { numerario: number; multicaixa: number; transferencia: number; devolvido: number; facturado: number; a_credito: number }

export interface Painel {
  dia: string;
  hoje: string;
  chegadas: { id: string; numero: number; hospede: string; telefone: string | null; tipo: string; quarto: string | null; pessoas: number; saida: string; caucao: number; origem: Origem }[];
  saidas: { id: string; numero: number; hospede: string; tipo: string; quarto: string | null; saida: string; atrasada: boolean }[];
  em_casa: number;
  quartos: number;
  ocupacao: number;
  por_limpar: number;
  fora_servico: number;
  pedidos_online: number;
  dinheiro: Dinheiro;
  fecho: { fechado_em: string; por: string | null } | null;
}

/** Um hóspede em casa com conta por pagar se saísse hoje (o mesmo «A pagar» da conta do quarto). */
export interface SaldoPorPagar {
  id: string;
  numero: number;
  hospede: string;
  telefone: string | null;
  tipo: string;
  quarto: string | null;
  saida: string;
  por_horas: boolean;
  fim: string | null;
  sai_hoje: boolean;
  atrasada: boolean;
  noites: number;
  total: number;
  caucao: number;
  por_pagar: number;
}

export interface SaldosPorPagar {
  hoje: string;
  saldos: SaldoPorPagar[];
  total: number;
}

export interface Fecho {
  dia: string;
  dinheiro: Dinheiro;
  /** Reservas de dias anteriores que ninguém trouxe: ao fechar o dia passam a «não compareceu». */
  nao_compareceram: { id: string; numero: number; hospede: string; entrada: string; caucao: number }[];
  /** Chegadas de hoje ainda sem check-in: continuam confirmadas (o hóspede pode chegar à noite). */
  por_chegar?: { id: string; numero: number; hospede: string; entrada: string; caucao: number }[];
  chegaram: number;
  sairam: number;
  em_casa: number;
  ja_fechado: boolean;
  fechado?: boolean;
  nao_compareceram_n?: number;
  /** Numerário que devia estar na caixa: recebido em numerário menos o devolvido (sem o fundo de troco). */
  numerario_esperado?: number;
  numerario_contado?: number | null;
  diferenca?: number | null;
  /** O que ficou para o gerente conferir neste dia (preços abaixo da tabela, cauções devolvidas, anulações…). */
  para_conferir?: Ocorrencia[];
  por_conferir_total?: number;
}

export type TipoOcorrencia =
  | "limite_desconto" | "preco_abaixo" | "caucao_devolvida" | "a_credito" | "saida_antecipada" | "conta_anulada" | "sem_internet" | "quarto_usado" | "caixa_diferenca";

/** Uma operação que o gerente confere (hotel.ocorrencias): quem fez, quando e quanto. */
export interface Ocorrencia {
  id: string;
  tipo: TipoOcorrencia;
  texto: string;
  valor: number | null;
  feito_em: string;
  feito_por: string | null;
  reserva_id: string | null;
  reserva_numero: number | null;
  hospede: string | null;
  quarto: string | null;
  conferido_em: string | null;
  conferido_por: string | null;
  nota: string | null;
  /** Feita por quem está a ver e que não a pode conferir (um gerente da equipa não confere as suas; o dono sim). */
  minha: boolean;
}

export interface Ocorrencias { desconto_max_recepcao: number; por_conferir: number; lista: Ocorrencia[] }

export interface FechoGuardado { dia: string; resumo: Fecho & { nao_compareceram_n?: number }; nota: string | null; fechado_em: string; por: string | null }

/** A regra de cancelamento do hotel (nulos: sem regra). */
export interface RegraCancelamento {
  horas: number | null;
  multa_percentagem: number | null;
  hora_entrada: string;
}

/** O que custa cancelar uma reserva agora (hotel.cancelamento_previsto). */
export interface CancelamentoPrevisto {
  /** A reserva tem regra (a do hotel no dia em que foi feita). */
  regra: boolean;
  horas: number | null;
  multa_percentagem: number | null;
  prazo: string | null;
  /** «08/02/2027 às 14:00», na hora de Luanda. */
  prazo_texto: string | null;
  fora_do_prazo: boolean;
  caucao: number;
  /** O que fica de multa se se cancelar agora (0 dentro do prazo ou sem caução). */
  multa: number;
  devolver: number;
  papel: Papel | null;
}

export interface HotelPublico {
  nome: string;
  telefone: string | null;
  email: string | null;
  morada: string | null;
  hora_entrada: string;
  hora_saida: string;
  hoje: string;
  tipos: { id: string; nome: string; descricao: string | null; capacidade: number; foto: string | null; preco_noite: number }[];
}

export interface DisponibilidadePublica {
  noites: number;
  tipos: { id: string; nome: string; capacidade: number; preco_noite: number; total: number; cabe: boolean; disponivel: boolean; /** Várias épocas nessas noites: preco_noite é a média. */ varios_precos?: boolean }[];
}

export interface PedidoFeito { numero: number; hotel: string; tipo: string; entrada: string; saida: string; noites: number; total: number; estado: "pendente" }

// --- sem internet

/** Resposta da base a uma acção feita sem internet (hotel.*_sem_rede). */
export interface RespostaSemRede {
  envio: string;
  accao: "limpeza_marcar" | "limpeza_verificar" | "reserva" | "checkin" | "checkout";
  /**
   * feito; ultrapassado (o quarto mudou depois); quarto_mudado (outro quarto); sem_lugar; recusado; aviso (check-out
   * sem internet que ficou feito mas precisa de atenção: conta mudada, estadia já fechada, caução de outro cliente).
   */
  estado: "feito" | "ultrapassado" | "quarto_mudado" | "sem_lugar" | "recusado" | "aviso";
  mensagem: string | null;
  feita_em: string;
  recebido_em: string;
  quarto_id: string | null;
  reserva_id: string | null;
  /** true quando o envio já tinha chegado antes (a resposta é a do primeiro). */
  repetido: boolean;
}

/** A cópia para reservar sem internet (hotel.copia_reservas). */
export interface CopiaReservas {
  hoje: string;
  ate: string;
  gerado_em: string;
  /** O aparelho que pode reservar sem internet; nulo = nenhum escolhido. `este`: é este aparelho. */
  aparelho: { nome: string; este: boolean; definido_em: string } | null;
  /** usa_quartos_de: o tipo cujos quartos este vende (quartos partilhados); limite_noite: só nesses tipos. */
  tipos: { tipo_id: string; nome: string; capacidade: number; ordem: number; preco_noite: number; usa_quartos_de?: string | null; limite_noite?: number | null;
    /** Preço por ocupação (2, 3… pessoas, com IVA). Ausente nas cópias antigas. */
    ocupacao?: { pessoas: number; preco: number }[] }[];
  /** As crianças contam como pessoa para o preço. Ausente nas cópias antigas. */
  criancas_contam?: boolean;
  /** Preços das épocas que ainda vêm (com IVA, por noite; `ate` é a última noite). Ausente nas cópias antigas. */
  epocas?: { tipo_id: string; de: string; ate: string; preco: number; nome: string }[];
  /** Preços por ocupação dentro das épocas que ainda vêm. Ausente nas cópias antigas. */
  epocas_ocupacao?: { tipo_id: string; de: string; ate: string; pessoas: number; preco: number; nome: string }[];
  quartos: { id: string; nome: string; piso: string | null; tipo_id: string }[];
  /** tipo_id: o grupo de quartos que a reserva gasta; tipo_reservado: o tipo vendido. */
  reservas: { id: string; quarto_id: string | null; tipo_id: string; tipo_reservado?: string; entrada: string; saida: string }[];
}

/** O que chegou de um aparelho sem internet e precisa de atenção (hotel.envios_avisos). */
export interface AvisoSemRede {
  envio: string;
  accao: RespostaSemRede["accao"];
  estado: "quarto_mudado" | "sem_lugar" | "recusado" | "aviso";
  mensagem: string | null;
  feita_em: string;
  recebido_em: string;
  reserva_id: string | null;
  por: string | null;
  hospede: string | null;
  telefone: string | null;
}

// --- lista negra de hóspedes (migração 20270761090000_hotel_lista_negra.sql)
export type NivelAlerta = "atencao" | "lista_negra";
export type MotivoAlerta = "danos" | "nao_pagou" | "comportamento" | "barulho" | "furto" | "fumar" | "outro";
/** Por onde o BOSS reconheceu a pessoa. «nome» sozinho é um aviso fraco (forte = false). */
export type PeloAlerta = "hospede" | "documento" | "telefone" | "email" | "nome";
export interface AlertaHospede {
  id: string;
  nivel: NivelAlerta;
  motivos: MotivoAlerta[];
  nota: string;
  nome: string;
  criado_em: string;
  criado_por: string | null;
  /** O hotel da empresa onde a avaliação foi registada. */
  hotel: string;
  reserva_numero: number | null;
  pelo: PeloAlerta[];
  forte: boolean;
}
export interface AvaliacaoGuardada {
  id: string;
  nivel: NivelAlerta;
  motivos: MotivoAlerta[];
  nota: string;
  nome: string;
  documento: string | null;
  telefone: string | null;
  email: string | null;
  hospede_id: string | null;
  reserva_id: string | null;
  reserva_numero: number | null;
  hotel: string;
  criado_em: string;
  criado_por: string | null;
  retirado_em: string | null;
  retirado_motivo: string | null;
  retirado_por: string | null;
}
/** Para registar: com a reserva (os dados vêm da ficha) ou à mão, só o gerente (nome e documento, telefone ou email). */
export interface DadosAvaliacao {
  reserva?: string | null;
  nivel: NivelAlerta;
  motivos: MotivoAlerta[];
  nota: string;
  nome?: string;
  documento?: string;
  telefone?: string;
  email?: string;
}

/** Gestão › Pequeno-almoço (hotel.pequeno_almoco): o registo feito pelo restaurante. */
export interface DefinicoesPequenoAlmoco {
  ligado: boolean;
  inicio: string;
  fim: string;
  criancas: boolean;
  chegada: boolean;
  cobrar: boolean;
  produto: { id: string; nome: string; preco: number; activo?: boolean } | null;
  /** Os restaurantes da empresa ligados a este hotel (onde aparece o separador). */
  restaurantes: string[];
  tipos: { id: string; nome: string; incluido: boolean }[];
}

/** O pequeno-almoço de uma reserva (hotel.reserva_pequeno_almoco). */
export type PequenoAlmocoReserva =
  | { ligado: false }
  | { ligado: true; incluido: boolean; do_tipo: boolean | null; excepcao: boolean; pessoas: number; na_lista_hoje: boolean; hoje: number; dias: { dia: string; tomaram: number }[] };

export interface RelatorioPequenoAlmoco {
  dia: string;
  esperados: number;
  tomaram: number;
  a_mais: number;
  cobrados: number;
  desfeitos: number;
  excepcoes: {
    quarto: string | null; tipo: "incluido" | "a_mais" | "sem_incluido"; cobrado: boolean; em: string; por: string;
    autorizado_por: string | null; sem_internet: boolean; desfeito_em: string | null; desfeito_por: string | null; motivo: string | null;
    /** Estava incluído só por uma excepção posta na reserva (e por quem). */
    por_excepcao?: boolean; excepcao_por?: string | null;
  }[];
  /** As excepções mudadas neste dia: quem incluiu ou tirou o pequeno-almoço de uma reserva (incluido nulo = como o tipo). */
  mudancas?: { quarto: string | null; hospede: string | null; incluido: boolean | null; por: string; em: string }[];
}
