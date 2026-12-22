# Cópias do BOSS

Estes ficheiros são cópias do repositório `appbossao` (commit `61a0896`), para o talão dos documentos do hotel sair
exactamente como o da Venda rápida do BOSS (texto legal, hash, número do certificado, QR da AGT, meio de pagamento e
quem emitiu).

Não se alteram aqui. Quando o talão do BOSS mudar, copiam-se de novo:

| Ficheiro aqui | Origem no appbossao |
| --- | --- |
| `invoiceReceipt.ts` | `src/lib/invoiceReceipt.ts` (só mudam os caminhos das importações) |
| `documentNumber.ts` | `src/lib/documentNumber.ts` |
| `deliveryNote.ts` | `src/lib/deliveryNote.ts` (linhas 1 a 29) |
| `quantity.ts` | `src/lib/quantity.ts` |
| `paymentMethods.ts` | `src/lib/paymentMethods.ts` |
| `printInPage.ts` | `src/lib/printInPage.ts` (impressão do talão no Android) |
| `certificate.ts` | `supabase/functions/_shared/agt/certificate.ts` |
| `agt-qr.ts` | `supabase/functions/_shared/agt/qr.ts` |
| `vat-exemptions.ts` | `supabase/functions/_shared/vat-exemptions.ts` |
| `establishment-core.ts` | `supabase/functions/_shared/establishment-core.ts` (a morada do estabelecimento no talão) |
