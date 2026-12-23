"use client";
/**
 * O hotel sem internet: liga a peça comum (lib/sem-rede) às funções do esquema `hotel`.
 *
 *  - Âmbito: as cópias e a fila são da pessoa e do hotel (estabelecimento).
 *  - Leituras com cópia: Hoje, saldos, problemas, limpeza, lista da verificação, reservas dos próximos 60 dias, mapa,
 *    ficha de cada reserva aberta, e a cópia para reservar (tipos, preços, quartos e reservas de 120 dias).
 *  - Acções que se fazem sem internet: marcar a limpeza, verificar o quarto, o check-in de uma reserva confirmada com
 *    quarto atribuído (a ficha das chegadas do dia fica copiada) e, no aparelho escolhido pelo gerente, reservas
 *    provisórias. Tudo o resto (check-out, caução, contas, facturas) precisa de ligação.
 */
import { api, eFalhaDeRede, type DadosFicha, type DadosReserva } from "./api";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import { hojeEmLuanda, somaDias } from "./formato";
import { ambitoActual, apagarCopias, definirAmbito, guardarCopia } from "./sem-rede/copias";
import { apagarFila, definirFalhaDeRede, definirSessaoTerminada, fazer, mudouAmbito, porEnviar, registarEnviador, filaActual, type Accao, type RespostaEnvio } from "./sem-rede/fila";
import { definirSonda, estaLigado } from "./sem-rede/ligacao";
import { lerComCopia } from "./sem-rede/react";
import type { Conta, CopiaReservas, Disponibilidade, Eu, EstadoItem, Limpeza, Painel, QuartoLimpeza, Reserva, RespostaSemRede } from "./tipos";

// ------------------------------------------------------------------ aparelho e âmbito

const CHAVE_APARELHO = "boss-hotel-aparelho";
const CHAVE_EU = "boss-hotel-eu";

/** O número deste aparelho (fica no navegador; serve para o gerente escolher o aparelho das reservas). */
export function aparelhoId(): string {
  try {
    let id = localStorage.getItem(CHAVE_APARELHO);
    if (!id) {
      id = typeof crypto.randomUUID === "function" ? crypto.randomUUID()
        : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
      localStorage.setItem(CHAVE_APARELHO, id);
    }
    return id;
  } catch {
    return "00000000-0000-4000-8000-000000000000";
  }
}

/** A última ficha da pessoa (para abrir a aplicação sem internet). Só a de quem está com a sessão aberta. */
export function guardarEu(eu: Eu) {
  try { localStorage.setItem(CHAVE_EU, JSON.stringify({ eu, em: Date.now() })); } catch { /* sem armazenamento */ }
}

export function euGuardado(userId: string): Eu | null {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_EU) ?? "null") as { eu: Eu; em: number } | null;
    if (!v || v.eu.user_id !== userId || Date.now() - v.em > 3 * 24 * 60 * 60 * 1000) return null;
    return v.eu;
  } catch {
    return null;
  }
}

const ambitoDe = (eu: Eu) => `hotel:${eu.user_id}:${eu.hotel?.id ?? eu.company_id ?? "-"}`;

let preparado: string | null = null;

/** Chamado quando a sessão fica pronta: âmbito, sonda, enviadores e as cópias de que o ecrã vai precisar. */
export function prepararSemRede(eu: Eu) {
  guardarEu(eu);
  const ambito = ambitoDe(eu);
  definirFalhaDeRede(eFalhaDeRede);
  definirSessaoTerminada((e) => /sessão terminou|JWT|token/i.test(String((e as Error)?.message ?? e)));
  definirSonda(async () => {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 5000);
    try {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_KEY }, cache: "no-store", signal: c.signal });
      return r.status < 500;
    } finally {
      clearTimeout(t);
    }
  });
  if (preparado !== ambito) {
    preparado = ambito;
    definirAmbito(ambito);
    void mudouAmbito();
  }
  void aquecer(eu);
}

