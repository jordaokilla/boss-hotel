"use client";
import Link from "next/link";
import { useState } from "react";
import { Building2, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { ESTADO_RESERVA, data, kz, plural } from "@/lib/formato";
import type { Cliente, CreditoEmpresa, EstadoCredito } from "@/lib/tipos";
import { Carregar } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { Erro, ErroDeCarga, useAccao, useCarga } from "@/components/comum";
import { AvisoCredito, EscolherCliente } from "@/components/Empresa";
import { lerKz } from "@/components/Precos";

const PILL: Record<EstadoCredito, { nome: string; cls: string }> = {
  passa: { nome: "Passa o limite", cls: "bg-danger-soft text-danger" },
  perto: { nome: "Perto do limite", cls: "bg-accent-soft text-accent-text" },
  ok: { nome: "Dentro do limite", cls: "bg-success-soft text-success" },
  sem_limite: { nome: "Sem limite", cls: "bg-divider text-muted" },
};

const kzCampo = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

/** O limite de crédito de uma empresa (vazio = sem limite). */
function CampoLimite({ id, valor, onMudar }: { id: string; valor: string; onMudar: (v: string) => void }) {
  return (
    <div>
      <label className="field-label" htmlFor={id}>Limite de crédito (Kz, com IVA)</label>
      <input id={id} className="field tabular-nums" inputMode="decimal" placeholder="Sem limite" value={valor} onChange={(e) => onMudar(e.target.value)} />
      <p className="hint">Conta o que a empresa deve (facturas por pagar) mais as estadias dela que ainda decorrem. Passar o limite avisa a recepção, mas não impede reservar nem fazer o check-out. Vazio = sem limite.</p>
    </div>
  );
}

function FolhaNova({ onFeito }: { onFeito: () => void }) {
  const [empresa, setEmpresa] = useState<Cliente | null>(null);
  const [limite, setLimite] = useState("");
  const a = useAccao();
  const valor = lerKz(limite);
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (empresa && valor !== null && await a.fazer(() => api.empresaLimite(empresa.id, valor))) onFeito(); }}>
      <EscolherCliente valor={empresa} onMudar={setEmpresa} empresa comNif id="emp-procurar" />
      <CampoLimite id="emp-limite" valor={limite} onMudar={setLimite} />
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !empresa || valor === null}>{a.ocupado ? "A guardar…" : "Guardar o limite"}</button>
    </form>
  );
}

