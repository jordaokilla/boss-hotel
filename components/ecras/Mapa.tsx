"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import { CHAVES } from "@/lib/semRede";
import { diaSemana, hojeEmLuanda, noites, somaDias } from "@/lib/formato";
import type { Mapa as DadosMapa } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { AvisoCopia, ErroDeCarga, LimpezaPill, useCarga } from "@/components/comum";

const DIAS = 14;

const COR: Record<string, string> = {
  confirmada: "bg-accent-soft text-accent-text border-accent/40",
  em_casa: "bg-success-soft text-success border-success/40",
  pendente: "bg-surface text-muted border-dashed border-muted",
};

type Bloco = DadosMapa["reservas"][number];

/** Uma linha do mapa: os dias, com as reservas como faixas que ocupam as suas noites. */
function Linha({ dias, reservas, tipoDoQuarto, vazio }: { dias: string[]; reservas: Bloco[]; tipoDoQuarto: string; vazio: (dia: string) => void }) {
  const celulas: React.ReactNode[] = [];
  let i = 0;
  while (i < dias.length) {
    const dia = dias[i];
    const r = reservas.find((x) => x.entrada <= dia && dia < x.saida);
    if (r) {
      const fim = r.saida < somaDias(dias[dias.length - 1], 1) ? r.saida : somaDias(dias[dias.length - 1], 1);
      const span = noites(dia, fim);
      celulas.push(
        <td key={dia} colSpan={span} className="p-0.5">
          <Link href={`/reserva?r=${r.id}`} className={`block truncate rounded-md border px-1.5 py-1.5 text-xs font-semibold ${COR[r.estado] ?? ""}`} title={`${r.hospede} · n.º ${r.numero}${r.tipo ? ` · ${r.tipo}` : ""}`}>
            {r.hospede}
            {/* Vendido como outro tipo do mesmo quarto (por exemplo solteiro duplo num quarto solteiro). */}
            {r.tipo && r.tipo !== tipoDoQuarto && <span className="font-normal opacity-80"> · {r.tipo}</span>}
          </Link>
        </td>,
      );
      i += span;
    } else {
      celulas.push(
        <td key={dia} className="p-0.5">
          <button type="button" onClick={() => vazio(dia)} className="block h-8 w-full rounded-md hover:bg-divider" aria-label={`Reservar a ${diaSemana(dia)}`} />
        </td>,
      );
      i += 1;
    }
  }
  return <>{celulas}</>;
}

function Mapa() {
  const router = useRouter();
  const [de, setDe] = useState(hojeEmLuanda());
  const { dados: m, erro, recarregar, copiaEm } = useCarga(() => api.mapa(de, DIAS), [de], CHAVES.mapa(de, DIAS));
  if (erro && !m) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!m) return <Carregar />;
  const dias = Array.from({ length: DIAS }, (_, k) => somaDias(m.de, k));
  // Só os tipos que já têm quartos (um tipo acabado de criar, ainda sem quartos, não aparece «cheio»).
  // Os tipos que usam os quartos de outro aparecem dentro desse.
  const tipos = m.livres_por_dia.filter((t) => !t.usa_quartos_de && m.quartos.some((q) => q.tipo_id === t.tipo_id));
  const semQuarto = m.reservas.filter((r) => !r.quarto_id && r.estado !== "pendente");
  const pendentes = m.reservas.filter((r) => r.estado === "pendente").length;
  const nova = (tipo: string, quarto: string | null, dia: string) =>
    router.push(`/reservas?nova=1&tipo=${tipo}&entrada=${dia}${quarto ? `&quarto=${quarto}` : ""}`);

  return (
    <div className="space-y-4">
      <AvisoCopia em={copiaEm} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h-title">Mapa de quartos</h1>
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDe(somaDias(de, -7))} aria-label="Semana anterior"><ChevronLeft size={16} /></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDe(hojeEmLuanda())}>Hoje</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDe(somaDias(de, 7))} aria-label="Semana seguinte"><ChevronRight size={16} /></button>
        </div>
      </div>
      <p className="text-sm text-muted">
        Toque numa reserva para a abrir, ou num espaço vazio para reservar esse quarto a partir desse dia.
        {pendentes > 0 && <> Há <Link className="font-semibold underline" href="/reservas?aba=online">{pendentes} pedidos online</Link> por responder.</>}
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-36" />
            {dias.map((d) => <col key={d} />)}
          </colgroup>
          <thead>
            <tr className="border-b border-line">
              <th className="sticky left-0 z-10 bg-surface p-2 text-left font-semibold">Quarto</th>
              {dias.map((d) => (
                <th key={d} className={`p-1 text-center text-xs font-semibold ${d === m.hoje ? "text-accent-text" : "text-muted"}`}>
                  {diaSemana(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tipos.map((t) => (
              <TipoLinhas key={t.tipo_id} tipo={t} m={m} dias={dias} nova={nova} />
            ))}
          </tbody>
        </table>
      </div>
      {semQuarto.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Reservas ainda sem quarto</h2>
          <ul className="space-y-2">
            {semQuarto.map((r) => (
              <li key={r.id}>
                <Link href={`/reserva?r=${r.id}`} className="card flex justify-between gap-3 p-3 hover:border-muted">
                  <span className="truncate font-semibold">{r.hospede}</span>
                  <span className="shrink-0 text-sm text-muted">{diaSemana(r.entrada)} a {diaSemana(r.saida)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TipoLinhas({ tipo, m, dias, nova }: { tipo: DadosMapa["livres_por_dia"][number]; m: DadosMapa; dias: string[]; nova: (tipo: string, quarto: string | null, dia: string) => void }) {
  const quartos = m.quartos.filter((q) => q.tipo_id === tipo.tipo_id);
  const partilham = m.livres_por_dia.filter((t) => t.usa_quartos_de === tipo.tipo_id);
  return (
    <>
      {[tipo, ...partilham].map((t) => (
        <tr key={t.tipo_id} className="border-b border-line bg-divider/60">
          <th className="sticky left-0 z-10 bg-divider p-2 text-left text-xs font-bold">
            {t.tipo}
            {t.usa_quartos_de && <span className="block font-normal text-muted">mesmos quartos</span>}
          </th>
          {t.dias.map((n, k) => (
            <td key={k} className={`p-1 text-center text-xs font-semibold ${n <= 0 ? "text-danger" : "text-muted"}`} title={t.usa_quartos_de ? `Quartos livres para «${t.tipo}» nessa noite (os mesmos de «${tipo.tipo}»)` : "Quartos livres deste tipo nessa noite"}>
              {n <= 0 ? "cheio" : `${n} livre${n === 1 ? "" : "s"}`}
            </td>
          ))}
        </tr>
      ))}
      {quartos.map((q) => (
        <tr key={q.id} className="border-b border-line last:border-0">
          <th className="sticky left-0 z-10 bg-surface p-2 text-left font-semibold">
            <span className="block">{q.nome}</span>
            {q.limpeza !== "limpo" && <LimpezaPill estado={q.limpeza} />}
          </th>
          <Linha dias={dias} tipoDoQuarto={q.tipo} reservas={m.reservas.filter((r) => r.quarto_id === q.id && r.estado !== "pendente")} vazio={(dia) => nova(tipo.tipo_id, q.id, dia)} />
        </tr>
      ))}
    </>
  );
}

export function PaginaMapa() {
  return <Moldura papeis={["gerente", "recepcao"]}>{() => <Mapa />}</Moldura>;
}
