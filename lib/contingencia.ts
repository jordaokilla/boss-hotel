"use client";
/**
 * O check-out sem internet: a Factura-Recibo da estadia sai neste aparelho (contingência) e segue para o BOSS e para a
 * AGT quando a ligação voltar. Pedido do Jordão (25/12/2026), a mesma regra do BOSS Loja e do Restaurante: DP 71/25,
 * art. 18.º (emissão offline no software validado, com a menção «Emitido em contingência, pendente de autorização», e
 * submissão posterior) e art. 17.º, n.º 5 (ao fim de 60 dias sem contacto, a emissão pára).
 *
 *  - A série é do APARELHO (lib/semRede.ts `aparelhoId`): dois aparelhos nunca repetem números. Com internet,
 *    `prepararContingencia` pede ao BOSS (função contingencia-serie → hotel.contingencia_preparar) a série já registada
 *    na AGT, o último número e hash, o que a factura impressa precisa (empresa, estabelecimento, regime de IVA), os
 *    clientes com NIF e as estadias em casa (troços de noites com o preço, extras da conta, caução).
 *  - Sem internet, `emitirSemInternet` dá o número seguinte, faz as contas como a base (lib/contingenciaContas.ts),
 *    calcula o hash encadeado (data;número;total;anterior, SHA-256, como public.generate_invoice_hash) e guarda tudo.
 *    O envio vai pela fila do aparelho (lib/semRede.ts, acção «checkout»): hotel.checkout_contingencia grava a factura
 *    tal como foi impressa, faz o check-out e abate a caução.
 *  - Sem internet é sempre uma Factura-Recibo da estadia inteira. A caução abate-se no BOSS ao chegar (Nota de Crédito
 *    sobre a Factura de Adiantamento, até ao total; o resto devolve-se). Facturar a crédito espera pela ligação.
 */
import { supabase } from "./supabase";
import { eFalhaDeRede } from "./api";
import { escrever, ler } from "./sem-rede/armazem";
import { estaLigado, marcarSemRede } from "./sem-rede/ligacao";
import { hojeLuanda, linhasDaEstadia, noitesAteHoje, textoDoHash, totaisDe, type EstadiaCopia, type LinhaDaFactura } from "./contingenciaContas";
import { AGT_QR_OPTIONS, agtQrSegments } from "./boss/agt-qr";
import { receiptQrContent, type ReceiptData } from "./boss/invoiceReceipt";
import type { Eu, Forma } from "./tipos";

export const MENCAO = "Emitido em contingência, pendente de autorização.";
const DIA = 24 * 60 * 60 * 1000;

/** sem_agt: série de uma empresa sem a AGT configurada (sem NIF ou sem chave activa): não se regista na AGT e o talão não
 *  leva a menção de contingência; no BOSS a factura fica como as outras dessa empresa (appbossao 20270640). */
interface Serie { id: string; ano: number; series_code: string; agt_series_code: string | null; sem_agt?: boolean; proximo: number; ultimoHash: string }
export interface ClienteGuardado { id: string; nome: string; nif: string }

interface Estado {
  ambito: string;
  aparelho: string;
  ligada: boolean;
  motivo: string | null;
  ultimoContacto: number;
  limiteDias: number;
  avisoHoras: number;
  series: Serie[];
  cliente: { id: string; name: string; nif: string | null } | null;
  company: ReceiptData["company"];
  settings: ReceiptData["settings"];
  establishment: ReceiptData["establishment"];
  regimeSemIva: string | null;
  clientes: ClienteGuardado[];
  estadias: EstadiaCopia[];
  /** O período sem internet em curso (art. 18.º, n.º 4): desde a primeira factura emitida sem ligação. */
  periodo: { inicio: string; primeira: string; facturas: number } | null;
  /** O BOSS recusou uma factura deste aparelho: não se emite mais nenhuma até o aparelho voltar a falar com o BOSS. */
  recusada: string | null;
}