function FolhaDetalhe({ id, onMudou }: { id: string; onMudou: () => void }) {
  const { dados: e, erro, recarregar } = useCarga(() => api.empresa(id), [id]);
  const [limite, setLimite] = useState<string | null>(null);
  const a = useAccao();
  if (erro && !e) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!e) return <Carregar />;
  const texto = limite ?? kzCampo(e.limite);
  const valor = texto.trim() === "" ? null : lerKz(texto);
  const invalido = texto.trim() !== "" && valor === null;
  return (
    <div className="space-y-5">
      <AvisoCredito c={e} comEsta={false} titulo={`${e.nome}${e.nif ? ` · NIF ${e.nif}` : ""}`} />
      <form className="space-y-3" onSubmit={async (ev) => {
        ev.preventDefault();
        if (await a.fazer(() => api.empresaLimite(e.id, valor))) { setLimite(null); await recarregar(); onMudou(); }
      }}>
        <CampoLimite id="emp-limite-d" valor={texto} onMudar={setLimite} />
        <Erro texto={a.erro} />
        <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || invalido || limite === null}>{a.ocupado ? "A guardar…" : "Guardar o limite"}</button>
      </form>

      <section className="space-y-2">
        <h3 className="font-display font-bold">Facturas por pagar</h3>
        {e.facturas.length === 0 ? <p className="text-sm text-muted">Nenhuma factura por pagar.</p> : (
          <ul className="card divide-y divide-line px-4">
            {e.facturas.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
                <span className="min-w-0"><span className="block truncate font-semibold">{f.numero}</span><span className="text-sm text-muted">{data(f.data, true)}{f.vencimento ? ` · vence a ${data(f.vencimento, true)}` : ""}</span></span>
                <span className="shrink-0 tabular-nums">{kz(f.por_pagar)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Os pagamentos registam-se no BOSS, em Facturação › Contas a receber.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-display font-bold">Estadias</h3>
        {e.reservas.length === 0 ? <p className="text-sm text-muted">Ainda nenhuma estadia em nome desta empresa.</p> : (
          <ul className="card divide-y divide-line px-4">
            {e.reservas.map((r) => (
              <li key={r.id}>
                <Link href={`/reserva?r=${r.id}`} className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.hospede}</span>
                    <span className="text-sm text-muted">{data(r.entrada)} a {data(r.saida, true)}{r.quarto ? ` · quarto ${r.quarto}` : ""} · {ESTADO_RESERVA[r.estado]}</span>
                  </span>
                  {r.por_pagar != null && <span className="shrink-0 tabular-nums">{kz(r.por_pagar)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {e.pessoas.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-display font-bold">Hóspedes ligados</h3>
          <ul className="card divide-y divide-line px-4">
            {e.pessoas.map((h) => (
              <li key={h.id} className="py-2.5 text-[15px]"><span className="font-semibold">{h.nome}</span> <span className="text-sm text-muted">{h.telefone ?? h.email ?? ""}</span></li>
            ))}
          </ul>
          <p className="text-xs text-muted">Da próxima vez que um destes hóspedes reservar, a empresa já aparece na reserva.</p>
        </section>
      )}
    </div>
  );
}

/** Gestão › Empresas: limite de crédito, o que cada empresa deve, quem está em casa e as estadias. */
export function Empresas() {
  const { dados, erro, recarregar } = useCarga(() => api.empresas(), []);
  const [folha, setFolha] = useState<null | "nova" | string>(null);
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const aberta = folha && folha !== "nova" ? dados.find((e) => e.id === folha) : null;
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">
          Empresas cujos hóspedes ficam em nome delas e pagam depois (a crédito). Ponha um limite a cada uma: quando passar, a recepção recebe um aviso na reserva e no check-out.
        </p>
        <button type="button" className="btn btn-primary btn-sm shrink-0" onClick={() => setFolha("nova")}><Plus size={15} aria-hidden />Empresa</button>
      </div>
      {dados.length === 0 ? (
        <div className="card space-y-2 p-6 text-center">
          <Building2 size={28} aria-hidden className="mx-auto text-muted" />
          <p className="font-semibold">Ainda não há empresas</p>
          <p className="text-sm text-muted">Aparecem aqui quando uma reserva fica em nome de uma empresa ou quando lhe põe um limite de crédito.</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {dados.map((e: CreditoEmpresa) => (
            <li key={e.id}>
              <button type="button" className="card w-full space-y-2 p-4 text-left hover:border-strong" onClick={() => setFolha(e.id)}>
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><span className="block truncate font-semibold">{e.nome}</span>{e.nif && <span className="text-sm text-muted">NIF {e.nif}</span>}</span>
                  <span className={`pill shrink-0 ${PILL[e.estado].cls}`}>{PILL[e.estado].nome}</span>
                </div>
                <p className="flex items-baseline justify-between gap-3 tabular-nums">
                  <span className="font-display text-lg font-bold">{kz(e.total)}</span>
                  <span className="text-sm text-muted">{e.limite == null ? "sem limite" : `de ${kz(e.limite)}`}</span>
                </p>
                {e.limite != null && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-divider" aria-hidden>
                    <div className={`h-full rounded-full ${e.estado === "passa" ? "bg-danger" : e.estado === "perto" ? "bg-accent" : "bg-success"}`} style={{ width: `${Math.min(100, e.limite > 0 ? (e.total / e.limite) * 100 : 100)}%` }} />
                  </div>
                )}
                <p className="text-sm text-muted">
                  {[e.em_casa ? `${plural(e.em_casa, "hóspede", "hóspedes")} em casa` : null, e.por_chegar ? `${plural(e.por_chegar, "reserva", "reservas")} por chegar` : null,
                    `${plural(e.estadias_12_meses ?? 0, "estadia", "estadias")} em 12 meses`].filter(Boolean).join(" · ")}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Folha aberta={folha === "nova"} titulo="Limite de crédito de uma empresa" onFechar={() => setFolha(null)}>
        {folha === "nova" && <FolhaNova onFeito={() => { setFolha(null); recarregar(); }} />}
      </Folha>
      <Folha aberta={!!aberta} titulo={aberta?.nome ?? "Empresa"} onFechar={() => setFolha(null)}>
        {aberta && <FolhaDetalhe id={aberta.id} onMudou={recarregar} />}
      </Folha>
    </div>
  );
}
