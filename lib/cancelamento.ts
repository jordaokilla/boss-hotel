// A regra de cancelamento do hotel (migração 20270760090000_hotel_multa_cancelamento.sql): até quantas horas antes do
// check-in se cancela sem custo e quanto da caução fica como multa depois disso.
import type { RegraCancelamento } from "@/lib/tipos";

/** Prazos que se escolhem com um toque em Gestão › Hotel (outro número escreve-se à mão). */
export const PRAZOS = [24, 48, 72] as const;
/** Multas que se escolhem com um toque (outra percentagem escreve-se à mão). */
export const MULTAS = [100, 50] as const;

export function textoPrazo(horas: number): string {
  return horas === 1 ? "1 hora" : `${horas} horas`;
}

export function textoMulta(percentagem: number): string {
  if (percentagem >= 100) return "fica com a caução toda";
  if (percentagem === 50) return "fica com metade da caução";
  return `fica com ${String(percentagem).replace(".", ",")} % da caução`;
}

/** A frase para o hóspede e para a equipa; nula quando o hotel não tem regra. */
export function textoRegra(r: Pick<RegraCancelamento, "horas" | "multa_percentagem"> | null | undefined): string | null {
  if (!r || r.horas == null || r.multa_percentagem == null) return null;
  return `Cancelamento sem custo até ${textoPrazo(r.horas)} antes do check-in. Depois disso, o hotel ${textoMulta(Number(r.multa_percentagem))}.`;
}
