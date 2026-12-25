"use client";
// Impressão dos documentos da estadia (factura do check-out, caução, recibos, notas de crédito).
// Segue `src/lib/printInvoice.ts` do BOSS:
//   · A4: o mesmo PDF da Facturação do BOSS (função generate-invoice-pdf). No computador abre-se a janela de
//     impressão; no telemóvel o PDF segue pela partilha (ou abre-se), e imprime-se a partir dele.
//   · Talão (80 ou 58 mm): o `buildReceiptHtml` do BOSS, com os dados do guiché `hotel.talao` (a recepção não lê as
//     tabelas da facturação). Moldura escondida no computador, na própria página no Android e em PDF pela partilha
//     no iPhone e nas aplicações instaladas no telemóvel.
import { supabase } from "./supabase";
import { mensagem } from "./api";
import { AGT_QR_OPTIONS, agtQrSegments } from "./boss/agt-qr";
import { displayDocumentNumber } from "./boss/documentNumber";
import { buildReceiptHtml, receiptQrContent, type ReceiptData, type ReceiptPayment, type ReceiptWidth } from "./boss/invoiceReceipt";
import { printHtmlInPage, printsWholePage } from "./boss/printInPage";
import { buildFacturaA4Html } from "./facturaA4";

/** Tamanho do papel: A4 (o normal no hotel) ou o rolo da impressora térmica. */
export type Tamanho = "a4" | "80" | "58";

export const TAMANHOS: { valor: Tamanho; nome: string }[] = [
  { valor: "a4", nome: "A4" },
  { valor: "80", nome: "Talão 80\u00a0mm" },
  { valor: "58", nome: "Talão 58\u00a0mm" },
];

const CHAVE_TAMANHO = "boss-hotel:tamanho-factura";

/** O último tamanho escolhido neste aparelho; A4 se nunca se escolheu. */
export function tamanhoGuardado(): Tamanho {
  try {
    const v = localStorage.getItem(CHAVE_TAMANHO);
    if (v === "a4" || v === "80" || v === "58") return v;
  } catch {
    /* sem armazenamento: fica o A4 */
  }
  return "a4";
}

export function guardarTamanho(t: Tamanho) {
  try {
    localStorage.setItem(CHAVE_TAMANHO, t);
  } catch {
    /* não é grave */
  }
}

/** Telemóvel ou tablet? No computador há sempre a janela de impressão do sistema. */
function eTelemovel(): boolean {
  try {
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios || /Android|Mobi/i.test(ua);
  } catch {
    return false;
  }
}

/** No iPhone, no iPad e nas aplicações instaladas no telemóvel, `print()` dentro de uma moldura não faz nada. */
function imprimeNaMoldura(): boolean {
  try {
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const instalada = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    return !ios && !(instalada && eTelemovel());
  } catch {
    return true;
  }
}

function imprimirNaMoldura(preparar: (f: HTMLIFrameElement) => void, seFalhar?: () => void) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  let limpo = false;
  const limpar = () => {
    if (limpo) return;
    limpo = true;
    frame.remove();
  };
  frame.onload = () => {
    try {
      const win = frame.contentWindow;
      if (!win) throw new Error("sem janela");
      win.addEventListener("afterprint", () => setTimeout(limpar, 500));
      win.focus();
      win.print();
    } catch {
      limpar();
      seFalhar?.();
    }
  };
  preparar(frame);
  document.body.appendChild(frame);
  setTimeout(limpar, 5 * 60 * 1000);
}

/** Entrega um PDF: partilha no telemóvel (Imprimir, impressora térmica, WhatsApp); senão abre-o ou descarrega-o. */
async function entregarPdf(file: File): Promise<void> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (eTelemovel() && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return;
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  if (!window.open(url, "_blank")) {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}

// ------------------------------------------------------------------ A4

async function erroDaFuncao(error: unknown): Promise<string> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx instanceof Response) {
    try {
      const corpo = await ctx.clone().json();
      if (corpo?.error) return String(corpo.error);
    } catch {
      /* resposta sem JSON */
    }
  }
  const m = mensagem(error);
  return /non-2xx|Edge Function/i.test(m) ? "Não foi possível preparar a factura. Tente de novo." : m;
}

async function pdfA4(invoiceId: string): Promise<File> {
  const { data, error } = await supabase().functions.invoke("generate-invoice-pdf", { body: { invoice_id: invoiceId } });
  if (error) throw new Error(await erroDaFuncao(error));
  if (data?.error) throw new Error(String(data.error));
  const bin = atob(String(data.pdf));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], String(data.filename || "documento.pdf"), { type: "application/pdf" });
}

async function imprimirA4(invoiceId: string): Promise<void> {
  const file = await pdfA4(invoiceId);
  if (eTelemovel()) {
    // Android: a moldura imprimiria o ecrã. iPhone: não imprime PDF dentro de molduras.
    await entregarPdf(file);
    return;
  }
  const url = URL.createObjectURL(file);
  let aberto = false;
  imprimirNaMoldura((f) => { f.src = url; }, () => {
    if (aberto) return;
    aberto = true;
    window.open(url, "_blank", "noopener");
  });
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}

// ------------------------------------------------------------------ talão

