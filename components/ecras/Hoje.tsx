"use client";
import Link from "next/link";
import { AlertTriangle, CloudOff, BedDouble, CalendarCheck, DoorOpen, LogIn, LogOut, Receipt, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { api } from "@/lib/api";
import { CHAVES } from "@/lib/semRede";
import { useLigacao } from "@/lib/sem-rede/react";
import { data, hora, kz, plural } from "@/lib/formato";
import type { AvisoSemRede, Eu, SaldoPorPagar } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { AvisoCopia, Erro, ErroDeCarga, useAccao, useCarga } from "@/components/comum";
import { MarcaAlerta, useAlertasReservas } from "@/components/AlertaHospede";

function Numero({ icone, valor, nome, href }: { icone: React.ReactNode; valor: string | number; nome: string; href?: string }) {
  const corpo = (
    <>
      <span className="flex items-center gap-2 text-sm text-muted">{icone}{nome}</span>
      <span className="mt-1 block font-display text-2xl font-bold tabular-nums">{valor}</span>
    </>
  );
  return href ? <Link href={href} className="card block p-4 hover:border-muted">{corpo}</Link> : <div className="card p-4">{corpo}</div>;
}

/** Quando sai: por horas, a hora do fim; por noites, o dia. Atraso e «hoje» sempre por escrito, não só pela cor. */
function QuandoSai({ s, hoje }: { s: SaldoPorPagar; hoje: string }) {
  if (s.por_horas) {
    // O dia do fim em Luanda: se não for hoje, diz-se também o dia.
    const diaFim = s.fim ? new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date(s.fim)) : hoje;
    const quando = diaFim === hoje ? `às ${hora(s.fim)}` : `a ${data(diaFim)}, às ${hora(s.fim)}`;
    return s.atrasada
      ? <span className="font-semibold text-danger">passou da hora: devia ter saído {quando}</span>
      : <span>por horas · sai {quando}</span>;
  }
  if (s.atrasada) return <span className="font-semibold text-danger">devia ter saído a {data(s.saida)}</span>;
  if (s.sai_hoje) return <span className="font-semibold">sai hoje</span>;
  return <span>sai a {data(s.saida)}</span>;
}