export interface FacturaSemInternet {
  serie: string;
  numero: number;
  full_number: string;
  agt_series_code: string | null;
  /** Série sem AGT: o talão saiu sem a menção de contingência. */
  sem_agt?: boolean;
  data: string;
  feita_em: string;
  reserva: string;
  reserva_numero: number;
  hospede: string | null;
  quarto: string | null;
  noites: number;
  linhas: LinhaDaFactura[];
  subtotal: number;
  iva: number;
  total: number;
  hash: string;
  /** A caução que o aparelho conhecia e abateu (o BOSS abate a que tiver ao chegar). */
  caucao: number;
  devolver: number;
  pagamentos: { forma: Forma; valor: number }[];
  /** {id} de um cliente guardado (ou o da caução), {nome, nif} de um escrito agora, ou nulo (Consumidor final). */
  cliente: { id?: string; nome: string; nif: string | null } | null;
  aparelho: string;
  emitida_por: string | null;
  emitida_por_nome: string | null;
  periodo: { inicio: string; primeira: string; facturas: number };
}

const ambitoDe = (eu: Eu) => `${eu.company_id ?? "-"}:${eu.hotel?.id ?? "-"}`;
const chaveEstado = (eu: Eu) => `contingencia:hotel:${ambitoDe(eu)}#estado`;
const pode = (eu: Eu) => !!eu.company_id && (eu.papel === "gerente" || eu.papel === "recepcao");

async function lerEstado(eu: Eu): Promise<Estado | null> {
  return ler<Estado>("fila", chaveEstado(eu));
}

// ------------------------------------------------------------------ preparar (com internet)

interface RespostaPreparar {
  ligada: boolean;
  motivo?: string | null;
  limite_dias?: number;
  aviso_horas?: number;
  series?: { id: string; ano: number; series_code: string; agt_series_code: string | null; sem_agt?: boolean; ultimo_numero: number; ultimo_hash: string | null }[];
  cliente?: Estado["cliente"];
  company?: Estado["company"];
  settings?: Estado["settings"];
  establishment?: Estado["establishment"];
  regime_sem_iva?: string | null;
  clientes?: ClienteGuardado[];
  estadias?: EstadiaCopia[];
}

let aPreparar: Promise<void> | null = null;
let ultimaPreparacao = 0;

/**
 * Com internet (de 5 em 5 minutos, no máximo, ou já com `forcar`): a série deste aparelho registada na AGT, o último
 * número e hash, e as estadias. `temPorEnviar`: há facturas desta série ainda na fila; então o aparelho sabe mais do que
 * o BOSS e fica o número e o hash dele.
 */
export function prepararContingencia(eu: Eu, aparelho: string, temPorEnviar: (serie: string) => boolean, forcar = false): Promise<void> {
  if (!pode(eu) || !estaLigado()) return Promise.resolve();
  if (aPreparar) return aPreparar;
  if (!forcar && Date.now() - ultimaPreparacao < 5 * 60 * 1000) return Promise.resolve();
  aPreparar = (async () => {
    try {
      const { data, error } = await supabase().functions.invoke("contingencia-serie", { body: { aplicacao: "hotel", aparelho } });
      if (error) throw error;
      ultimaPreparacao = Date.now();
      await emFila(() => guardarPreparacao(eu, aparelho, data as { preparar?: RespostaPreparar | null; error?: string | null } | null, temPorEnviar));
      avisarProntidao();
      try { await navigator.storage?.persist?.(); } catch { /* o navegador decide */ }
    } catch (err) {
      if (eFalhaDeRede(err)) marcarSemRede();
    } finally {
      aPreparar = null;
    }
  })();
  return aPreparar;
}

async function guardarPreparacao(eu: Eu, aparelho: string, resposta: { preparar?: RespostaPreparar | null; error?: string | null } | null, temPorEnviar: (serie: string) => boolean) {
  const r: RespostaPreparar = resposta?.preparar ?? { ligada: false };
  const antes = await lerEstado(eu);
  const series: Serie[] = (r.series ?? []).map((s) => {
    const local = antes?.series.find((x) => x.id === s.id);
    if (local && temPorEnviar(s.id)) return { ...local, agt_series_code: s.agt_series_code, sem_agt: !!s.sem_agt };
    return { id: s.id, ano: s.ano, series_code: s.series_code, agt_series_code: s.agt_series_code, sem_agt: !!s.sem_agt, proximo: s.ultimo_numero + 1, ultimoHash: s.ultimo_hash ?? "0" };
  });
  const pendentes = series.some((s) => temPorEnviar(s.id));
  const estado: Estado = {
    ambito: ambitoDe(eu), aparelho, ligada: !!r.ligada, motivo: r.motivo ?? resposta?.error ?? null,
    ultimoContacto: Date.now(), limiteDias: r.limite_dias ?? 60, avisoHoras: r.aviso_horas ?? 48, series,
    cliente: r.cliente ?? null, company: r.company ?? null, settings: r.settings ?? null, establishment: r.establishment ?? null,
    regimeSemIva: r.regime_sem_iva ?? null, clientes: r.clientes ?? [], estadias: r.estadias ?? [],
    periodo: pendentes ? antes?.periodo ?? null : null,
    recusada: pendentes ? antes?.recusada ?? null : null,
  };
  await escrever("fila", chaveEstado(eu), estado);
}