type PagamentoBruto = {
  source_document_no: string | null;
  source_document_date: string | null;
  credit_amount: number | string | null;
  debit_amount: number | string | null;
  doc: Parameters<typeof displayDocumentNumber>[0] | null;
};

async function dadosDoTalao(invoiceId: string): Promise<ReceiptData> {
  const { data, error } = await supabase().schema("hotel").rpc("talao", { p_invoice: invoiceId });
  if (error) throw new Error(mensagem(error));
  const bruto = data as ReceiptData & { payments_raw?: PagamentoBruto[] | null };
  const { payments_raw, ...dados } = bruto;
  if (payments_raw?.length) {
    dados.payments = payments_raw.map((p): ReceiptPayment => {
      const debito = Number(p.debit_amount) || 0;
      return {
        number: p.doc ? displayDocumentNumber(p.doc) : String(p.source_document_no ?? "-"),
        date: p.source_document_date,
        amount: debito > 0 ? debito : Number(p.credit_amount) || 0,
        credit: debito > 0,
      };
    });
  }
  try {
    const QRCode = await import("qrcode");
    dados.qrDataUrl = await QRCode.toDataURL(agtQrSegments(receiptQrContent(dados)), AGT_QR_OPTIONS);
  } catch (e) {
    console.error("QR do talão", e);
  }
  return dados;
}

async function ficheiroDoTalao(dados: ReceiptData, largura: ReceiptWidth): Promise<File> {
  const nome = `Talao ${String(dados.invoice?.full_number ?? "documento")}.pdf`;
  return ficheiroDoHtml(buildReceiptHtml(dados, largura), largura, nome);
}

/** Um documento HTML em PDF, numa só página da largura do papel (talão ou A4 feito no aparelho). */
async function ficheiroDoHtml(html: string, largura: number, nomeDoFicheiro: string): Promise<File> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${Math.round(largura * 3.78)}px;height:200px;border:0`;
  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      frame.onerror = () => reject(new Error("Não foi possível preparar o talão."));
      frame.srcdoc = html;
      document.body.appendChild(frame);
    });
    const doc = frame.contentDocument;
    if (!doc?.body) throw new Error("Não foi possível preparar o talão.");
    await Promise.all([...doc.images].map((img) => (img.complete ? null : img.decode().catch(() => null))));
    const node = doc.documentElement;
    const w = node.scrollWidth;
    const h = node.scrollHeight;
    frame.style.height = `${h}px`;
    const { toJpeg } = await import("html-to-image");
    const img = await toJpeg(node, { pixelRatio: 2.5, quality: 0.9, backgroundColor: "#ffffff", width: w, height: h });
    const { jsPDF } = await import("jspdf");
    const altura = Math.max(40, (largura * h) / w);
    const pdf = new jsPDF({ unit: "mm", format: [largura, altura], orientation: "portrait" });
    pdf.addImage(img, "JPEG", 0, 0, largura, altura);
    const nome = nomeDoFicheiro.replace(/[\\/:*?"<>|]/g, "-");
    return new File([pdf.output("blob")], nome, { type: "application/pdf" });
  } finally {
    frame.remove();
  }
}

async function imprimirTalao(invoiceId: string, largura: ReceiptWidth): Promise<void> {
  const dados = await dadosDoTalao(invoiceId);
  if (!imprimeNaMoldura()) {
    await entregarPdf(await ficheiroDoTalao(dados, largura));
    return;
  }
  const html = buildReceiptHtml(dados, largura);
  if (printsWholePage()) {
    await printHtmlInPage(html);
    return;
  }
  imprimirNaMoldura((f) => { f.srcdoc = html; });
}

/** Imprime um documento da estadia no tamanho escolhido. */
export async function imprimirDocumento(invoiceId: string, tamanho: Tamanho): Promise<void> {
  if (tamanho === "a4") return imprimirA4(invoiceId);
  return imprimirTalao(invoiceId, tamanho === "58" ? 58 : 80);
}

// ------------------------------------------------------------------ sem internet

/**
 * Imprime uma factura emitida neste aparelho sem internet (lib/contingencia.ts), com os dados já feitos: o talão do BOSS
 * ou, em A4, a folha feita no aparelho (lib/facturaA4.ts), porque o PDF da Facturação precisa do servidor.
 */
export async function imprimirSemInternet(dados: ReceiptData, tamanho: Tamanho): Promise<void> {
  const a4 = tamanho === "a4";
  const largura = a4 ? 210 : tamanho === "58" ? 58 : 80;
  const html = a4 ? buildFacturaA4Html(dados) : buildReceiptHtml(dados, largura as ReceiptWidth);
  if (!imprimeNaMoldura() || (a4 && eTelemovel())) {
    await entregarPdf(await ficheiroDoHtml(html, largura, `${a4 ? "Factura" : "Talao"} ${String(dados.invoice?.full_number ?? "documento")}.pdf`));
    return;
  }
  if (!a4 && printsWholePage()) {
    await printHtmlInPage(html);
    return;
  }
  imprimirNaMoldura((f) => { f.srcdoc = html; });
}

/** O que a impressão sem internet precisa tem de estar no aparelho antes de a rede cair: o QR e o que faz o PDF. */
export function prepararImpressaoSemRede() {
  void import("qrcode").catch(() => undefined);
  void import("html-to-image").catch(() => undefined);
  void import("jspdf").catch(() => undefined);
}
