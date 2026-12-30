// Contas da factura do check-out emitida sem internet (lib/contingencia.ts), sem dependências, para se provarem à parte
// (base-de-testes/contingencia/contas.test.mjs). Têm de dar exactamente o que a base dá: o hash impresso leva o total e
// o servidor grava a factura com os mesmos valores (public._contingencia_factura confere cada linha e a soma).
// O mesmo molde do BOSS Restaurante (lib/contingenciaContas.ts lá), com as linhas da estadia de hotel._linhas.

/** Um troço de noites com o mesmo preço (hotel._estadia): `liquido` é o preço da noite sem IVA. */
export interface Segmento { de: string; noites: number; preco: number; liquido: number; epoca: string | null; pessoas?: number }

/** Um extra da conta do quarto (hotel.conta_linhas não anuladas), com o preço sem IVA. */
export interface Extra { product_id: string | null; descricao: string; quantidade: number; preco: number; taxa: number; isencao: string | null }

/** A estadia como o BOSS a deu ao aparelho (hotel._contingencia_estadia). */
export interface EstadiaCopia {
  reserva_id: string;
  numero: number;
  estado: string;
  hospede: string | null;
  tipo: string;
  quarto: string | null;
  product_id: string | null;
  taxa: number;
  isencao: string | null;
  entrada: string;
  saida: string;
  /** Até onde vão os troços de noites (21 dias depois da cópia, no mínimo). */
  ate: string;
  noites: Segmento[];
  extras: Extra[];
  caucao: number;
  caucao_cliente: { id: string; nome: string; nif: string | null } | null;
}

export interface LinhaDaFactura {
  produto: string | null;
  nome: string;
  quantidade: number;
  /** Preço unitário sem IVA. */
  preco: number;
  taxa: number;
  isencao: string | null;
  subtotal: number;
  iva: number;
}

const cent = (v: number) => Math.round(v * 100) / 100;

/** hotel._iva: IVA por excesso ao cêntimo, sobre a base arredondada. */
export function ivaDe(base: number, taxa: number): number {
  return Math.ceil(Math.round(Math.round(base * 100) * taxa * 100) / 10000) / 100;
}

/** Dias entre duas datas AAAA-MM-DD. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

export function somaDias(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** hotel._noites_saida: as noites de quem sai hoje (pelo menos uma). */
export function noitesAteHoje(entrada: string, hoje: string): number {
  return Math.max(1, diasEntre(entrada, hoje));
}

const dataPt = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

function linha(produto: string | null, nome: string, quantidade: number, preco: number, taxa: number, isencao: string | null, regimeSemIva: string | null): LinhaDaFactura[] {
  const subtotal = cent(quantidade * cent(preco));
  const iva = ivaDe(subtotal, taxa);
  if (!(regimeSemIva && taxa > 0)) {
    return [{ produto, nome, quantidade, preco: cent(preco), taxa, isencao: taxa === 0 ? isencao ?? null : null, subtotal, iva }];
  }
  // Regime simplificado ou de exclusão: a linha passa a 0 % com o mesmo total (public.invoices_regime_sem_iva_na_emissao).
  // Se o total não se divide ao cêntimo pelas unidades, a última unidade leva o resto (a base aceita 1 cêntimo de folga).
  const total = cent(subtotal + iva);
  const unit = cent(total / quantidade);
  const z = (q: number, p: number, s: number): LinhaDaFactura => ({ produto, nome, quantidade: q, preco: p, taxa: 0, isencao: regimeSemIva, subtotal: s, iva: 0 });
  if (Math.abs(cent(quantidade * unit) - total) <= 0.01 || !Number.isInteger(quantidade) || quantidade < 2) return [z(quantidade, unit, total)];
  const resto = cent(total - cent((quantidade - 1) * unit));
  return [z(quantidade - 1, unit, cent((quantidade - 1) * unit)), z(1, resto, resto)];
}

/**
 * As linhas da Factura-Recibo de quem sai com `noites` noites, como hotel._linhas: primeiro as noites (pelos troços de
 * preço, cada um com as suas datas), depois os extras pela ordem em que foram lançados. Lança um erro se a cópia não
 * chegar a essas noites.
 */
export function linhasDaEstadia(e: EstadiaCopia, noites: number, regimeSemIva: string | null = null): LinhaDaFactura[] {
  const linhas: LinhaDaFactura[] = [];
  let falta = noites;
  for (const s of e.noites) {
    if (falta <= 0) break;
    const q = Math.min(falta, s.noites);
    const nome = `Alojamento · ${e.tipo}${s.pessoas ? ` · ${s.pessoas} ${s.pessoas === 1 ? "pessoa" : "pessoas"}` : ""}${e.quarto ? ` · quarto ${e.quarto}` : ""}${s.epoca ? ` · ${s.epoca}` : ""} (${dataPt(s.de)} a ${dataPt(somaDias(s.de, q))})`;
    linhas.push(...linha(e.product_id, nome, q, s.liquido, e.taxa, e.isencao, regimeSemIva));
    falta -= q;
  }
  if (falta > 0) throw new Error("A cópia desta estadia não chega a estas noites. Abra a aplicação com internet para a actualizar.");
  for (const x of e.extras) {
    if (!(x.quantidade > 0)) continue;
    linhas.push(...linha(x.product_id, x.descricao, x.quantidade, x.preco, x.taxa, x.isencao, regimeSemIva));
  }
  return linhas;
}

export function totaisDe(linhas: LinhaDaFactura[]): { subtotal: number; iva: number; total: number } {
  const subtotal = cent(linhas.reduce((s, l) => s + l.subtotal, 0));
  const iva = cent(linhas.reduce((s, l) => s + l.iva, 0));
  return { subtotal, iva, total: cent(subtotal + iva) };
}

/** O texto do hash como public.generate_invoice_hash o monta (total com duas casas, numeric(15,2)). */
export function textoDoHash(data: string, numero: string, total: number, anterior: string | null): string {
  return `${data};${numero};${total.toFixed(2)};${anterior || "0"}`;
}

/** O dia em Luanda (a data da factura). */
export function hojeLuanda(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** NIF só com letras e algarismos, como a base o compara. */
export const soNif = (v: string) => v.replace(/[^0-9A-Za-z]/g, "").toUpperCase();

/** A mesma regra de hotel.checkout_contingencia e do cliente novo: nulo se serve, senão a frase para a pessoa. */
export function problemaDoNif(nif: string, nome: string): string | null {
  const n = soNif(nif);
  if (!n) return null;
  if (n === "999999999") return "Esse é o NIF do consumidor final. Deixe o NIF em branco.";
  if (n.length < 9 || n.length > 15 || !/[0-9]/.test(n) || /^0+$/.test(n)) return "O NIF não parece válido. Confirme com o cliente: tem 9 a 14 letras e algarismos (10 algarismos numa empresa).";
  if (nome.trim().length < 2) return "Escreva o nome do cliente (pessoa ou empresa).";
  return null;
}