/** O BOSS recusou uma factura deste aparelho: pára a emissão até falar outra vez com o BOSS. */
export async function marcarRecusada(eu: Eu, motivo: string | null) {
  await emFila(async () => {
    const e = await lerEstado(eu);
    if (!e) return;
    await escrever("fila", chaveEstado(eu), { ...e, recusada: motivo || "O BOSS recusou uma factura emitida sem internet." });
  });
  avisarProntidao();
}

// ------------------------------------------------------------------ pode emitir?

/** Porque é que a série ainda não está registada na AGT, e o que fazer (sem NIF e sem chave resolvem-se no BOSS). */
function motivoDaAgt(motivo: string | null): string {
  const m = motivo ?? "";
  if (/NIF/i.test(m)) return "A empresa ainda não tem NIF no BOSS. O dono ou o gestor põe-no em Configurações › Empresa (app.boss.ao); depois, abra esta aplicação outra vez com internet.";
  if (/factura[çc][aã]o electr[oó]nica|chave/i.test(m)) return "A empresa ainda não está ligada à AGT: falta importar a chave do emissor em Configurações › Empresa (app.boss.ao). Depois, abra esta aplicação outra vez com internet.";
  return `A AGT ainda não registou a série deste aparelho${m ? ` (${m.replace(/\.$/, "")})` : ""}. O BOSS tenta outra vez sozinho enquanto houver internet; se o aviso não sair em meia hora, avise o apoio do BOSS.`;
}

export interface Prontidao { pode: boolean; motivo: string | null; avisar: string | null }

const ouvintes = new Set<() => void>();
function avisarProntidao() { ouvintes.forEach((f) => f()); }
export function ouvirProntidao(f: () => void): () => void { ouvintes.add(f); return () => { ouvintes.delete(f); }; }

/** Este aparelho pode emitir a factura sem internet agora? Se não, porquê (para o ecrã mostrar). */
export async function prontidao(eu: Eu): Promise<Prontidao> {
  if (!pode(eu)) return { pode: false, motivo: "Só a recepção e o gerente fazem o check-out.", avisar: null };
  const e = await lerEstado(eu);
  if (!e) return { pode: false, motivo: "Este aparelho ainda não está preparado para facturar sem internet. Abra a aplicação com internet uma vez.", avisar: null };
  if (!e.ligada) return { pode: false, motivo: e.motivo ?? "As facturas sem internet estão desligadas neste hotel.", avisar: null };
  const ano = Number(hojeLuanda().slice(0, 4));
  const s = e.series.find((x) => x.ano === ano);
  if (!s) return { pode: false, motivo: "Este aparelho ainda não tem série para este ano. Abra a aplicação com internet.", avisar: null };
  if (!s.agt_series_code && !s.sem_agt) return { pode: false, motivo: motivoDaAgt(e.motivo), avisar: null };
  if (!e.cliente) return { pode: false, motivo: "Falta o cliente «Consumidor final» no BOSS.", avisar: null };
  const sem = Date.now() - e.ultimoContacto;
  if (sem > e.limiteDias * DIA) return { pode: false, motivo: `Há mais de ${e.limiteDias} dias sem ligação ao BOSS. A lei obriga a parar a emissão até a ligação voltar.`, avisar: null };
  if (e.recusada) return { pode: false, motivo: `O BOSS recusou uma factura emitida sem internet neste aparelho (${e.recusada.replace(/\.$/, "")}). Só se volta a emitir quando a ligação voltar. Chame o gerente.`, avisar: null };
  const avisar = sem > e.avisoHoras * 60 * 60 * 1000 ? `Este aparelho está há ${Math.floor(sem / DIA) || 1} dia(s) sem ligação ao BOSS. Ao fim de ${e.limiteDias} dias deixa de emitir.` : null;
  return { pode: true, motivo: null, avisar };
}

