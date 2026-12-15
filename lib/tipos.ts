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
  /** O hotel aluga quartos por horas (opção do gerente). */
  aluguer_horas: boolean;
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
  /** Preço por hora com IVA (nulo: o tipo não se aluga por horas; nulo também para a limpeza). */
  preco_hora: number | null;
  horas_minimas: number;
  quartos: number;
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

export interface Reserva {
  id: string;
  numero: number;
  estado: EstadoReserva;
  origem: Origem;
  entrada: string;
  saida: string;
  /** Nulo nas estadias por horas. */
  noites: number | null;
  adultos: number;
  criancas: number;
  /** Nulo nas estadias por horas (essas têm `preco_hora`). */
  preco_noite: number | null;
  total: number;
  por_horas?: boolean;
  inicio?: string | null;
  fim?: string | null;
  horas?: number | null;
  preco_hora?: number | null;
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
  /** «restaurante»: veio do BOSS Restaurante (conta do quarto); só o gerente do restaurante a devolve. */
  origem?: "hotel" | "restaurante";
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
  nome: string;
  capacidade: number;
  ordem: number;
  preco_noite: number;
  noites: number;
  total: number;
  livres: number;
  quartos_livres: { id: string; nome: string; piso: string | null }[];
}

/** O relógio de uma estadia por horas: a decorrer, a terminar (10 min ou menos), terminado (até 10 min depois), excedido. */
export type Relogio = "a_decorrer" | "a_terminar" | "terminado" | "excedido";

export interface Mapa {
  de: string;
  ate: string;
  hoje: string;
  agora?: string;
  aluguer_horas?: boolean;
  quartos: { id: string; nome: string; piso: string | null; tipo_id: string; tipo: string; limpeza: Limpeza }[];
  reservas: {
    id: string; numero: number; estado: EstadoReserva; quarto_id: string | null; tipo_id: string; entrada: string; saida: string; hospede: string; pessoas: number;
    por_horas?: boolean; inicio?: string | null; fim?: string | null; horas?: number | null; relogio?: Relogio | null;
  }[];
  livres_por_dia: { tipo_id: string; tipo: string; dias: number[] }[];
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
}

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
  aluguer_horas?: boolean;
  /** Quartos alugados por horas, com o hóspede ainda lá, do fim mais próximo para o mais longe. */
  por_horas?: EstadiaHoras[];
}

export interface EstadiaHoras {
  id: string;
  numero: number;
  hospede: string;
  telefone: string | null;
  tipo: string;
  quarto_id: string | null;
  quarto: string | null;
  inicio: string;
  fim: string;
  horas: number;
  preco_hora: number;
  relogio: Relogio;
  /** Minutos que faltam até ao fim (negativo depois do fim), quando a base respondeu. */
  minutos: number;
}

/** Um quarto que se pode alugar agora por horas. */
export interface QuartoHoras {
  id: string;
  nome: string;
  piso: string | null;
  tipo_id: string;
  tipo: string;
  capacidade: number;
  preco_hora: number;
  horas_minimas: number;
  limpeza: Limpeza;
  /** Quando chega a próxima reserva por noites deste quarto (nulo: nenhuma). */
  livre_ate: string | null;
}

export interface Fecho {
  dia: string;
  dinheiro: Dinheiro;
  nao_compareceram: { id: string; numero: number; hospede: string; entrada: string; caucao: number }[];
  chegaram: number;
  sairam: number;
  em_casa: number;
  ja_fechado: boolean;
  fechado?: boolean;
  nao_compareceram_n?: number;
}

export interface FechoGuardado { dia: string; resumo: Fecho & { nao_compareceram_n?: number }; nota: string | null; fechado_em: string; por: string | null }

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
  tipos: { id: string; nome: string; capacidade: number; preco_noite: number; total: number; cabe: boolean; disponivel: boolean }[];
}

export interface PedidoFeito { numero: number; hotel: string; tipo: string; entrada: string; saida: string; noites: number; total: number; estado: "pendente" }