/** Ao sair da conta: as cópias e a fila desta pessoa saem do aparelho. */
export async function limparSemRede() {
  // Primeiro tira-se o âmbito (uma leitura ainda a chegar do servidor já não grava nada) e só depois se apaga.
  const ambito = ambitoActual();
  definirAmbito(null);
  await apagarCopias(ambito);
  await apagarFila(ambito);
  preparado = null;
  try { localStorage.removeItem(CHAVE_EU); } catch { /* nada */ }
}

/** Quantas acções estão por enviar (para avisar antes de sair da conta). */
export function quantasPorEnviar(): number {
  return porEnviar().length;
}

// ------------------------------------------------------------------ leituras com cópia

export const CHAVES = {
  painel: "painel",
  saldos: "saldos",
  problemas: "problemas",
  limpeza: "limpeza",
  itens: "verificacao-itens",
  reservas: "reservas-60",
  copiaReservas: "copia-reservas",
  avisos: "avisos-sem-rede",
  conta: (id: string) => `conta:${id}`,
  mapa: (de: string, dias: number) => `mapa:${de}:${dias}`,
};

export function comCopia<T>(chave: string, ler: () => Promise<T>) {
  return lerComCopia(chave, ler, eFalhaDeRede);
}

let ultimoAquecer = 0;

/** Com ligação, actualiza as cópias dos ecrãs principais (no máximo de 5 em 5 minutos). */
async function aquecer(eu: Eu) {
  if (!estaLigado() || Date.now() - ultimoAquecer < 5 * 60 * 1000) return;
  ultimoAquecer = Date.now();
  const hoje = hojeEmLuanda();
  const leituras: [string, () => Promise<unknown>][] = [
    [CHAVES.limpeza, () => api.limpeza()],
    [CHAVES.itens, () => api.verificacaoItens()],
  ];
  if (eu.papel === "gerente" || eu.papel === "recepcao") {
    leituras.push(
      [CHAVES.painel, () => api.painel()],
      [CHAVES.saldos, () => api.saldosPorPagar()],
      [CHAVES.problemas, () => api.problemasAbertos()],
      [CHAVES.reservas, () => api.reservas(hoje, somaDias(hoje, 60), ["confirmada", "em_casa"])],
      [CHAVES.copiaReservas, () => api.copiaReservas(aparelhoId())],
    );
  }
  for (const [chave, ler] of leituras) {
    try { await comCopia(chave, ler); } catch { /* fica a cópia anterior */ }
  }
  // A ficha das chegadas do dia com quarto atribuído: sem internet ainda se faz o check-in delas.
  if (eu.papel === "gerente" || eu.papel === "recepcao") {
    try {
      const { dados: painel, copiaEm } = await comCopia(CHAVES.painel, () => api.painel());
      if (copiaEm === null) {
        for (const c of (painel as Painel).chegadas.filter((x) => x.quarto)) {
          try { await comCopia(CHAVES.conta(c.id), () => api.conta(c.id)); } catch { /* fica a anterior */ }
        }
      }
    } catch { /* sem painel */ }
  }
}

// ------------------------------------------------------------------ enviadores

const ESTADO_FILA: Record<RespostaSemRede["estado"], RespostaEnvio["estado"]> = {
  feito: "feito",
  ultrapassado: "aviso",
  quarto_mudado: "aviso",
  sem_lugar: "recusado",
  recusado: "recusado",
};

const resposta = (r: RespostaSemRede): RespostaEnvio => ({ estado: ESTADO_FILA[r.estado], mensagem: r.mensagem, resultado: r });

export interface ArgsLimpeza { quarto: string; estado: Limpeza; nome: string }
export interface ArgsVerificar { quarto: string; nome: string; respostas: { item: string; estado: EstadoItem; nota: string | null }[]; nota: string | null }
export interface ArgsCheckin { reserva: string; p: DadosFicha; resumo: { hospede: string; quarto: string | null } }
export interface ArgsReserva { p: DadosReserva; resumo: { hospede: string; tipo: string; quarto: string | null; total: number } }

