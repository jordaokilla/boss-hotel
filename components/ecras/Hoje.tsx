"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { BedDouble, CalendarCheck, Clock, DoorOpen, LogIn, LogOut, Sparkles, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { data, kz, plural } from "@/lib/formato";
import type { EstadiaHoras } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { ErroDeCarga, RelogioPill, intervaloHoras, relogioDe, useAgora, useCarga, useRecarregarSempre } from "@/components/comum";
import { AlugarHoras, fecharSoAqui } from "@/components/ecras/AlugarHoras";

function Numero({ icone, valor, nome, href }: { icone: React.ReactNode; valor: string | number; nome: string; href?: string }) {
  const corpo = (
    <>
      <span className="flex items-center gap-2 text-sm text-muted">{icone}{nome}</span>
      <span className="mt-1 block font-display text-2xl font-bold tabular-nums">{valor}</span>
    </>
  );
  return href ? <Link href={href} className="card block p-4 hover:border-muted">{corpo}</Link> : <div className="card p-4">{corpo}</div>;
}

/** Os quartos alugados por horas, do fim mais próximo para o mais longe; os que já passaram da hora em primeiro. */
function PorHoras({ lista, agora }: { lista: EstadiaHoras[]; agora: number }) {
  const atrasados = lista.filter((e) => relogioDe(e.fim, agora).estado !== "a_decorrer").length;
  return (
    <section className="space-y-2" aria-labelledby="por-horas">
      <h2 id="por-horas" className="flex items-center gap-2 font-display text-lg font-bold">
        <Clock size={18} aria-hidden />Por horas ({lista.length})
        {atrasados > 0 && <span className="pill bg-danger-soft text-danger">{plural(atrasados, "a terminar ou terminado", "a terminar ou terminados")}</span>}
      </h2>
      {lista.length === 0 ? (
        <p className="text-sm text-muted">Nenhum quarto alugado por horas agora.</p>
      ) : (
        <ul className="space-y-2">
          {lista.map((e) => {
            const { estado } = relogioDe(e.fim, agora);
            const alerta = estado === "terminado" || estado === "excedido";
            return (
              <li key={e.id}>
                <Link href={`/reserva?r=${e.id}`} className={`card flex items-center justify-between gap-3 p-3.5 hover:border-muted ${alerta ? "border-danger" : estado === "a_terminar" ? "border-accent" : ""}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">Quarto {e.quarto} · {e.hospede}</span>
                    <span className="block truncate text-sm text-muted">{intervaloHoras(e.inicio, e.fim)} · {plural(e.horas, "hora", "horas")} · {e.tipo}</span>
                    <span className="mt-1 block"><RelogioPill fim={e.fim} agora={agora} /></span>
                  </span>
                  <span className={`btn btn-sm shrink-0 ${alerta ? "btn-strong" : "btn-ghost"}`}>{alerta ? "Resolver" : "Abrir"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** O dia da recepção: chegadas, saídas, ocupação, quartos por limpar, pedidos online e o dinheiro do dia. */
function Hoje() {
  const { dados: p, erro, recarregar } = useCarga(() => api.painel(), []);
  const params = useSearchParams();
  const router = useRouter();
  const agora = useAgora();
  const alugar = params.get("alugar") === "1";
  useRecarregarSempre(recarregar, !!p?.aluguer_horas);
  if (erro && !p) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!p) return <Carregar />;
  const dinheiro = p.dinheiro.numerario + p.dinheiro.multicaixa + p.dinheiro.transferencia;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h-title">Hoje</h1>
        <div className="flex flex-wrap gap-2">
          {p.aluguer_horas && <Link href="/hoje?alugar=1" className="btn btn-strong btn-sm"><Clock size={15} aria-hidden />Alugar por horas</Link>}
          <Link href="/reservas?nova=1" className="btn btn-primary btn-sm"><CalendarCheck size={15} aria-hidden />Nova reserva</Link>
          <Link href="/fecho" className="btn btn-ghost btn-sm">{p.fecho ? "Dia fechado" : "Fechar o dia"}</Link>
        </div>
      </div>

      {p.pedidos_online > 0 && (
        <Link href="/reservas?aba=online" className="card flex items-center justify-between gap-3 border-accent bg-accent-soft p-4 text-accent-text">
          <span className="font-semibold">{plural(p.pedidos_online, "pedido de reserva online por responder", "pedidos de reserva online por responder")}</span>
          <span className="text-sm font-bold">Ver</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero icone={<BedDouble size={15} aria-hidden />} nome="Ocupação" valor={`${p.ocupacao}%`} href="/mapa" />
        <Numero icone={<DoorOpen size={15} aria-hidden />} nome="Hóspedes em casa" valor={p.em_casa} />
        <Numero icone={<Sparkles size={15} aria-hidden />} nome="Quartos por limpar" valor={p.por_limpar} href="/limpeza" />
        <Numero icone={<Wallet size={15} aria-hidden />} nome="Recebido hoje" valor={kz(dinheiro)} href="/fecho" />
      </div>

      {p.aluguer_horas && <PorHoras lista={p.por_horas ?? []} agora={agora} />}

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><LogIn size={18} aria-hidden />Chegadas ({p.chegadas.length})</h2>
        {p.chegadas.length === 0 ? (
          <p className="text-sm text-muted">Ninguém por chegar hoje.</p>
        ) : (
          <ul className="space-y-2">
            {p.chegadas.map((c) => (
              <li key={c.id}>
                <Link href={`/reserva?r=${c.id}`} className="card flex items-center justify-between gap-3 p-3.5 hover:border-muted">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{c.hospede}</span>
                    <span className="block truncate text-sm text-muted">
                      {c.tipo} · {c.quarto ? `quarto ${c.quarto}` : "quarto por escolher"} · {plural(c.pessoas, "pessoa", "pessoas")} · até {data(c.saida)}
                      {c.caucao > 0 && ` · caução ${kz(c.caucao)}`}
                    </span>
                  </span>
                  <span className="btn btn-primary btn-sm shrink-0">Check-in</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold"><LogOut size={18} aria-hidden />Saídas ({p.saidas.length})</h2>
        {p.saidas.length === 0 ? (
          <p className="text-sm text-muted">Ninguém por sair hoje.</p>
        ) : (
          <ul className="space-y-2">
            {p.saidas.map((s) => (
              <li key={s.id}>
                <Link href={`/reserva?r=${s.id}`} className="card flex items-center justify-between gap-3 p-3.5 hover:border-muted">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{s.hospede}</span>
                    <span className="block truncate text-sm text-muted">
                      Quarto {s.quarto} · {s.tipo}
                      {s.atrasada && <span className="font-semibold text-danger"> · devia ter saído a {data(s.saida)}</span>}
                    </span>
                  </span>
                  <span className="btn btn-strong btn-sm shrink-0">Check-out</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-muted">
        {plural(p.quartos, "quarto disponível", "quartos disponíveis")}
        {p.fora_servico > 0 && ` · ${plural(p.fora_servico, "fora de serviço", "fora de serviço")}`}
      </p>

      <Folha aberta={alugar} titulo="Alugar por horas" onFechar={() => fecharSoAqui(router, "/hoje")}>
        {alugar && <AlugarHoras />}
      </Folha>
    </div>
  );
}

export function PaginaHoje() {
  return <Moldura papeis={["gerente", "recepcao"]}>{() => <Hoje />}</Moldura>;
}
