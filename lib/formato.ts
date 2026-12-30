export function kz(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return `${new Intl.NumberFormat("pt-AO", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(valor)} Kz`;
}

export const quantidade = (n: number) => new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 3 }).format(n);

export const PAPEL = { gerente: "Gerente", recepcao: "Recepção", limpeza: "Limpeza" } as const;

export const FORMA = { numerario: "Numerário", multicaixa: "Multicaixa", transferencia: "Transferência" } as const;

export const ESTADO_RESERVA = {
  pendente: "Por confirmar",
  confirmada: "Confirmada",
  em_casa: "Em casa",
  saiu: "Saiu",
  cancelada: "Cancelada",
  recusada: "Recusada",
  nao_compareceu: "Não compareceu",
} as const;

export const ORIGEM = { balcao: "Balcão", telefone: "Telefone", email: "Email", online: "Online", outro: "Outro" } as const;

export const ESTADO_ITEM = { ok: "OK", falta: "Falta", avariado: "Avariado" } as const;

export const LIMPEZA = { limpo: "Limpo", sujo: "Por limpar", a_limpar: "A limpar", fora_servico: "Fora de serviço" } as const;

export const DOCUMENTO = {
  caucao: "Caução (Factura de Adiantamento)",
  recibo_caucao: "Recibo da caução",
  factura: "Factura da estadia",
  nota_credito: "Nota de Crédito (caução abatida)",
  devolucao: "Devolução da caução",
  recibo: "Recibo",
} as const;

export const DOC_IDENT = { bi: "Bilhete de Identidade", passaporte: "Passaporte", cartao_residente: "Cartão de residente", outro: "Outro" } as const;

/** Hoje em Luanda, «AAAA-MM-DD». */
export function hojeEmLuanda(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date());
}

/** Soma dias a uma data «AAAA-MM-DD». */
export function somaDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Noites entre duas datas. */
export function noites(entrada: string, saida: string): number {
  return Math.round((Date.parse(`${saida}T12:00:00Z`) - Date.parse(`${entrada}T12:00:00Z`)) / 86400000);
}

/** «12/03» ou «12/03/2027». */
export function data(dia: string | null | undefined, ano = false): string {
  if (!dia) return "";
  const [a, m, d] = dia.slice(0, 10).split("-");
  return ano ? `${d}/${m}/${a}` : `${d}/${m}`;
}

/** «sex., 12/03». */
export function diaSemana(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const semana = new Intl.DateTimeFormat("pt-AO", { weekday: "short", timeZone: "UTC" }).format(d);
  return `${semana} ${data(dia)}`;
}

export function hora(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-AO", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Luanda" }).format(new Date(iso)).replace(":", "h");
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const NIVEL_ALERTA = { atencao: "Atenção", lista_negra: "Lista negra" } as const;
export const MOTIVO_ALERTA = {
  danos: "Danos no quarto",
  nao_pagou: "Não pagou",
  comportamento: "Mau comportamento",
  barulho: "Barulho",
  furto: "Furto",
  fumar: "Fumou no quarto",
  outro: "Outro",
} as const;
export const PELO_ALERTA = { hospede: "a ficha do hóspede", documento: "o número do documento", telefone: "o telefone", email: "o email", nome: "o nome" } as const;