registarEnviador("limpeza_marcar", async (a) => {
  const x = a as Accao<ArgsLimpeza>;
  return resposta(await api.limpezaSemRede(x.id, x.args.quarto, x.args.estado, x.feita_em, aparelhoId()));
});
registarEnviador("limpeza_verificar", async (a) => {
  const x = a as Accao<ArgsVerificar>;
  return resposta(await api.limpezaVerificarSemRede(x.id, x.args.quarto, x.args.respostas, x.args.nota, x.feita_em, aparelhoId()));
});
registarEnviador("reserva", async (a) => {
  const x = a as Accao<ArgsReserva>;
  return resposta(await api.reservaSemRede(x.id, x.args.p, x.feita_em, aparelhoId()));
});

registarEnviador("checkin", async (a) => {
  const x = a as Accao<ArgsCheckin>;
  return resposta(await api.checkinSemRede(x.id, x.args.reserva, x.args.p, x.feita_em, aparelhoId()));
});

const LIMPEZA_TEXTO: Record<Limpeza, string> = { limpo: "limpo", sujo: "por limpar", a_limpar: "a limpar", fora_servico: "fora de serviço" };

/** Marca a limpeza (com ou sem internet). `quartos`: a lista nova quando a base respondeu logo. */
export async function marcarLimpeza(q: QuartoLimpeza, estado: Limpeza) {
  const r = await fazer<ArgsLimpeza>("limpeza_marcar", { quarto: q.id, estado, nome: q.nome }, `Quarto ${q.nome} ${LIMPEZA_TEXTO[estado]}`);
  return { ...r, quartos: (r.resposta?.resultado as { quartos?: QuartoLimpeza[] } | undefined)?.quartos ?? null };
}

export async function verificarQuarto(q: QuartoLimpeza, respostas: ArgsVerificar["respostas"], nota: string | null) {
  const problemas = respostas.filter((r) => r.estado !== "ok").length;
  const r = await fazer<ArgsVerificar>("limpeza_verificar", { quarto: q.id, nome: q.nome, respostas, nota },
    `Quarto ${q.nome} limpo e verificado${problemas ? ` (${problemas} ${problemas === 1 ? "problema" : "problemas"})` : ""}`);
  return { ...r, problemas, quartos: (r.resposta?.resultado as { quartos?: QuartoLimpeza[] } | undefined)?.quartos ?? null };
}

export async function reservarSemRede(args: ArgsReserva) {
  const { p, resumo } = args;
  const r = await fazer<ArgsReserva>("reserva", args, `Reserva de ${resumo.hospede}, ${p.entrada.slice(8, 10)}/${p.entrada.slice(5, 7)} a ${p.saida.slice(8, 10)}/${p.saida.slice(5, 7)}`);
  return { ...r, reserva: (r.resposta?.resultado as { reserva?: Reserva | null } | undefined)?.reserva ?? null };
}

/**
 * Check-in sem internet de uma reserva confirmada com quarto atribuído: fica na fila e a cópia da ficha passa a
 * «em casa», para o ecrã mostrar o que a recepção fez. Com internet, usa-se o check-in de sempre.
 */
export async function checkinSemRede(c: Conta, p: DadosFicha) {
  const args: ArgsCheckin = { reserva: c.id, p: { ...p, quarto_id: c.quarto_id }, resumo: { hospede: c.hospede.nome, quarto: c.quarto } };
  const r = await fazer<ArgsCheckin>("checkin", args, `Check-in de ${c.hospede.nome}${c.quarto ? `, quarto ${c.quarto}` : ""}`);
  if (!r.resposta) await guardarCopia(CHAVES.conta(c.id), { ...c, estado: "em_casa" });
  return r;
}

/** Os check-ins deste aparelho ainda por enviar. */
export function checkinsPorEnviar(fila: Accao[] = filaActual()): Accao<ArgsCheckin>[] {
  return porEnviar(fila).filter((a) => a.tipo === "checkin") as Accao<ArgsCheckin>[];
}

// ------------------------------------------------------------------ o que está por enviar, no ecrã

/** A lista da limpeza com o que está por enviar já aplicado (o ecrã mostra o que a pessoa fez). */
export function comPendentesLimpeza(lista: QuartoLimpeza[], fila: Accao[] = filaActual()): QuartoLimpeza[] {
  const pend = porEnviar(fila).filter((a) => a.tipo === "limpeza_marcar" || a.tipo === "limpeza_verificar");
  if (pend.length === 0) return lista;
  return lista.map((q) => {
    let x = q;
    for (const a of pend) {
      const args = a.args as ArgsLimpeza | ArgsVerificar;
      if (args.quarto !== q.id) continue;
      x = { ...x, limpeza: a.tipo === "limpeza_verificar" ? "limpo" : (args as ArgsLimpeza).estado, limpeza_em: a.feita_em, por_enviar: true } as QuartoLimpeza;
    }
    return x;
  });
}