/** Hóspedes em casa cuja conta do quarto ainda tem alguma coisa a pagar se saíssem hoje. */
function SaldosPorPagar() {
  const { dados, erro, recarregar } = useCarga(() => api.saldosPorPagar(), [], CHAVES.saldos);
  const saldos = dados?.saldos ?? [];
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold">
        <Receipt size={18} aria-hidden />Saldos por pagar{dados && ` (${saldos.length})`}
      </h2>
      {erro && !dados ? (
        <ErroDeCarga erro={erro} onTentar={recarregar} />
      ) : !dados ? (
        <p className="text-sm text-muted" role="status">A carregar…</p>
      ) : saldos.length === 0 ? (
        <p className="text-sm text-muted">Nenhum hóspede em casa tem saldo por pagar.</p>
      ) : (
        <>
          <p className="text-sm text-muted">O que cada hóspede em casa teria de pagar se saísse hoje, já com a caução descontada.</p>
          <ul className="space-y-2">
            {saldos.map((s) => (
              <li key={s.id}>
                <Link href={`/reserva?r=${s.id}`} className="card flex items-center justify-between gap-3 p-3.5 hover:border-muted">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{s.hospede}</span>
                    <span className="block text-sm text-muted">
                      {s.quarto ? `Quarto ${s.quarto}` : "Quarto por escolher"} · <QuandoSai s={s} hoje={dados.hoje} />
                      {s.caucao > 0 && ` · caução de ${kz(s.caucao)} descontada`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[15px] font-bold tabular-nums">{kz(s.por_pagar)}</span>
                    <span className="block text-xs text-muted">por pagar</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="card flex items-center justify-between gap-3 px-3.5 py-3">
            <span className="text-[15px] font-semibold">Total por pagar</span>
            <span className="text-[15px] font-bold tabular-nums">{kz(dados.total)}</span>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * O que chegou de aparelhos sem internet e não ficou como se fez: reserva noutro quarto, sem lugar (é preciso
 * contactar o hóspede) ou recusada. Fica aqui para toda a recepção até alguém carregar em «Visto».
 */
function FeitasSemInternet() {
  const ligado = useLigacao();
  const { dados, setDados } = useCarga(() => api.enviosAvisos(), [ligado], ligado ? CHAVES.avisos : null);
  const a = useAccao();
  const lista: AvisoSemRede[] = dados ?? [];
  if (lista.length === 0) return null;
  return (
    <section className="card space-y-3 border-danger/40 p-4">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-danger">
        <CloudOff size={18} aria-hidden />Feito sem internet: precisa de atenção ({lista.length})
      </h2>
      <Erro texto={a.erro} />
      <ul className="space-y-2">
        {lista.map((x) => (
          <li key={x.envio} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line p-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">
                {x.accao === "reserva" ? `Reserva de ${x.hospede ?? "hóspede"}` : x.accao === "checkin" ? `Check-in de ${x.hospede ?? "hóspede"}` : x.accao === "checkout" ? `Check-out de ${x.hospede ?? "hóspede"}` : "Limpeza"}
                {x.estado === "sem_lugar" ? " · sem lugar" : x.estado === "quarto_mudado" ? " · outro quarto" : x.estado === "aviso" ? " · a conferir" : " · não ficou feita"}
              </span>
              {x.mensagem && <span className="block text-sm">{x.mensagem}</span>}
              <span className="block text-xs text-muted">
                Feita às {hora(x.feita_em)}{x.por ? ` por ${x.por}` : ""} · chegou às {hora(x.recebido_em)}
                {x.telefone && <> · <a className="font-semibold underline" href={`tel:${x.telefone}`}>{x.telefone}</a></>}
              </span>
            </span>
            <span className="flex shrink-0 gap-2">
              {x.reserva_id && <Link href={`/reserva?r=${x.reserva_id}`} className="btn btn-ghost btn-sm">Abrir</Link>}
              <button type="button" className="btn btn-ghost btn-sm" disabled={a.ocupado}
                onClick={async () => { const r = await a.fazer(() => api.envioVisto(x.envio)); if (r) setDados(r); }}>
                Visto
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** O dia da recepção: chegadas, saídas, saldos por pagar, ocupação, quartos por limpar, pedidos online e o dinheiro do dia. */
/** Para o gerente: quantas operações estão por conferir (se falhar ou não houver, não aparece nada). */
function PorConferir() {
  const { dados } = useCarga(() => api.ocorrencias(), []);
  const n = dados?.por_conferir ?? 0;
  if (n === 0) return null;
  return (
    <Link href="/gestao?aba=conferir" className="card flex items-center justify-between gap-3 bg-accent-soft p-4 text-accent-text">
      <span className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} aria-hidden />{plural(n, "operação por conferir", "operações por conferir")}</span>
      <span className="text-sm font-bold">Ver</span>
    </Link>
  );
}

function Hoje({ eu }: { eu: Eu }) {
  const { dados: p, erro, recarregar, copiaEm } = useCarga(() => api.painel(), [], CHAVES.painel);
  // Os quartos com problemas da verificação da limpeza (se falhar, o resto do ecrã continua).
  const problemas = useCarga(() => api.problemasAbertos(), [], CHAVES.problemas);
  const comProblemas = problemas.dados?.quartos ?? 0;
  // Lista negra: quem chega hoje e foi mal avaliado (sem internet, nada).
  const niveis = useAlertasReservas((p?.chegadas ?? []).map((c) => c.id));
  if (erro && !p) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!p) return <Carregar />;
  const dinheiro = p.dinheiro.numerario + p.dinheiro.multicaixa + p.dinheiro.transferencia;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h-title">Hoje</h1>
        <div className="flex gap-2">
          <Link href="/reservas?nova=1" className="btn btn-primary btn-sm"><CalendarCheck size={15} aria-hidden />Nova reserva</Link>
          <Link href="/fecho" className="btn btn-ghost btn-sm">{p.fecho ? "Dia fechado" : "Fechar o dia"}</Link>
        </div>
      </div>

      <AvisoCopia em={copiaEm} />

      <FeitasSemInternet />

      {eu.papel === "gerente" && <PorConferir />}

      {p.pedidos_online > 0 && (
        <Link href="/reservas?aba=online" className="card flex items-center justify-between gap-3 bg-accent-soft p-4 text-accent-text">
          <span className="font-semibold">{plural(p.pedidos_online, "pedido de reserva online por responder", "pedidos de reserva online por responder")}</span>
          <span className="text-sm font-bold">Ver</span>
        </Link>
      )}

      {comProblemas > 0 && (
        <Link href="/verificacoes" className="card flex items-center justify-between gap-3 border-danger/40 bg-danger-soft p-4 text-danger">
          <span className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} aria-hidden />Quartos com problemas ({comProblemas})</span>
          <span className="text-sm font-bold">Ver</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero icone={<BedDouble size={15} aria-hidden />} nome="Ocupação" valor={`${p.ocupacao}%`} href="/mapa" />
        <Numero icone={<DoorOpen size={15} aria-hidden />} nome="Hóspedes em casa" valor={p.em_casa} />
        <Numero icone={<Sparkles size={15} aria-hidden />} nome="Quartos por limpar" valor={p.por_limpar} href="/limpeza" />
        <Numero icone={<Wallet size={15} aria-hidden />} nome="Recebido hoje" valor={kz(dinheiro)} href="/fecho" />
      </div>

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
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate text-[15px] font-semibold">{c.hospede}</span><MarcaAlerta nivel={niveis[c.id]} /></span>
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

      <SaldosPorPagar />

      <p className="text-sm text-muted">
        {plural(p.quartos, "quarto disponível", "quartos disponíveis")}
        {p.fora_servico > 0 && ` · ${plural(p.fora_servico, "fora de serviço", "fora de serviço")}`}
        {" · "}<Link href="/verificacoes" className="font-semibold underline">Verificação dos quartos</Link>
      </p>
    </div>
  );
}

export function PaginaHoje() {
  return <Moldura papeis={["gerente", "recepcao"]}>{(eu) => <Hoje eu={eu} />}</Moldura>;
}
