"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { CHAVES } from "@/lib/semRede";
import { ESTADO_ITEM, data, diaSemana, hojeEmLuanda, hora, plural, somaDias } from "@/lib/formato";
import type { Eu, ProblemaAberto, ProblemasAbertos, Verificacao } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Erro, ErroDeCarga, useAccao, useCarga } from "@/components/comum";

/** «Falta» e «Avariado» por escrito, não só pela cor. */
function EstadoPill({ estado }: { estado: "falta" | "avariado" }) {
  return <span className={`pill ${estado === "avariado" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-text"}`}>{ESTADO_ITEM[estado]}</span>;
}

/** Dia de uma hora ISO em Luanda. */
const diaDe = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date(iso));

function quando(iso: string, hoje: string) {
  return diaDe(iso) === hoje ? `às ${hora(iso)}` : `a ${data(diaDe(iso))}, às ${hora(iso)}`;
}

/** Os problemas por resolver: a recepção e o gerente marcam-nos como resolvidos. */
function Problemas({ dados, setDados }: { dados: ProblemasAbertos; setDados: (d: ProblemasAbertos) => void }) {
  const a = useAccao();
  const [aResolver, setAResolver] = useState<string | null>(null);
  const hoje = hojeEmLuanda();
  const porQuarto = dados.problemas.reduce<Record<string, ProblemaAberto[]>>((m, p) => ({ ...m, [p.quarto_id]: [...(m[p.quarto_id] ?? []), p] }), {});
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold">
        <AlertTriangle size={18} aria-hidden />Problemas por resolver ({dados.problemas.length})
      </h2>
      {dados.problemas.length === 0 ? (
        <p className="text-sm text-muted">Nenhum problema por resolver. Quando a limpeza disser que falta alguma coisa ou que algo está avariado, aparece aqui.</p>
      ) : (
        <>
          <p className="text-sm text-muted">Depois de repor ou arranjar, marque como resolvido. Uma verificação seguinte com «OK» também o resolve.</p>
          <Erro texto={a.erro} />
          <ul className="grid gap-3 lg:grid-cols-2">
            {Object.values(porQuarto).map((lista) => (
              <li key={lista[0].quarto_id} className="card p-4">
                <p className="font-display text-lg font-bold">
                  Quarto {lista[0].quarto}{lista[0].piso && <span className="text-sm font-normal text-muted"> · piso {lista[0].piso}</span>}
                  {lista[0].fora_servico && <span className="pill ml-2 align-middle">Fora de serviço</span>}
                </p>
                <ul className="mt-1 divide-y divide-line">
                  {lista.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{p.item}<EstadoPill estado={p.estado} /></span>
                        {p.nota && <span className="block text-sm">«{p.nota}»</span>}
                        <span className="block text-xs text-muted">
                          {p.por ? `${p.por}, ` : ""}{quando(p.visto_em, hoje)}
                          {p.vezes > 1 && ` · visto ${p.vezes} vezes desde ${data(diaDe(p.desde))}`}
                        </span>
                      </span>
                      <button type="button" className="btn btn-ghost btn-sm min-h-11" disabled={a.ocupado}
                        onClick={async () => { setAResolver(p.id); const r = await a.fazer(() => api.problemaResolver(p.id)); setAResolver(null); if (r) setDados(r); }}>
                        <CheckCircle2 size={15} aria-hidden />{aResolver === p.id ? "A guardar…" : "Resolvido"}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function CartaoVerificacao({ v }: { v: Verificacao }) {
  const problemas = v.respostas.filter((r) => r.estado !== "ok");
  const abertos = problemas.filter((r) => !r.resolvido_em).length;
  return (
    <li className={`card space-y-2 p-4 ${abertos > 0 ? "border-danger/40" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-44">
          <p className="font-display text-lg font-bold">Quarto {v.quarto}</p>
          <p className="text-sm text-muted">{v.tipo}{v.piso ? ` · piso ${v.piso}` : ""} · {v.por ?? "—"}, às {hora(v.feito_em)}</p>
        </div>
        {abertos > 0
          ? <span className="pill bg-danger-soft text-danger"><AlertTriangle size={12} aria-hidden />{abertos} por resolver</span>
          : v.problemas > 0
            ? <span className="pill"><CheckCircle2 size={12} aria-hidden />{v.problemas === 1 ? "Problema resolvido" : "Problemas resolvidos"}</span>
            : <span className="pill bg-success-soft text-success"><CheckCircle2 size={12} aria-hidden />Tudo OK</span>}
      </div>
      {problemas.length > 0 && (
        <ul className="space-y-1.5">
          {problemas.map((r) => (
            <li key={r.id} className="text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{r.item}</span><EstadoPill estado={r.estado as "falta" | "avariado"} />
                {r.resolvido_em
                  ? <span className="text-xs text-success">Resolvido{r.resolvido_na_verificacao ? " na verificação seguinte" : ""}{r.resolvido_por ? ` por ${r.resolvido_por}` : ""}, {data(diaDe(r.resolvido_em))} às {hora(r.resolvido_em)}</span>
                  : <span className="text-xs font-semibold text-danger">Por resolver</span>}
              </span>
              {r.nota && <span className="block text-muted">«{r.nota}»</span>}
            </li>
          ))}
        </ul>
      )}
      {v.nota && <p className="text-sm"><span className="font-semibold">Nota:</span> {v.nota}</p>}
      <details className="text-sm">
        <summary className="cursor-pointer py-1 font-semibold text-muted">Ver os {v.respostas.length} itens</summary>
        <ul className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {v.respostas.map((r) => (
            <li key={r.id} className="flex justify-between gap-3 border-b border-line py-1">
              <span>{r.item}</span>
              <span className={r.estado === "ok" ? "text-success" : "font-semibold text-danger"}>{ESTADO_ITEM[r.estado]}</span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** O relatório do dia (só o gerente): cada quarto verificado, quem, a hora e os problemas. */
function DoDia({ versao }: { versao: number }) {
  const [dia, setDia] = useState(hojeEmLuanda());
  const [soProblemas, setSoProblemas] = useState(false);
  const { dados, erro, recarregar } = useCarga(() => api.verificacoes(dia), [dia, versao]);
  const lista = (dados?.dia === dia ? dados.verificacoes : []).filter((v) => !soProblemas || v.problemas > 0);
  const total = dados?.dia === dia ? dados.verificacoes.length : 0;
  const hoje = dados?.hoje ?? hojeEmLuanda();
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-bold">Verificações do dia</h2>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost btn-sm min-h-11" aria-label="Dia anterior" onClick={() => setDia(somaDias(dia, -1))}><ChevronLeft size={16} aria-hidden /></button>
        <input type="date" className="field w-auto" aria-label="Dia" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} />
        <button type="button" className="btn btn-ghost btn-sm min-h-11" aria-label="Dia seguinte" disabled={dia >= hoje} onClick={() => setDia(somaDias(dia, 1))}><ChevronRight size={16} aria-hidden /></button>
        {dia !== hoje && <button type="button" className="btn btn-ghost btn-sm min-h-11" onClick={() => setDia(hoje)}>Hoje</button>}
      </div>
      <label className="flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" className="h-5 w-5" checked={soProblemas} onChange={(e) => setSoProblemas(e.target.checked)} />
        Só com problemas
      </label>
      {erro && !dados ? <ErroDeCarga erro={erro} onTentar={recarregar} /> : dados?.dia !== dia ? (
        <p className="text-sm text-muted" role="status">A carregar…</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {dia === hoje ? "Hoje" : diaSemana(dia)}: {plural(total, "quarto verificado", "quartos verificados")}
            {total > 0 && `, ${plural(dados.verificacoes.filter((v) => v.problemas > 0).length, "com problemas", "com problemas")}`}.
          </p>
          {lista.length === 0 ? (
            <p className="card p-4 text-sm text-muted">
              {total === 0 ? "Nenhum quarto foi verificado neste dia. A verificação faz-se na Limpeza, quando se marca um quarto como limpo." : "Nenhuma verificação com problemas neste dia."}
            </p>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">{lista.map((v) => <CartaoVerificacao key={v.id} v={v} />)}</ul>
          )}
        </>
      )}
    </section>
  );
}

function Verificacoes({ eu }: { eu: Eu }) {
  const problemas = useCarga(() => api.problemasAbertos(), [], CHAVES.problemas);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h-title">Verificação dos quartos</h1>
        <p className="text-sm text-muted">O que a limpeza confere em cada quarto: toalhas, sabonete, televisor, ar condicionado e o resto da lista.</p>
      </div>
      {problemas.erro && !problemas.dados ? <ErroDeCarga erro={problemas.erro} onTentar={problemas.recarregar} />
        : !problemas.dados ? <Carregar />
        : <Problemas dados={problemas.dados} setDados={problemas.setDados} />}
      {eu.papel === "gerente" && <DoDia versao={problemas.dados?.problemas.length ?? -1} />}
    </div>
  );
}

export function PaginaVerificacoes() {
  return <Moldura papeis={["gerente", "recepcao"]}>{(eu) => <Verificacoes eu={eu} />}</Moldura>;
}
