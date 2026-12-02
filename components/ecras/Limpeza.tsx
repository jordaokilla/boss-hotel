"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { hora } from "@/lib/formato";
import type { Eu, Limpeza as EstadoLimpeza, QuartoLimpeza } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Erro, ErroDeCarga, LimpezaPill, useAccao, useCarga } from "@/components/comum";

/** O que cada papel pode marcar a partir do estado actual. */
function accoes(eu: Eu, q: QuartoLimpeza): { estado: EstadoLimpeza; nome: string; forte?: boolean }[] {
  const out: { estado: EstadoLimpeza; nome: string; forte?: boolean }[] = [];
  if (q.limpeza === "sujo") out.push({ estado: "a_limpar", nome: "Comecei a limpar" }, { estado: "limpo", nome: "Está limpo", forte: true });
  if (q.limpeza === "a_limpar") out.push({ estado: "limpo", nome: "Está limpo", forte: true });
  if (eu.papel !== "limpeza" && q.limpeza === "limpo") out.push({ estado: "sujo", nome: "Marcar por limpar" });
  if (eu.papel === "gerente" && q.limpeza !== "fora_servico") out.push({ estado: "fora_servico", nome: "Fora de serviço" });
  if (eu.papel === "gerente" && q.limpeza === "fora_servico") out.push({ estado: "limpo", nome: "Voltar ao serviço", forte: true });
  return out;
}

/** Lista da limpeza: quartos por limpar primeiro. A governanta vê o estado, nunca preços nem hóspedes. */
function Limpeza({ eu }: { eu: Eu }) {
  const { dados, erro, recarregar, setDados } = useCarga(() => api.limpeza(), []);
  const a = useAccao();
  const [todos, setTodos] = useState(false);
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const porLimpar = dados.filter((q) => q.limpeza === "sujo" || q.limpeza === "a_limpar").length;
  const lista = todos ? dados : dados.filter((q) => q.limpeza !== "limpo");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="h-title">Limpeza</h1>
        <p className="text-sm text-muted">{porLimpar === 0 ? "Todos os quartos estão limpos." : `${porLimpar} por limpar.`}</p>
      </div>
      <div className="flex gap-1.5" role="tablist">
        <button type="button" role="tab" aria-selected={!todos} className={`tab ${!todos ? "tab-on" : ""}`} onClick={() => setTodos(false)}>Por limpar ({porLimpar})</button>
        <button type="button" role="tab" aria-selected={todos} className={`tab ${todos ? "tab-on" : ""}`} onClick={() => setTodos(true)}>Todos ({dados.length})</button>
      </div>
      <Erro texto={a.erro} />
      {lista.length === 0 && <p className="text-sm text-muted">Nada por limpar. Bom trabalho!</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((q) => (
          <li key={q.id} className="card space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-display text-xl font-bold">Quarto {q.nome}</p>
                <p className="text-sm text-muted">{q.tipo}{q.piso ? ` · piso ${q.piso}` : ""}</p>
              </div>
              <LimpezaPill estado={q.limpeza} />
            </div>
            <p className="flex flex-wrap gap-1.5 text-xs">
              {q.ocupado && <span className="pill">Ocupado</span>}
              {q.sai_hoje && <span className="pill bg-accent-soft text-accent-text">Sai hoje</span>}
              {q.chega_hoje && <span className="pill bg-accent-soft text-accent-text">Chega alguém hoje</span>}
              {q.limpeza_em && <span className="text-muted">Mudou às {hora(q.limpeza_em)}</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              {accoes(eu, q).map((x) => (
                <button key={x.estado} type="button" disabled={a.ocupado} className={`btn btn-sm ${x.forte ? "btn-primary" : "btn-ghost"}`}
                  onClick={async () => { const r = await a.fazer(() => api.limpezaMarcar(q.id, x.estado)); if (r) setDados(r); }}>
                  {x.nome}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PaginaLimpeza() {
  return <Moldura papeis={["gerente", "recepcao", "limpeza"]}>{(eu) => <Limpeza eu={eu} />}</Moldura>;
}
