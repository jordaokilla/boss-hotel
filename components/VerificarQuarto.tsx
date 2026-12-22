"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { CHAVES, verificarQuarto } from "@/lib/semRede";
import { ESTADO_ITEM, plural } from "@/lib/formato";
import type { EstadoItem, QuartoLimpeza } from "@/lib/tipos";
import { Erro, ErroDeCarga, useAccao, useCarga } from "@/components/comum";

/** «Falta: Sabonete, Champô · Avariado: Televisor a funcionar». */
export function textoProblemas(problemas: { item: string; estado: EstadoItem }[]): string {
  const de = (e: EstadoItem) => problemas.filter((p) => p.estado === e).map((p) => p.item).join(", ");
  return [de("falta") && `Falta: ${de("falta")}`, de("avariado") && `Avariado: ${de("avariado")}`].filter(Boolean).join(" · ");
}

const COR_ESCOLHIDA: Record<EstadoItem, string> = {
  ok: "border-success bg-success-soft text-success",
  falta: "border-accent-text bg-accent-soft text-accent-text",
  avariado: "border-danger bg-danger-soft text-danger",
};

/**
 * A verificação do quarto antes de ficar limpo: cada item ligado responde-se com «OK», «Falta» ou «Avariado»
 * (todos começam por responder). Com problemas, o quarto fica limpo na mesma, marcado «com problemas».
 */
export function VerificarQuarto({ quarto, onFeito }: { quarto: QuartoLimpeza; onFeito: (r: { problemas: number; quartos: QuartoLimpeza[] | null; guardada: boolean; aviso: string | null }) => void }) {
  const itens = useCarga(() => api.verificacaoItens(), [], CHAVES.itens);
  const [estado, setEstado] = useState<Record<string, EstadoItem>>({});
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [nota, setNota] = useState("");
  const a = useAccao();
  if (itens.erro && !itens.dados) return <ErroDeCarga erro={itens.erro} onTentar={itens.recarregar} />;
  if (!itens.dados) return <p className="py-8 text-center text-sm text-muted" role="status">A carregar a lista…</p>;
  const lista = itens.dados;
  const respondidos = lista.filter((i) => estado[i.id]).length;
  const faltam = lista.length - respondidos;
  const problemas = lista.filter((i) => estado[i.id] && estado[i.id] !== "ok").map((i) => ({ item: i.nome, estado: estado[i.id] }));

  const tudoOk = () => setEstado((e) => Object.fromEntries(lista.map((i) => [i.id, e[i.id] ?? "ok"])));
  const confirmar = async () => {
    const r = await a.fazer(() => verificarQuarto(
      quarto,
      lista.map((i) => ({ item: i.id, estado: estado[i.id], nota: estado[i.id] !== "ok" ? (notas[i.id]?.trim() || null) : null })),
      nota.trim() || null,
    ));
    if (!r) return;
    // Sem internet: fica guardada no aparelho e segue depois.
    if (!r.resposta) return onFeito({ problemas: r.problemas, quartos: null, guardada: true, aviso: null });
    if (r.resposta.estado === "recusado") {
      a.setErro(r.resposta.mensagem ?? "Não foi possível guardar a verificação.");
      // A lista mudou entretanto (o gerente acrescentou ou desligou um item): volta a lê-la.
      itens.recarregar();
      return;
    }
    onFeito({ problemas: r.problemas, quartos: r.quartos, guardada: false, aviso: r.resposta.estado === "aviso" ? r.resposta.mensagem ?? null : null });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Antes de marcar o quarto como limpo, confira cada item. Se faltar alguma coisa ou estiver avariada, diga-o: o quarto fica limpo na mesma e a recepção é avisada.
      </p>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold" aria-live="polite">{respondidos} de {lista.length} respondidos</span>
        <button type="button" className="btn btn-ghost btn-sm min-h-11" onClick={tudoOk} disabled={faltam === 0}>
          {respondidos === 0 ? "Tudo OK" : "O resto está OK"}
        </button>
      </div>
      <ul className="space-y-3">
        {lista.map((i) => {
          const e = estado[i.id];
          return (
            <li key={i.id} className={`rounded-2xl border p-3 ${e && e !== "ok" ? "border-danger/40" : "border-line"}`}>
              <p className="mb-2 text-[15px] font-semibold" id={`item-${i.id}`}>{i.nome}</p>
              <div role="radiogroup" aria-labelledby={`item-${i.id}`} className="grid grid-cols-3 gap-2">
                {(Object.keys(ESTADO_ITEM) as EstadoItem[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={e === v}
                    onClick={() => setEstado({ ...estado, [i.id]: v })}
                    className={`flex min-h-11 items-center justify-center rounded-xl border px-2 text-sm font-semibold ${e === v ? COR_ESCOLHIDA[v] : "border-line bg-surface text-ink"}`}
                  >
                    {e === v && <span aria-hidden className="mr-1">✓</span>}{ESTADO_ITEM[v]}
                  </button>
                ))}
              </div>
              {e && e !== "ok" && (
                <input
                  className="field mt-2"
                  aria-label={`Nota sobre ${i.nome} (opcional)`}
                  placeholder={e === "falta" ? "Nota (opcional): quantos faltam…" : "Nota (opcional): o que não funciona…"}
                  maxLength={300}
                  value={notas[i.id] ?? ""}
                  onChange={(ev) => setNotas({ ...notas, [i.id]: ev.target.value })}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div>
        <label className="field-label" htmlFor="v-nota">Nota geral (opcional)</label>
        <textarea id="v-nota" className="field" rows={2} maxLength={600} value={nota} onChange={(ev) => setNota(ev.target.value)} />
      </div>
      <div className="sticky -bottom-5 -mx-5 space-y-2 border-t border-line bg-surface px-5 pt-3 pb-5">
        {problemas.length > 0 && (
          <p className="text-sm font-medium text-danger">{plural(problemas.length, "problema", "problemas")}: {textoProblemas(problemas)}</p>
        )}
        <Erro texto={a.erro} />
        <button type="button" className="btn btn-primary w-full" disabled={faltam > 0 || a.ocupado} onClick={confirmar}>
          {a.ocupado ? "A guardar…" : faltam > 0 ? `Falta responder a ${plural(faltam, "item", "itens")}` : "Confirmar: quarto limpo"}
        </button>
      </div>
    </div>
  );
}
