"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, BedDouble, ClipboardCheck, CloudOff, UserX } from "lucide-react";
import { api } from "@/lib/api";
import { CHAVES, comPendentesLimpeza, marcarLimpeza } from "@/lib/semRede";
import { useFila } from "@/lib/sem-rede/react";
import { hora, plural } from "@/lib/formato";
import type { Eu, Limpeza as EstadoLimpeza, QuartoLimpeza } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { AvisoCopia, Erro, ErroDeCarga, LimpezaPill, useAccao, useCarga } from "@/components/comum";
import { VerificarQuarto, textoProblemas } from "@/components/VerificarQuarto";

/** O que cada papel pode marcar a partir do estado actual. «verificar»: antes de ficar limpo, a verificação do quarto. */
function accoes(eu: Eu, q: QuartoLimpeza): { estado: EstadoLimpeza; nome: string; forte?: boolean; verificar?: boolean }[] {
  const out: { estado: EstadoLimpeza; nome: string; forte?: boolean; verificar?: boolean }[] = [];
  if (q.limpeza === "sujo") out.push({ estado: "a_limpar", nome: "Comecei a limpar" }, { estado: "limpo", nome: "Está limpo", forte: true, verificar: true });
  if (q.limpeza === "a_limpar") out.push({ estado: "limpo", nome: "Está limpo", forte: true, verificar: true });
  if (eu.papel !== "limpeza" && q.limpeza === "limpo") out.push({ estado: "sujo", nome: "Marcar por limpar" });
  if (eu.papel === "gerente" && q.limpeza !== "fora_servico") out.push({ estado: "fora_servico", nome: "Fora de serviço" });
  if (eu.papel === "gerente" && q.limpeza === "fora_servico") out.push({ estado: "limpo", nome: "Voltar ao serviço", forte: true });
  return out;
}

/** O que fazer ao quarto para o próximo hóspede: pôr ou tirar camas, conforme as pessoas de cada tipo. */
function textoPreparar(p: NonNullable<QuartoLimpeza["preparar"]>): string {
  const d = p.capacidade - p.capacidade_antes;
  if (d > 0) return d === 1 ? "Pôr mais uma cama" : `Pôr mais ${d} camas`;
  if (d < 0) return d === -1 ? "Tirar a cama a mais" : `Tirar ${-d} camas a mais`;
  return `Preparar como «${p.tipo}»`;
}

