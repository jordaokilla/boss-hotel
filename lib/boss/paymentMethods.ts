// CÓPIA de appbossao (src/lib/paymentMethods.ts, commit 61a0896). Não alterar aqui: mudar no BOSS e copiar de novo.
// Meios de pagamento (códigos da AGT, os mesmos dos recibos e de `invoice_payments.payment_method`).
// Os nomes são os do PDF A4 (`PAYMENT_METHOD_LABELS` em generate-invoice-pdf) e do Fluxo de caixa
// (`sync_invoice_payment_totals`).

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  NU: "Numerário",
  MB: "Multicaixa",
  TB: "Transferência bancária",
  CD: "Cartão de débito",
  CC: "Cartão de crédito",
  CH: "Cheque",
  CS: "Compensação",
  OU: "Outro",
};

/** Venda rápida: os meios que se escolhem ao facturar. Só o numerário dá troco. */
export const POS_PAYMENT_METHODS = [
  { value: "NU", label: "Numerário" },
  { value: "MB", label: "Multicaixa" },
  { value: "TB", label: "Transferência" },
] as const;

export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number]["value"];

export const paymentMethodLabel = (code: string | null | undefined) =>
  code ? PAYMENT_METHOD_LABELS[code] ?? null : null;
