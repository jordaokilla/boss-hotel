"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { FORMA, data, hora, kz } from "@/lib/formato";
import type { Eu, Forma } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Erro, ErroDeCarga, useAccao, useCarga } from "@/components/comum";
import { ListaParaConferir } from "@/components/ParaConferir";
import { lerKz } from "@/components/Precos";

function Fecho({ eu }: { eu: Eu }) {
  const { dados: f, erro, recarregar, setDados } = useCarga(() => api.fecho(), []);
  const antigos = useCarga(() => (eu.papel === "gerente" ? api.fechos() : Promise.resolve([])), [eu.papel]);
  const [nota, setNota] = useState("");
  const [contado, setContado] = useState("");
  const a = useAccao();
  if (erro && !f) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!f) return <Carregar />;
  const total = f.dinheiro.numerario + f.dinheiro.multicaixa + f.dinheiro.transferencia;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/hoje" className="inline-flex items-center gap-1 text-sm font-semibold text-muted"><ArrowLeft size={15} aria-hidden />Hoje</Link>
      <h1 className="h-title">Fecho do dia {data(f.dia, true)}</h1>
      <div className="card divide-y divide-line px-4 py-1">
        {(["numerario", "multicaixa", "transferencia"] as Forma[]).map((k) => (
          <div key={k} className="flex justify-between py-2.5 text-[15px]"><span className="text-muted">{FORMA[k]}</span><span className="tabular-nums">{kz(f.dinheiro[k])}</span></div>
        ))}
        <div className="flex justify-between py-2.5 font-display text-lg font-bold"><span>Recebido</span><span className="tabular-nums">{kz(total)}</span></div>
        {f.dinheiro.devolvido > 0 && (
          <>
            <div className="flex justify-between py-2.5 text-[15px]"><span className="text-muted">Cauções devolvidas</span><span className="whitespace-nowrap tabular-nums">− {kz(f.dinheiro.devolvido)}</span></div>
            <div className="flex justify-between py-2.5 text-[15px] font-semibold"><span>Numerário que fica na caixa</span><span className="tabular-nums">{kz(f.dinheiro.numerario - f.dinheiro.devolvido)}</span></div>
          </>
        )}
        {f.dinheiro.a_credito > 0 && <div className="flex justify-between py-2.5 text-[15px]"><span className="text-muted">Facturado a crédito</span><span className="tabular-nums">{kz(f.dinheiro.a_credito)}</span></div>}
      </div>
      <p className="text-sm text-muted">Chegaram {f.chegaram} · saíram {f.sairam} · em casa {f.em_casa}</p>

      {(f.para_conferir?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Para o gerente conferir</h2>
          <p className="text-sm text-muted">
            O que se fez hoje e fica registado para o gerente ver: preços abaixo da tabela, cauções devolvidas, saídas antes do previsto,
            anulações e o resto.{eu.papel === "gerente" && (f.por_conferir_total ?? 0) > 0 ? <> Ao todo há {f.por_conferir_total} por conferir em <Link href="/gestao?aba=conferir" className="underline">Gestão</Link>.</> : null}
          </p>
          <ListaParaConferir lista={f.para_conferir!} podeConferir={eu.papel === "gerente"}
            onConferida={(o) => setDados({ ...f, para_conferir: f.para_conferir!.map((x) => (x.id === o.id ? o : x)) })} />
        </section>
      )}

      {(f.por_chegar?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Ainda por chegar hoje</h2>
          <p className="text-sm text-muted">Fechar o dia não lhes tira a reserva: o hóspede pode chegar ainda esta noite. Se não chegar, passa a «não compareceu» no fecho de amanhã.</p>
          <ul className="card divide-y divide-line px-4">
            {f.por_chegar!.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 py-3 text-[15px]">
                <Link href={`/reserva?r=${r.id}`} className="font-semibold underline">{r.hospede}</Link>
                <span className="text-muted">n.º {r.numero}{r.caucao > 0 ? ` · caução ${kz(r.caucao)}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">Não chegaram</h2>
        {f.nao_compareceram.length === 0 ? <p className="text-sm text-muted">Não há reservas de dias anteriores por chegar.</p> : (
          <>
            <p className="text-sm text-muted">Reservas de dias anteriores sem check-in. Ao fechar o dia passam a «não compareceu» e os quartos ficam livres. A caução, se houver, fica como está. Se o hóspede aparecer depois, abra a reserva e carregue em «Repor a reserva».</p>
            <ul className="card divide-y divide-line px-4">
              {f.nao_compareceram.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-3 text-[15px]">
                  <Link href={`/reserva?r=${r.id}`} className="font-semibold underline">{r.hospede}</Link>
                  <span className="text-muted">n.º {r.numero}{r.caucao > 0 ? ` · caução ${kz(r.caucao)}` : ""}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {f.ja_fechado ? (
        <div className="space-y-2">
          <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success">Este dia já está fechado.</p>
          {f.numerario_contado !== undefined && f.numerario_contado !== null && (
            <div className="card divide-y divide-line px-4 py-1">
              <div className="flex justify-between py-2.5 text-[15px]"><span className="text-muted">Numerário esperado</span><span className="tabular-nums">{kz(f.numerario_esperado ?? 0)}</span></div>
              <div className="flex justify-between py-2.5 text-[15px]"><span className="text-muted">Numerário contado</span><span className="tabular-nums">{kz(f.numerario_contado)}</span></div>
              <div className={`flex justify-between py-2.5 text-[15px] font-semibold ${(f.diferenca ?? 0) !== 0 ? "text-danger" : ""}`}>
                <span>{(f.diferenca ?? 0) < 0 ? "Falta" : (f.diferenca ?? 0) > 0 ? "Sobra" : "Diferença"}</span>
                <span className="tabular-nums">{kz(Math.abs(f.diferenca ?? 0))}</span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const n = !contado.trim() ? null : /^0+([,.]0+)?$/.test(contado.trim()) ? 0 : lerKz(contado);
          if (contado.trim() && (n === null || n < 0)) { a.setErro("Escreva o numerário contado, por exemplo 25 000."); return; }
          const r = await a.fazer(() => api.fechoFechar(null, nota, n));
          if (r) { setDados({ ...r, ja_fechado: true }); antigos.recarregar(); }
        }}>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Numerário contado na caixa</span>
            <input className="field tabular-nums" inputMode="decimal" placeholder="Sem o fundo de troco, por exemplo 25 000" value={contado} onChange={(e) => setContado(e.target.value)} />
            <span className="block text-sm text-muted">Conte o dinheiro antes de ver o esperado. Se não bater, a diferença fica registada para o gerente.</span>
          </label>
          <textarea className="field" rows={2} maxLength={600} placeholder="Nota do dia (opcional)" aria-label="Nota do dia" value={nota} onChange={(e) => setNota(e.target.value)} />
          <Erro texto={a.erro} />
          <button type="submit" className="btn btn-strong w-full" disabled={a.ocupado}>{a.ocupado ? "A fechar…" : "Fechar o dia"}</button>
        </form>
      )}

      {eu.papel === "gerente" && (antigos.dados?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Dias fechados</h2>
          <ul className="card divide-y divide-line px-4">
            {antigos.dados!.map((d) => {
              const t = d.resumo.dinheiro.numerario + d.resumo.dinheiro.multicaixa + d.resumo.dinheiro.transferencia;
              return (
                <li key={d.dia} className="flex justify-between gap-3 py-3 text-[15px]">
                  <span><span className="font-semibold">{data(d.dia, true)}</span> <span className="text-sm text-muted">· {d.por ?? ""} às {hora(d.fechado_em)}</span></span>
                  <span className="tabular-nums">{kz(t)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export function PaginaFecho() {
  return <Moldura papeis={["gerente", "recepcao"]}>{(eu) => <Fecho eu={eu} />}</Moldura>;
}
