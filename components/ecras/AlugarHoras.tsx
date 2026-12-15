"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { ErroBase, api } from "@/lib/api";
import { DOC_IDENT, hora, kz, plural } from "@/lib/formato";
import type { DocIdent, QuartoHoras } from "@/lib/tipos";
import { Carregar } from "@/components/Moldura";
import { Erro, ErroDeCarga, LimpezaPill, useAccao, useAgora, useCarga } from "@/components/comum";

/**
 * Fecha a folha «Alugar por horas» tirando «?alugar=1» do endereço, mas só se ainda se estiver nesse ecrã: depois de
 * alugar, a aplicação já foi para a estadia, e a folha que se fecha ao sair não pode puxar a pessoa de volta.
 */
export function fecharSoAqui(router: { replace: (href: string) => void }, caminho: string) {
  if (window.location.pathname === caminho && new URLSearchParams(window.location.search).get("alugar") === "1") router.replace(caminho);
}

/** Mais e menos (horas, pessoas), com alvos de toque grandes. */
export function Contador({ valor, min, max, onMudar, nome, sufixo }: { valor: number; min: number; max: number; onMudar: (n: number) => void; nome: string; sufixo: (n: number) => string }) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label={nome}>
      <button type="button" className="btn btn-ghost h-12 w-12 p-0" aria-label={`Menos (${nome})`} disabled={valor <= min} onClick={() => onMudar(Math.max(min, valor - 1))}><Minus size={18} /></button>
      <span className="min-w-24 text-center font-display text-xl font-bold tabular-nums" aria-live="polite">{sufixo(valor)}</span>
      <button type="button" className="btn btn-ghost h-12 w-12 p-0" aria-label={`Mais (${nome})`} disabled={valor >= max} onClick={() => onMudar(Math.min(max, valor + 1))}><Plus size={18} /></button>
    </div>
  );
}

