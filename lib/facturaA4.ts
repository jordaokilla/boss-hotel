// A factura em A4 feita no aparelho, para o check-out sem internet (lib/contingencia.ts). Com internet, o A4 é o PDF
// da Facturação do BOSS (generate-invoice-pdf); sem internet não há servidor, por isso a folha monta-se aqui com os
// mesmos dados do talão (ReceiptData): emitente, cliente e NIF, linhas, resumo do IVA, menção de contingência, os 4
// caracteres do hash, o certificado do programa e o QR da AGT.
import { displayDocumentNumber } from "./boss/documentNumber";
import { VAT_EXEMPTION_MAP } from "./boss/vat-exemptions";
import { formatQuantity } from "./boss/quantity";
import { BOSS_AGT_CERTIFICATE } from "./boss/certificate";
import { documentIssuerContact } from "./boss/establishment-core";
import { escapeHtml, type ReceiptData } from "./boss/invoiceReceipt";

const NUMERO = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kz = (v: unknown) => `${NUMERO.format(Number(v) || 0)} Kz`;
const dataDoc = (v: string) => { const [y, m, d] = String(v).slice(0, 10).split("-"); return y && m && d ? `${d}-${m}-${y}` : String(v); };

export function buildFacturaA4Html(data: ReceiptData): string {
  const { invoice, items, company, settings, client } = data;
  const numero = displayDocumentNumber(invoice);
  const contacto = documentIssuerContact(company, settings, data.establishment);
  const nifCliente = client?.nif && client.nif !== "999999999" ? client.nif : "Consumidor final";
  const hash4 = invoice.hash ? String(invoice.hash).substring(0, 4) : "0000";
  const porTaxa = new Map<number, { base: number; iva: number }>();
  for (const it of items) {
    const t = Number(it.vat_rate) || 0;
    const r = porTaxa.get(t) ?? { base: 0, iva: 0 };
    r.base += Number(it.subtotal) || 0;
    r.iva += Number(it.vat_amount) || 0;
    porTaxa.set(t, r);
  }
  const isencoes = [...new Set(items.filter((it) => !(Number(it.vat_rate) || 0) && it.tax_exemption_code).map((it) => String(it.tax_exemption_code)))].sort();
  const linhas = items.map((it) => {
    const taxa = Number(it.vat_rate) || 0;
    return `<tr><td>${escapeHtml(it.description)}</td><td class="n">${escapeHtml(formatQuantity(it.quantity))}</td><td class="n">${escapeHtml(kz(it.unit_price))}</td>
      <td class="n">${taxa}%${!taxa && it.tax_exemption_code ? ` (${escapeHtml(it.tax_exemption_code)})` : ""}</td><td class="n">${escapeHtml(kz(it.total))}</td></tr>`;
  }).join("");
  const resumo = [...porTaxa.entries()].sort((a, b) => a[0] - b[0])
    .map(([t, v]) => `<tr><td>IVA ${t}%</td><td class="n">${escapeHtml(kz(v.base))}</td><td class="n">${escapeHtml(kz(v.iva))}</td></tr>`).join("");
  const morada = [contacto.address, contacto.city && !contacto.address.toLowerCase().includes(contacto.city.toLowerCase()) ? contacto.city : "", contacto.phone ? `Tel. ${contacto.phone}` : ""].filter(Boolean);

  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Factura-Recibo ${escapeHtml(numero)}</title>
<style>
  @page { size: A4; margin: 14mm 14mm 16mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; color: #111; }
  body { width: 182mm; margin: 0 auto; font: 10.5pt/1.4 Helvetica, Arial, sans-serif; }
  .topo { display: flex; justify-content: space-between; gap: 10mm; align-items: flex-start; }
  .nome { font-size: 14pt; font-weight: 700; }
  .doc { text-align: right; }
  .doc .tipo { font-size: 15pt; font-weight: 700; text-transform: uppercase; }
  .doc .num { font-size: 12pt; font-weight: 700; }
  .caixa { border: 1px solid #999; border-radius: 2mm; padding: 3mm 4mm; margin-top: 6mm; }
  .contingencia { border: 1.5px solid #111; font-weight: 700; text-align: center; padding: 2.5mm; margin-top: 5mm; }
  table { width: 100%; border-collapse: collapse; margin-top: 5mm; }
  th { text-align: left; font-size: 9pt; text-transform: uppercase; border-bottom: 1.5px solid #111; padding: 1.5mm 1mm; }
  td { border-bottom: 1px solid #ddd; padding: 1.8mm 1mm; vertical-align: top; }
  .n { text-align: right; white-space: nowrap; }
  .fim { display: flex; justify-content: space-between; gap: 10mm; margin-top: 5mm; align-items: flex-start; }
  .totais { width: 75mm; }
  .totais div { display: flex; justify-content: space-between; padding: 1mm 0; }
  .total { font-size: 13pt; font-weight: 700; border-top: 1.5px solid #111; margin-top: 1mm; padding-top: 2mm !important; }
  .qr img { width: 32mm; height: 32mm; }
  .peq { font-size: 8.5pt; color: #333; }
  .rodape { margin-top: 8mm; text-align: center; }
</style></head><body>
  <div class="topo">
    <div>
      <div class="nome">${escapeHtml(company?.name || "")}</div>
      ${contacto.establishmentName ? `<div>${escapeHtml(contacto.establishmentName)}</div>` : ""}
      ${company?.nif ? `<div>NIF ${escapeHtml(company.nif)}</div>` : ""}
      ${morada.map((t) => `<div>${escapeHtml(t)}</div>`).join("")}
    </div>
    <div class="doc">
      <div class="tipo">Factura-Recibo</div>
      <div class="num">${escapeHtml(numero)}</div>
      <div>Data: ${escapeHtml(dataDoc(invoice.issue_date))}</div>
      <div class="peq">Original</div>
    </div>
  </div>
  <div class="caixa">
    <div><strong>Cliente:</strong> ${escapeHtml(client?.name || "Consumidor final")}</div>
    <div><strong>NIF:</strong> ${escapeHtml(nifCliente)}</div>
    ${invoice.external_reference ? `<div><strong>Referência:</strong> ${escapeHtml(invoice.external_reference)}</div>` : ""}
    ${data.issuedByName ? `<div><strong>Emitido por:</strong> ${escapeHtml(data.issuedByName)}</div>` : ""}
  </div>
  ${invoice.notes ? `<div class="contingencia">${escapeHtml(invoice.notes)}</div>` : ""}
  <table>
    <thead><tr><th>Descrição</th><th class="n">Qtd.</th><th class="n">Preço s/ IVA</th><th class="n">IVA</th><th class="n">Total</th></tr></thead>
    <tbody>${linhas}</tbody>
  </table>
  <div class="fim">
    <div>
      <table style="width:90mm;margin-top:0"><thead><tr><th>Resumo do IVA</th><th class="n">Base</th><th class="n">IVA</th></tr></thead><tbody>${resumo}</tbody></table>
      ${isencoes.map((c) => `<div class="peq">${escapeHtml(c)} - ${escapeHtml(VAT_EXEMPTION_MAP[c] || "Motivo de isenção")}</div>`).join("")}
    </div>
    <div class="totais">
      <div><span>Subtotal</span><span>${escapeHtml(kz(invoice.subtotal))}</span></div>
      <div><span>IVA</span><span>${escapeHtml(kz(invoice.total_vat))}</span></div>
      <div class="total"><span>Total</span><span>${escapeHtml(kz(invoice.total))}</span></div>
    </div>
  </div>
  <div class="fim">
    <div class="peq">${escapeHtml(hash4)} - Processado por programa validado n.º ${escapeHtml(BOSS_AGT_CERTIFICATE)} - BOSS<br>Os bens e/ou serviços foram colocados à disposição do adquirente na data do documento.</div>
    ${data.qrDataUrl ? `<div class="qr"><img src="${data.qrDataUrl}" alt="QR do documento"></div>` : ""}
  </div>
  <div class="rodape peq">Obrigado pela preferência · Emitido com o BOSS · boss.ao</div>
</body></html>`;
}