/** Lista da limpeza: quartos por limpar primeiro. A governanta vê o estado, nunca preços nem hóspedes. */
function Limpeza({ eu }: { eu: Eu }) {
  const { dados: daBase, erro, recarregar, setDados, copiaEm } = useCarga(() => api.limpeza(), [], CHAVES.limpeza);
  const fila = useFila();
  const a = useAccao();
  const [todos, setTodos] = useState(false);
  const [aVerificar, setAVerificar] = useState<QuartoLimpeza | null>(null);
  const [feito, setFeito] = useState<string | null>(null);
  const [usado, setUsado] = useState<QuartoLimpeza | null>(null);
  const [notaUso, setNotaUso] = useState("");
  if (erro && !daBase) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!daBase) return <Carregar />;
  // O que a pessoa marcou sem internet aparece já na lista, com «por enviar».
  const dados = comPendentesLimpeza(daBase, fila);
  const guardada = (o: string) => `${o} Ficou guardado neste aparelho e segue para o BOSS quando a internet voltar.`;
  const porLimpar = dados.filter((q) => q.limpeza === "sujo" || q.limpeza === "a_limpar").length;
  // Quartos limpos que ainda têm de ser preparados para o próximo hóspede (pôr ou tirar a cama).
  const porPreparar = dados.filter((q) => q.preparar && q.limpeza === "limpo").length;
  const comProblemas = dados.filter((q) => (q.problemas?.length ?? 0) > 0).length;
  const lista = todos ? dados : dados.filter((q) => q.limpeza !== "limpo" || q.preparar);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h-title">Limpeza</h1>
          <p className="text-sm text-muted">
            {porLimpar === 0 ? "Todos os quartos estão limpos." : `${porLimpar} por limpar.`}
            {porPreparar > 0 && ` ${plural(porPreparar, "quarto limpo por preparar", "quartos limpos por preparar")}.`}
            {comProblemas > 0 && ` ${plural(comProblemas, "quarto com problemas", "quartos com problemas")}.`}
          </p>
        </div>
        {eu.papel === "gerente" && (
          <Link href="/verificacoes" className="btn btn-ghost btn-sm"><ClipboardCheck size={15} aria-hidden />Verificações</Link>
        )}
      </div>
      <div className="flex gap-1.5" role="tablist">
        <button type="button" role="tab" aria-selected={!todos} className={`tab ${!todos ? "tab-on" : ""}`} onClick={() => setTodos(false)}>Por limpar ({porLimpar + porPreparar})</button>
        <button type="button" role="tab" aria-selected={todos} className={`tab ${todos ? "tab-on" : ""}`} onClick={() => setTodos(true)}>Todos ({dados.length})</button>
      </div>
      <AvisoCopia em={copiaEm} />
      <Erro texto={a.erro} />
      {feito && <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">{feito}</p>}
      {lista.length === 0 && <p className="text-sm text-muted">Nada por limpar. Bom trabalho!</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((q) => {
          const problemas = q.problemas ?? [];
          return (
            <li key={q.id} className="card space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-xl font-bold">Quarto {q.nome}</p>
                  <p className="text-sm text-muted">{q.tipo}{q.piso ? ` · piso ${q.piso}` : ""}</p>
                </div>
                <span className="flex flex-col items-end gap-1">
                  <LimpezaPill estado={q.limpeza} />
                  {problemas.length > 0 && (
                    <span className="pill bg-danger-soft text-danger"><AlertTriangle size={12} aria-hidden />Com problemas</span>
                  )}
                  {q.por_enviar && <span className="pill bg-divider text-muted"><CloudOff size={12} aria-hidden />Por enviar</span>}
                </span>
              </div>
              {problemas.length > 0 && <p className="text-sm font-medium text-danger">{textoProblemas(problemas)}</p>}
              {q.preparar && (
                <div className="flex gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-sm text-accent-text" role="note">
                  <BedDouble size={18} className="mt-0.5 shrink-0" aria-hidden />
                  <p>
                    <span className="font-semibold">{textoPreparar(q.preparar)}</span>
                    <span className="block">O próximo hóspede vem como «{q.preparar.tipo}». Agora está como «{q.preparar.antes}».</span>
                  </p>
                </div>
              )}
              <p className="flex flex-wrap gap-1.5 text-xs">
                {q.ocupado && <span className="pill">Ocupado</span>}
                {q.sai_hoje && <span className="pill bg-accent-soft text-accent-text">Sai hoje</span>}
                {q.chega_hoje && <span className="pill bg-accent-soft text-accent-text">Chega alguém hoje</span>}
                {q.limpeza_em && <span className="text-muted">Mudou às {hora(q.limpeza_em)}</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                {q.preparar && q.limpeza === "limpo" && (
                  <button type="button" disabled={a.ocupado} className="btn btn-primary btn-sm min-h-11"
                    onClick={async () => {
                      setFeito(null);
                      const r = await a.fazer(() => api.quartoPreparado(q.id));
                      if (r) { setDados(r); setFeito(`Quarto ${q.nome} preparado como «${q.preparar?.tipo}».`); }
                    }}>
                    Quarto preparado
                  </button>
                )}
                {accoes(eu, q).map((x) => (
                  <button key={x.estado} type="button" disabled={a.ocupado} className={`btn btn-sm min-h-11 ${x.forte ? "btn-primary" : "btn-ghost"}`}
                    onClick={async () => {
                      setFeito(null);
                      if (x.verificar) { setAVerificar(q); return; }
                      const r = await a.fazer(() => marcarLimpeza(q, x.estado));
                      if (!r) return;
                      if (!r.resposta) setFeito(guardada(`Quarto ${q.nome}: ${x.nome.toLowerCase()}.`));
                      else if (r.resposta.estado === "recusado") a.setErro(r.resposta.mensagem ?? "Não foi possível mudar o quarto.");
                      else if (r.resposta.estado === "aviso") a.setErro(r.resposta.mensagem ?? null);
                      if (r.quartos) setDados(r.quartos);
                    }}>
                    {x.nome}
                  </button>
                ))}
                {!q.ocupado && q.limpeza !== "fora_servico" && !q.por_enviar && (
                  <button type="button" disabled={a.ocupado} className="btn btn-ghost btn-sm min-h-11"
                    onClick={() => { setFeito(null); a.setErro(null); setNotaUso(""); setUsado(q); }}>
                    <UserX size={15} aria-hidden />Foi usado sem hóspede
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Folha aberta={aVerificar !== null} titulo={aVerificar ? `Verificar o quarto ${aVerificar.nome}` : ""} onFechar={() => setAVerificar(null)}>
        {aVerificar && (
          <VerificarQuarto
            key={aVerificar.id}
            quarto={aVerificar}
            onFeito={(r) => {
              if (r.quartos) setDados(r.quartos);
              if (r.aviso) a.setErro(r.aviso);
              setFeito(r.guardada
                ? guardada(`Quarto ${aVerificar.nome} limpo${r.problemas > 0 ? `, com ${plural(r.problemas, "problema", "problemas")}` : ""}.`)
                : r.problemas > 0
                ? `Quarto ${aVerificar.nome} limpo, com ${plural(r.problemas, "problema registado", "problemas registados")}. A recepção vai ser avisada.`
                : `Quarto ${aVerificar.nome} limpo e verificado. Está tudo OK.`);
              setAVerificar(null);
            }}
          />
        )}
      </Folha>
      <Folha aberta={usado !== null} titulo={usado ? `Quarto ${usado.nome} usado sem hóspede` : ""} onFechar={() => setUsado(null)}>
        {usado && (
          <form className="space-y-4" onSubmit={async (e) => {
            e.preventDefault();
            const r = await a.fazer(() => api.limpezaUso(usado.id, notaUso));
            if (!r) return;
            const nome = usado.nome;
            setUsado(null);
            setFeito(`Obrigado. O gerente foi avisado de que o quarto ${nome} foi usado sem hóspede no sistema. O quarto ficou por limpar.`);
            recarregar();
          }}>
            <p className="text-[15px]">
              Use quando encontrar o quarto usado (cama desfeita, toalhas, lixo, pertences) e o sistema diz que ninguém lá está.
              O gerente recebe um aviso no telemóvel e o quarto passa a «por limpar».
            </p>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">O que encontrou (opcional)</span>
              <textarea className="field" rows={3} maxLength={300} placeholder="Por exemplo: cama desfeita, duas toalhas usadas, mala no armário"
                value={notaUso} onChange={(e) => setNotaUso(e.target.value)} />
            </label>
            <Erro texto={a.erro} />
            <button type="submit" className="btn btn-strong w-full" disabled={a.ocupado}>{a.ocupado ? "A avisar…" : "Avisar o gerente"}</button>
          </form>
        )}
      </Folha>
    </div>
  );
}

export function PaginaLimpeza() {
  return <Moldura papeis={["gerente", "recepcao", "limpeza"]}>{(eu) => <Limpeza eu={eu} />}</Moldura>;
}