/** A estadia como o aparelho a guardou (nula se não estava em casa na última vez que houve ligação). */
export async function estadiaGuardada(eu: Eu, reserva: string): Promise<EstadiaCopia | null> {
  return (await lerEstado(eu))?.estadias.find((x) => x.reserva_id === reserva) ?? null;
}

/** Os clientes com NIF guardados neste aparelho (sem internet não se procura no BOSS). */
export async function clientesGuardados(eu: Eu): Promise<ClienteGuardado[]> {
  return (await lerEstado(eu))?.clientes ?? [];
}

export interface Previsao { noites: number; linhas: LinhaDaFactura[]; subtotal: number; iva: number; total: number; caucao: number; aPagar: number; devolver: number }

/** A conta de quem sai hoje, como a factura a vai ter (para o ecrã mostrar antes de emitir). */
export async function preverCheckout(eu: Eu, estadia: EstadiaCopia, hoje = hojeLuanda()): Promise<Previsao> {
  const e = await lerEstado(eu);
  if (!e) throw new Error("Este aparelho ainda não está preparado para facturar sem internet.");
  const noites = noitesAteHoje(estadia.entrada, hoje);
  const linhas = linhasDaEstadia(estadia, noites, e.regimeSemIva);
  const t = totaisDe(linhas);
  const caucao = Math.min(estadia.caucao, t.total);
  return { noites, linhas, ...t, caucao, aPagar: Math.round((t.total - caucao) * 100) / 100, devolver: Math.round(Math.max(estadia.caucao - t.total, 0) * 100) / 100 };
}

// ------------------------------------------------------------------ emitir (sem internet)