/** As reservas provisórias deste aparelho (por enviar). */
export function reservasPorEnviar(fila: Accao[] = filaActual()): Accao<ArgsReserva>[] {
  return porEnviar(fila).filter((a) => a.tipo === "reserva") as Accao<ArgsReserva>[];
}

/**
 * O que está livre para reservar, calculado no aparelho com a cópia (as mesmas regras de hotel.disponibilidade e
 * hotel._livres), contando também as reservas provisórias ainda por enviar.
 *
 * Quartos partilhados: um tipo que «usa os quartos de» outro vende os quartos desse grupo. Cada reserva gasta um quarto
 * do grupo do seu quarto, ou, sem quarto, do grupo do tipo reservado. Num tipo com limite por noite, o limite menos as
 * suas reservas também conta.
 */
export function disponibilidadeLocal(c: CopiaReservas, entrada: string, saida: string, provisorias: Accao<ArgsReserva>[]): Disponibilidade[] {
  const noitesLista: string[] = [];
  for (let d = entrada; d < saida; d = somaDias(d, 1)) noitesLista.push(d);
  const grupoDoTipo = new Map(c.tipos.map((t) => [t.tipo_id, t.usa_quartos_de ?? t.tipo_id]));
  const tipoDoQuarto = new Map(c.quartos.map((q) => [q.id, q.tipo_id]));
  const reservas = [
    ...c.reservas.map((r) => ({ ...r, tipo_reservado: r.tipo_reservado ?? r.tipo_id })),
    ...provisorias.map((a) => {
      const quarto = a.args.p.quarto_id ?? null;
      const tipo = a.args.p.tipo_id;
      return { id: a.id, quarto_id: quarto, tipo_reservado: tipo, entrada: a.args.p.entrada, saida: a.args.p.saida,
               tipo_id: (quarto ? tipoDoQuarto.get(quarto) : undefined) ?? grupoDoTipo.get(tipo) ?? tipo };
    }),
  ];
  return c.tipos.map((t) => {
    const grupo = t.usa_quartos_de ?? t.tipo_id;
    const limite = t.usa_quartos_de ? t.limite_noite ?? null : null;
    const quartosTipo = c.quartos.filter((q) => q.tipo_id === grupo);
    const livres = noitesLista.length === 0 ? 0 : Math.min(...noitesLista.map((n) => {
      const naNoite = reservas.filter((r) => r.entrada <= n && n < r.saida);
      const noGrupo = quartosTipo.length - naNoite.filter((r) => r.tipo_id === grupo).length;
      if (limite === null) return noGrupo;
      return Math.min(noGrupo, limite - naNoite.filter((r) => r.tipo_reservado === t.tipo_id && r.tipo_id === grupo).length);
    }));
    const quartosLivres = quartosTipo.filter((q) => !reservas.some((r) => r.quarto_id === q.id && r.entrada < saida && entrada < r.saida));
    // O preço de cada noite: o da época que a cobre (com a cópia), senão o de sempre. É uma estimativa: o BOSS fixa-o ao confirmar.
    const precoNoite = (n: string) => c.epocas?.find((e) => e.tipo_id === t.tipo_id && e.de <= n && n <= e.ate)?.preco ?? t.preco_noite;
    return {
      tipo_id: t.tipo_id, nome: t.nome, capacidade: t.capacidade, ordem: t.ordem,
      preco_noite: noitesLista.length ? precoNoite(noitesLista[0]) : t.preco_noite,
      noites: noitesLista.length, total: noitesLista.reduce((soma, n) => soma + precoNoite(n), 0), livres: Math.max(livres, 0),
      quartos_livres: quartosLivres.map((q) => ({ id: q.id, nome: q.nome, piso: q.piso })),
    };
  });
}
