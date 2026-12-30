"use client";
import Link from "next/link";
import { useState } from "react";
import { BadgeCheck, Ban, BedDouble, CloudOff, CreditCard, LogOut, Percent, TrendingDown, Undo2, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { hora, kz } from "@/lib/formato";
import type { Ocorrencia, TipoOcorrencia } from "@/lib/tipos";
import { Erro, useAccao } from "@/components/comum";

export const TIPO_OCORRENCIA: Record<TipoOcorrencia, { nome: string; Icone: typeof Ban }> = {
  limite_desconto: { nome: "Desconto da recepção alterado", Icone: Percent },
  preco_abaixo: { nome: "Preço abaixo da tabela", Icone: TrendingDown },
  caucao_devolvida: { nome: "Caução devolvida", Icone: Undo2 },
  a_credito: { nome: "Check-out a crédito", Icone: CreditCard },
  saida_antecipada: { nome: "Saída antes do previsto", Icone: LogOut },
  conta_anulada: { nome: "Lançamento anulado", Icone: Ban },
  sem_internet: { nome: "Factura sem internet", Icone: CloudOff },
  quarto_usado: { nome: "Quarto usado sem hóspede", Icone: BedDouble },
  caixa_diferenca: { nome: "Diferença na caixa", Icone: Wallet },
};

/** «27/12 às 14h05», com o dia de Luanda. */
function quando(iso: string): string {
  const d = new Intl.DateTimeFormat("pt-AO", { day: "2-digit", month: "2-digit", timeZone: "Africa/Luanda" }).format(new Date(iso));
  return `${d} às ${hora(iso)}`;
}

function valor(o: Ocorrencia): string | null {
  if (o.valor === null || o.valor === undefined) return null;
  if (o.tipo === "saida_antecipada") return o.valor === 1 ? "1 noite" : `${o.valor} noites`;
  if (o.tipo === "limite_desconto") return `${String(o.valor).replace(".", ",")} %`;
  if (o.tipo === "caixa_diferenca") return `${o.valor < 0 ? "−" : "+"} ${kz(Math.abs(o.valor))}`;
  return kz(o.valor);
}

/**
 * Lista do que ficou para o gerente conferir. `podeConferir`: só o gerente marca como conferido (e nunca o que ele
 * próprio fez, a não ser que seja o dono: a base decide e diz porquê).
 */
export function ListaParaConferir({ lista, podeConferir, onConferida }: {
  lista: Ocorrencia[];
  podeConferir: boolean;
  onConferida?: (o: Ocorrencia) => void;
}) {
  const a = useAccao();
  const [aberta, setAberta] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  return (
    <ul className="card divide-y divide-line">
      {lista.map((o) => {
        const t = TIPO_OCORRENCIA[o.tipo] ?? { nome: "Para conferir", Icone: Ban };
        const v = valor(o);
        return (
          <li key={o.id} className={`space-y-2 px-4 py-3.5 ${o.conferido_em ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="flex min-w-0 items-center gap-2 font-semibold">
                <t.Icone size={17} className="shrink-0 text-muted" aria-hidden />
                <span>{t.nome}</span>
              </p>
              {v && <span className="shrink-0 font-semibold tabular-nums">{v}</span>}
            </div>
            <p className="text-[15px]">{o.texto}</p>
            <p className="text-sm text-muted">
              {quando(o.feito_em)}{o.feito_por ? ` · ${o.feito_por}` : ""}
              {o.reserva_id && <> · <Link href={`/reserva?r=${o.reserva_id}`} className="underline">reserva n.º {o.reserva_numero}{o.hospede ? `, ${o.hospede}` : ""}</Link></>}
              {!o.reserva_id && o.quarto ? ` · quarto ${o.quarto}` : ""}
            </p>
            {o.conferido_em ? (
              <p className="flex items-center gap-1.5 text-sm text-success">
                <BadgeCheck size={15} aria-hidden />Conferido por {o.conferido_por ?? "—"} em {quando(o.conferido_em)}{o.nota ? `: ${o.nota}` : ""}
              </p>
            ) : podeConferir && o.minha ? (
              <p className="text-sm text-muted">Feito por si: confere outro gerente ou o dono.</p>
            ) : podeConferir && (
              aberta === o.id ? (
                <form className="space-y-2" onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await a.fazer(() => api.ocorrenciaConferir(o.id, nota));
                  if (r) { setAberta(null); setNota(""); onConferida?.(r); }
                }}>
                  <input className="field" maxLength={300} placeholder="Nota (opcional): o que confirmou" aria-label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} />
                  <Erro texto={a.erro} />
                  <div className="flex gap-2">
                    <button type="submit" className="btn btn-primary btn-sm min-h-11" disabled={a.ocupado}>{a.ocupado ? "A guardar…" : "Marcar como conferido"}</button>
                    <button type="button" className="btn btn-ghost btn-sm min-h-11" onClick={() => { setAberta(null); a.setErro(null); }}>Cancelar</button>
                  </div>
                </form>
              ) : (
                <button type="button" className="btn btn-ghost btn-sm min-h-11" onClick={() => { setAberta(o.id); setNota(""); a.setErro(null); }}>
                  <BadgeCheck size={15} aria-hidden />Conferir
                </button>
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}
