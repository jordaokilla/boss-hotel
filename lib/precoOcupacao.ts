// O preço de cada noite calculado no aparelho, com a cópia de hotel.copia_reservas (as mesmas regras de hotel._pessoas
// e hotel._estadia para uma reserva nova). Sem dependências: é provado contra a base em base-de-testes/ocupacao/.
import type { CopiaReservas, TrocoPreco } from "./tipos";

type TipoCopia = CopiaReservas["tipos"][number];

/** As pessoas que contam para o preço: os adultos, e as crianças se o hotel o escolheu. Pelo menos 1. */
export function pessoasDaCopia(c: CopiaReservas, adultos = 1, criancas = 0): number {
  return Math.max(1, (adultos || 1) + (c.criancas_contam ? criancas || 0 : 0));
}

/**
 * Época para esta ocupação › época + a diferença da ocupação › tabela do tipo › produto. Devolve o preço de cada noite
 * e os troços como os do BOSS (para o ecrã dizer «para 2 pessoas» e «preço por época»). É uma estimativa: o BOSS fixa o
 * preço ao receber a reserva.
 */
export function precosDaCopia(c: CopiaReservas, t: TipoCopia, noites: string[], k: number) {
  const maisAlta = (lista: { pessoas: number; preco: number }[]) =>
    k > 1 ? lista.filter((o) => o.pessoas <= k).sort((a, b) => b.pessoas - a.pessoas)[0]?.preco ?? null : null;
  const tab = maisAlta(t.ocupacao ?? []);
  const dif = tab !== null ? tab - t.preco_noite : 0;
  const naEpoca = <E extends { tipo_id: string; de: string; ate: string }>(lista: E[] | undefined, n: string) =>
    (lista ?? []).filter((e) => e.tipo_id === t.tipo_id && e.de <= n && n <= e.ate);
  const porNoite = noites.map((n) => {
    const ep = naEpoca(c.epocas, n)[0];
    const epOcup = maisAlta(naEpoca(c.epocas_ocupacao, n));
    if (epOcup !== null) return { n, preco: epOcup, ocup: true, epoca: naEpoca(c.epocas_ocupacao, n)[0].nome };
    if (ep) {
      const p = Math.round((ep.preco + dif) * 100) / 100;
      return p > 0 ? { n, preco: p, ocup: tab !== null, epoca: ep.nome } : { n, preco: ep.preco, ocup: false, epoca: ep.nome };
    }
    return tab !== null ? { n, preco: tab, ocup: true, epoca: null } : { n, preco: t.preco_noite, ocup: false, epoca: null };
  });
  const precos: TrocoPreco[] = [];
  for (const x of porNoite) {
    const ultimo = precos[precos.length - 1];
    if (ultimo && ultimo.preco === x.preco && ultimo.epoca === x.epoca && (ultimo.pessoas ?? null) === (x.ocup ? k : null)) ultimo.noites++;
    // A cópia não traz o IVA: «liquido» repete o preço (só se mostra o preço com IVA).
    else precos.push({ de: x.n, noites: 1, preco: x.preco, liquido: x.preco, epoca: x.epoca, combinado: false, ...(x.ocup ? { pessoas: k } : {}) });
  }
  return { porNoite, precos };
}
