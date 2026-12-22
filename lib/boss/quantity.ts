// CÓPIA de appbossao (src/lib/quantity.ts, commit 61a0896). Não alterar aqui: mudar no BOSS e copiar de novo.
// Quantidades nas linhas de venda (factura, Venda rápida, talão): aceitam casas decimais, para produtos vendidos ao
// peso ou à medida (1,2 g, 0,75 kg, 2,5 h). A base guarda até 4 casas (invoice_items.quantity numeric(15,4)); o ecrã
// aceita até 3, as mesmas que o PDF da factura mostra.

export const QTY_MAX_DECIMALS = 3;

/** O texto pode ser uma quantidade a meio de ser escrita? «1», «1,», «1,25», «,5» sim; «1,2345», «1-2» não. */
export function isQuantityDraft(raw: string): boolean {
  return new RegExp(`^\\d*([.,]\\d{0,${QTY_MAX_DECIMALS}})?$`).test(raw.trim());
}

/** «1,25» ou «1.25» → 1.25; vazio, só a vírgula ou zero → null (a quantidade tem de ser maior do que zero). */
export function parseQuantity(raw: string): number | null {
  const v = raw.trim().replace(",", ".");
  if (!v || v === "." || !isQuantityDraft(raw)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 10 ** QTY_MAX_DECIMALS) / 10 ** QTY_MAX_DECIMALS;
}

/** 3 → «3»; 1.2 → «1,2»; 0.125 → «0,125» (vírgula, sem zeros a mais). */
export function formatQuantity(value: number | string): string {
  const n = Number(value) || 0;
  return n.toLocaleString("pt-PT", { minimumFractionDigits: 0, maximumFractionDigits: QTY_MAX_DECIMALS, useGrouping: false });
}
