"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { mensagem } from "@/lib/api";
import { Clock } from "lucide-react";
import { ESTADO_RESERVA, LIMPEZA, hora } from "@/lib/formato";
import type { EstadoReserva, Limpeza, Relogio } from "@/lib/tipos";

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

/** Carrega dados de uma função e volta a carregar quando `deps` mudam, quando se pede e quando o ecrã volta a aparecer. */
export function useCarga<T>(carregar: () => Promise<T>, deps: unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const funcao = useRef(carregar);
  useEffect(() => {
    funcao.current = carregar;
  });
  const chave = JSON.stringify(deps);
  const recarregar = useCallback(async () => {
    try {
      setDados(await funcao.current());
      setErro(null);
    } catch (err) {
      setErro(mensagem(err));
    }
    // `chave` muda quando os dados a pedir mudam (o dia, a reserva): volta a carregar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  useEffect(() => {
    const t = setTimeout(recarregar, 0);
    const aoVoltar = () => document.visibilityState === "visible" && recarregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [recarregar]);
  return { dados, erro, recarregar, setDados };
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

/** A hora de agora, que se actualiza sozinha (para os relógios das estadias por horas). */
export function useAgora(intervalo = 20000): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervalo);
    return () => clearInterval(t);
  }, [intervalo]);
  return agora;
}

/** Volta a carregar de tempos a tempos (o painel e o mapa, por causa dos alugueres por horas). */
export function useRecarregarSempre(recarregar: () => void, ligado: boolean, intervalo = 60000) {
  useEffect(() => {
    if (!ligado) return;
    const t = setInterval(() => document.visibilityState === "visible" && recarregar(), intervalo);
    return () => clearInterval(t);
  }, [recarregar, ligado, intervalo]);
}

/** O estado do relógio calculado aqui (a base também o diz, mas o ecrã fica aberto e o tempo passa). */
export function relogioDe(fim: string, agora: number): { estado: Relogio; minutos: number } {
  const minutos = Math.floor((Date.parse(fim) - agora) / 60000);
  const estado: Relogio = minutos >= 10 ? "a_decorrer" : minutos >= 0 ? "a_terminar" : minutos > -10 ? "terminado" : "excedido";
  return { estado, minutos };
}

function duracao(min: number): string {
  const m = Math.abs(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const COR_RELOGIO: Record<Relogio, string> = {
  a_decorrer: "bg-success-soft text-success",
  a_terminar: "bg-accent-soft text-accent-text",
  terminado: "bg-danger-soft text-danger",
  excedido: "bg-danger-soft text-danger ring-1 ring-danger",
};

/** «Faltam 45 min», «Termina em 8 min», «Tempo esgotado», «Excedido há 15 min» (sempre com o ícone do relógio). */
export function RelogioPill({ fim, agora }: { fim: string; agora: number }) {
  const { estado, minutos } = relogioDe(fim, agora);
  const texto = estado === "a_decorrer" ? `Faltam ${duracao(minutos)}`
    : estado === "a_terminar" ? `Termina em ${Math.max(minutos, 1)} min`
    : estado === "terminado" ? "Tempo esgotado"
    : `Excedido há ${duracao(minutos)}`;
  return <span className={`pill inline-flex items-center gap-1 ${COR_RELOGIO[estado]}`}><Clock size={12} aria-hidden />{texto}</span>;
}

/** «14h05 às 17h05». */
export function intervaloHoras(inicio: string, fim: string): string {
  return `${hora(inicio)} às ${hora(fim)}`;
}