/** Alugar um quarto por horas, a começar agora: quarto, horas, hóspede. Leva à estadia no fim. */
export function AlugarHoras({ quartoInicial }: { quartoInicial?: string | null }) {
  const router = useRouter();
  const { dados: quartos, erro, recarregar } = useCarga(() => api.horasQuartos(), []);
  const [quartoId, setQuartoId] = useState<string | null>(quartoInicial ?? null);
  const [horas, setHoras] = useState<number | null>(null);
  const [adultos, setAdultos] = useState(1);
  const [f, setF] = useState({ nome: "", telefone: "", documento_tipo: "" as DocIdent | "", documento: "", nacionalidade: "", nota: "" });
  const [porLimpar, setPorLimpar] = useState(false);
  const [maisDados, setMaisDados] = useState(false);
  const a = useAccao();
  const agora = useAgora(15000);
  const tipos = useMemo(() => {
    const m = new Map<string, QuartoHoras[]>();
    for (const q of quartos ?? []) m.set(q.tipo, [...(m.get(q.tipo) ?? []), q]);
    return [...m.entries()];
  }, [quartos]);
  if (erro && !quartos) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!quartos) return <Carregar />;
  if (quartos.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-[15px]">Não há quartos livres para alugar por horas agora.</p>
        <p className="text-sm text-muted">Só aparecem os quartos sem hóspedes, de um tipo com preço por hora (Gestão › Quartos).</p>
      </div>
    );
  }
  const q = quartos.find((x) => x.id === quartoId) ?? null;
  const h = Math.max(horas ?? q?.horas_minimas ?? 1, q?.horas_minimas ?? 1);
  const fim = new Date(agora + h * 3600000).toISOString();
  const passaReserva = q?.livre_ate && Date.parse(q.livre_ate) < Date.parse(fim);
  const alugar = async () => {
    if (!q) return;
    const r = await a.fazer(async () => {
      try {
        return await api.horasAlugar({
          quarto_id: q.id, horas: h, adultos, nome: f.nome, telefone: f.telefone, nota: f.nota || null,
          documento_tipo: f.documento_tipo || null, documento: f.documento || null, nacionalidade: f.nacionalidade || null,
          mesmo_por_limpar: porLimpar,
        });
      } catch (e) {
        if (e instanceof ErroBase && e.codigo === "P0002") setPorLimpar(false);
        throw e;
      }
    });
    if (r) router.push(`/reserva?r=${r.id}`);
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); alugar(); }}>
      <fieldset className="space-y-2">
        <legend className="field-label">Quarto</legend>
        {tipos.map(([tipo, lista]) => (
          <div key={tipo} className="space-y-1.5">
            <p className="text-sm text-muted">{tipo} · {kz(lista[0].preco_hora)} por hora{lista[0].horas_minimas > 1 && ` · mínimo ${lista[0].horas_minimas} horas`}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {lista.map((x) => (
                <button key={x.id} type="button" aria-pressed={x.id === quartoId}
                  onClick={() => { setQuartoId(x.id); setHoras(null); setPorLimpar(false); }}
                  className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center ${x.id === quartoId ? "border-strong bg-strong text-on-strong" : "border-line bg-surface"}`}>
                  <span className="font-display text-lg font-bold">{x.nome}</span>
                  {x.limpeza !== "limpo" && <span className="text-[11px] font-semibold">{x.limpeza === "sujo" ? "por limpar" : "a limpar"}</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      {q && (
        <>
          <div className="space-y-2">
            <span className="field-label">Quantas horas</span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Contador nome="horas" valor={h} min={q.horas_minimas} max={24} onMudar={setHoras} sufixo={(n) => plural(n, "hora", "horas")} />
              <span className="text-right text-sm text-muted">Agora até às <span className="font-semibold text-ink">{hora(fim)}</span></span>
            </div>
            {passaReserva && <p className="text-sm font-semibold text-danger">Este quarto tem uma reserva às {hora(q.livre_ate)}. Escolha menos horas ou outro quarto.</p>}
          </div>
          {q.limpeza !== "limpo" && (
            <label className="flex items-start gap-3 rounded-xl bg-accent-soft px-3 py-2.5 text-[15px] text-accent-text">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={porLimpar} onChange={(e) => setPorLimpar(e.target.checked)} />
              <span>O quarto {q.nome} ainda está <LimpezaPill estado={q.limpeza} />. Alugar mesmo assim.</span>
            </label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className="field-label" htmlFor="h-nome">Nome do hóspede</label><input id="h-nome" className="field" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={120} required autoComplete="off" /></div>
            <div><label className="field-label" htmlFor="h-tel">Telefone</label><input id="h-tel" type="tel" className="field" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} maxLength={40} required autoComplete="off" /></div>
          </div>
          <div>
            <span className="field-label">Pessoas</span>
            <Contador nome="pessoas" valor={adultos} min={1} max={q.capacidade} onMudar={setAdultos} sufixo={(n) => plural(n, "pessoa", "pessoas")} />
          </div>
          {!maisDados ? (
            <button type="button" className="text-sm font-semibold underline" onClick={() => setMaisDados(true)}>Juntar documento e nota (opcional)</button>
          ) : (
            <div className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="field-label" htmlFor="h-doctipo">Documento</label>
                  <select id="h-doctipo" className="field" value={f.documento_tipo} onChange={(e) => setF({ ...f, documento_tipo: e.target.value as DocIdent | "" })}>
                    <option value="">Sem documento</option>
                    {(Object.keys(DOC_IDENT) as DocIdent[]).map((k) => <option key={k} value={k}>{DOC_IDENT[k]}</option>)}
                  </select>
                </div>
                <div><label className="field-label" htmlFor="h-doc">Número</label><input id="h-doc" className="field" value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} maxLength={40} /></div>
              </div>
              <div><label className="field-label" htmlFor="h-nac">Nacionalidade</label><input id="h-nac" className="field" value={f.nacionalidade} onChange={(e) => setF({ ...f, nacionalidade: e.target.value })} maxLength={60} /></div>
              <div><label className="field-label" htmlFor="h-nota">Nota</label><input id="h-nota" className="field" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} maxLength={600} /></div>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
            <span className="text-muted">{plural(h, "hora", "horas")} × {kz(q.preco_hora)}</span>
            <span className="font-display text-xl font-bold tabular-nums">{kz(h * q.preco_hora)}</span>
          </div>
          <p className="text-xs text-muted">Paga-se na saída. A recepção recebe um aviso 10 minutos antes do fim, na hora e 10 minutos depois.</p>
        </>
      )}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !q || (q.limpeza !== "limpo" && !porLimpar)}>
        {a.ocupado ? "A alugar…" : q ? `Alugar o quarto ${q.nome}` : "Escolha o quarto"}
      </button>
    </form>
  );
}
