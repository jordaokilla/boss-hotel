"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { mensagem } from "@/lib/api";
import { comCopia } from "@/lib/semRede";
import { data, hojeEmLuanda, hora } from "@/lib/formato";
import { ESTADO_RESERVA, LIMPEZA } from "@/lib/formato";
import type { EstadoReserva, Limpeza } from "@/lib/tipos";

/** Faixa de erro de uma acção. */
export function Erro({ texto }: { texto: string | null | undefined }) {
  return texto ? <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">{texto}</p> : null;
}

export function ErroDeCarga({ erro, onTentar }: { erro: string; onTentar: () => void }) {
  return (
    <div className="card p-5" role="alert">
      <p className="text-[15px]">{erro}</p>
      <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={onTentar}>Tentar de novo</button>
    </div>
  );
}

const COR_ESTADO: Record<EstadoReserva, string> = {
  pendente: "bg-accent-soft text-accent-text",
  confirmada: "bg-divider text-ink",
  em_casa: "bg-success-soft text-success",
  saiu: "bg-divider text-muted",
  cancelada: "bg-divider text-muted",
  recusada: "bg-divider text-muted",
  nao_compareceu: "bg-danger-soft text-danger",
};

export function EstadoReservaPill({ estado }: { estado: EstadoReserva }) {
  return <span className={`pill ${COR_ESTADO[estado]}`}>{ESTADO_RESERVA[estado]}</span>;
}

const COR_LIMPEZA: Record<Limpeza, string> = {
  limpo: "bg-success-soft text-success",
  sujo: "bg-danger-soft text-danger",
  a_limpar: "bg-accent-soft text-accent-text",
  fora_servico: "bg-strong text-on-strong",
};

export function LimpezaPill({ estado }: { estado: Limpeza }) {
  return <span className={`pill ${COR_LIMPEZA[estado]}`}>{LIMPEZA[estado]}</span>;
}

/**
 * Carrega dados de uma função e volta a carregar quando `deps` mudam, quando se pede e quando o ecrã volta a aparecer.
 * Com `chave`, guarda a última resposta no aparelho e, sem internet, mostra-a (`copiaEm` diz de quando é).
 */
export function useCarga<T>(carregar: () => Promise<T>, deps: unknown[], chave?: string | null) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [copiaEm, setCopiaEm] = useState<number | null>(null);
  const funcao = useRef(carregar);
  const chaveRef = useRef(chave);
  useEffect(() => {
    funcao.current = carregar;
    chaveRef.current = chave;
  });
  const chaveDeps = JSON.stringify([deps, chave ?? null]);
  const recarregar = useCallback(async () => {
    try {
      const c = chaveRef.current;
      if (c) {
        const r = await comCopia(c, funcao.current);
        setDados(r.dados);
        setCopiaEm(r.copiaEm);
      } else {
        setDados(await funcao.current());
        setCopiaEm(null);
      }
      setErro(null);
    } catch (err) {
      setErro(mensagem(err));
    }
    // `chaveDeps` muda quando os dados a pedir mudam (o dia, a reserva): volta a carregar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDeps]);
  useEffect(() => {
    const t = setTimeout(recarregar, 0);
    const aoVoltar = () => document.visibilityState === "visible" && recarregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [recarregar]);
  return { dados, erro, recarregar, setDados, copiaEm };
}

/** «Sem internet · cópia das 10:42»: por cima dos dados que vieram do aparelho. */
export function AvisoCopia({ em }: { em: number | null | undefined }) {
  if (!em) return null;
  const iso = new Date(em).toISOString();
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date(em));
  const quando = dia === hojeEmLuanda() ? `das ${hora(iso)}` : `de ${data(dia)}, às ${hora(iso)}`;
  return (
    <p className="rounded-xl border border-line bg-divider px-3.5 py-2 text-sm text-muted" role="status">
      Sem internet · a mostrar a cópia {quando}, guardada neste aparelho.
    </p>
  );
}

/** Botão de acção que mostra «a fazer…» e o erro por baixo. */
export function useAccao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fazer = useCallback(async <T,>(f: () => Promise<T>): Promise<T | null> => {
    setOcupado(true);
    setErro(null);
    try {
      return await f();
    } catch (err) {
      setErro(mensagem(err));
      return null;
    } finally {
      setOcupado(false);
    }
  }, []);
  return { ocupado, erro, setErro, fazer };
}

/** Escolha entre opções em botões (forma de pagamento, papel, estado). */
export function Escolha<T extends string>({ valor, opcoes, onMudar, nome }: { valor: T | null; opcoes: { v: T; nome: string }[]; onMudar: (v: T) => void; nome: string }) {
  return (
    <div role="radiogroup" aria-label={nome} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(opcoes.length, 3)}, minmax(0, 1fr))` }}>
      {opcoes.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={valor === o.v}
          onClick={() => onMudar(o.v)}
          className={`flex min-h-12 items-center justify-center rounded-xl border px-2 text-center text-sm font-semibold ${valor === o.v ? "border-strong bg-strong text-on-strong" : "border-line bg-surface"}`}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}