async function sha256(texto: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

let trinco: Promise<unknown> = Promise.resolve();
/** Uma emissão de cada vez (com várias abas abertas, o Web Locks do navegador, quando existe). */
function emFila<T>(f: () => Promise<T>): Promise<T> {
  const locks = (navigator as Navigator & { locks?: { request: (n: string, cb: () => Promise<unknown>) => Promise<unknown> } }).locks;
  const correr = (): Promise<T> => (locks ? (locks.request("boss-hotel-contingencia", f) as Promise<T>) : f());
  const p = trinco.then(correr, correr);
  trinco = p.catch(() => undefined);
  return p;
}

/**
 * Emite a Factura-Recibo do check-out neste aparelho, sem internet. `ultimaGuardada`: a última factura desta série que
 * ainda está na fila (para nunca repetir um número). `guardar`: põe a factura na fila ANTES de o contador avançar e de
 * imprimir (uma factura impressa nunca fica sem envio).
 */
export function emitirSemInternet(args: {
  eu: Eu; aparelho: string; estadia: EstadiaCopia; forma: Forma | null; cliente: FacturaSemInternet["cliente"];
  ultimaGuardada: (serie: string) => { numero: number; hash: string } | null; guardar: (f: FacturaSemInternet) => Promise<void>;
}): Promise<FacturaSemInternet> {
  return emFila(async () => {
    const p = await prontidao(args.eu);
    if (!p.pode) throw new Error(p.motivo ?? "Este aparelho não pode emitir facturas sem internet.");
    const e = (await lerEstado(args.eu))!;
    const agora = new Date();
    const data = hojeLuanda(agora);
    const serie = e.series.find((x) => x.ano === Number(data.slice(0, 4)))!;
    const ultima = args.ultimaGuardada(serie.id);
    if (ultima && ultima.numero >= serie.proximo) {
      serie.proximo = ultima.numero + 1;
      serie.ultimoHash = ultima.hash;
    }
    const prev = await preverCheckout(args.eu, args.estadia, data);
    if (prev.total <= 0) throw new Error("Não há nada a facturar nesta estadia.");
    if (prev.aPagar > 0 && !args.forma) throw new Error("Escolha como o hóspede pagou.");
    const numero = serie.proximo;
    const fullNumber = `FR ${serie.series_code}/${numero}`;
    const hash = await sha256(textoDoHash(data, fullNumber, prev.total, serie.ultimoHash));
    const periodo = e.periodo ?? { inicio: agora.toISOString(), primeira: fullNumber, facturas: 0 };
    periodo.facturas += 1;
    const f: FacturaSemInternet = {
      serie: serie.id, numero, full_number: fullNumber, agt_series_code: serie.agt_series_code, sem_agt: !!serie.sem_agt, data, feita_em: agora.toISOString(),
      reserva: args.estadia.reserva_id, reserva_numero: args.estadia.numero, hospede: args.estadia.hospede, quarto: args.estadia.quarto,
      noites: prev.noites, linhas: prev.linhas, subtotal: prev.subtotal, iva: prev.iva, total: prev.total, hash,
      caucao: prev.caucao, devolver: prev.devolver,
      pagamentos: prev.aPagar > 0 && args.forma ? [{ forma: args.forma, valor: prev.aPagar }] : [],
      cliente: args.estadia.caucao > 0 && args.estadia.caucao_cliente ? args.estadia.caucao_cliente : args.cliente,
      aparelho: args.aparelho, emitida_por: args.eu.user_id, emitida_por_nome: args.eu.nome, periodo: { ...periodo },
    };
    await args.guardar(f);
    serie.proximo = numero + 1;
    serie.ultimoHash = hash;
    e.periodo = periodo;
    // A estadia já saiu neste aparelho: não volta a aparecer para outro check-out até a cópia ser renovada.
    e.estadias = e.estadias.filter((x) => x.reserva_id !== args.estadia.reserva_id);
    await escrever("fila", chaveEstado(args.eu), e);
    return f;
  });
}

/** Os dados da factura impressa (a forma do talão do BOSS), com o QR da AGT. Servem o talão e o A4. */
export async function dadosDaFacturaSemInternet(eu: Eu, f: FacturaSemInternet): Promise<ReceiptData> {
  const e = await lerEstado(eu);
  const dados = {
    invoice: {
      document_type: "FR", status: "issued", invoice_number: f.numero, full_number: f.full_number,
      invoice_series: { agt_series_code: f.agt_series_code }, issue_date: f.data, currency: "AOA",
      subtotal: f.subtotal, total_vat: f.iva, total: f.total, retention_rate: 0, hash: f.hash, notes: f.sem_agt ? null : MENCAO,
      external_reference: `Reserva n.º ${f.reserva_numero}${f.quarto ? ` · quarto ${f.quarto}` : ""}`,
    },
    items: f.linhas.map((l) => ({
      description: l.nome, quantity: l.quantidade, unit_price: l.preco, vat_rate: l.taxa, discount_percent: 0,
      tax_exemption_code: l.isencao, subtotal: l.subtotal, vat_amount: l.iva, total: Math.round((l.subtotal + l.iva) * 100) / 100,
    })),
    company: e?.company ?? null,
    settings: e?.settings ?? null,
    establishment: e?.establishment ?? null,
    client: f.cliente ? { name: f.cliente.nome, nif: f.cliente.nif } : e?.cliente ? { name: e.cliente.name, nif: e.cliente.nif } : null,
    issuedByName: f.emitida_por_nome,
  } as ReceiptData;
  try {
    const QRCode = await import("qrcode");
    dados.qrDataUrl = await QRCode.toDataURL(agtQrSegments(receiptQrContent(dados)), AGT_QR_OPTIONS);
  } catch (err) {
    console.error("QR da factura sem internet", err);
  }
  return dados;
}

/** O período sem internet chegou ao BOSS (art. 18.º, n.º 4). Sem resposta, fica para a próxima factura enviada. */
export async function registarPeriodo(f: FacturaSemInternet) {
  await supabase().schema("hotel").rpc("contingencia_periodo", {
    p_aparelho: f.aparelho, p_inicio: f.periodo.inicio, p_fim: f.feita_em, p_primeira: f.periodo.primeira, p_ultima: f.full_number,
    p_facturas: f.periodo.facturas,
  }).then(() => undefined, () => undefined);
}
