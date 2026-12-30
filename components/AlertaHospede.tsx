"use client";
import { useEffect, useState } from "react";
import { ShieldAlert, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import { MOTIVO_ALERTA, NIVEL_ALERTA, PELO_ALERTA, data } from "@/lib/formato";
import type { AlertaHospede, DadosAvaliacao, MotivoAlerta, NivelAlerta } from "@/lib/tipos";
import { Erro, Escolha, useAccao } from "@/components/comum";

/*
 * Lista negra de hóspedes: avisa a recepção quando volta alguém que um hotel da empresa avaliou mal.
 * Só avisa, nunca impede: quem está ao balcão decide. Sem internet não há avisos (os pedidos falham em silêncio).
 */

/** «Lista negra» ou «Atenção» ao lado do nome, nas listas. */
export function MarcaAlerta({ nivel }: { nivel: NivelAlerta | null | undefined }) {
  if (!nivel) return null;
  return nivel === "lista_negra"
    ? <span className="pill shrink-0 bg-danger-soft text-danger"><ShieldAlert size={12} aria-hidden />Lista negra</span>
    : <span className="pill shrink-0 bg-accent-soft text-accent-text"><TriangleAlert size={12} aria-hidden />Atenção</span>;
}

function juntar(l: string[]): string {
  return l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`;
}

/** Os avisos da pessoa, o mais grave primeiro. Um aviso só pelo nome diz para confirmar o documento. */
export function AvisoHospede({ alertas }: { alertas: AlertaHospede[] | null | undefined }) {
  if (!alertas || alertas.length === 0) return null;
  return (
    <div className="space-y-2" role="alert">
      {alertas.map((a) => {
        const negra = a.nivel === "lista_negra";
        const pelo = a.pelo.filter((p) => p !== "hospede");
        return (
          <div key={a.id} className={`rounded-xl p-3.5 text-sm ${negra ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-text"}`}>
            <p className="flex items-start gap-2 font-semibold">
              {negra ? <ShieldAlert size={17} aria-hidden className="mt-px shrink-0" /> : <TriangleAlert size={17} aria-hidden className="mt-px shrink-0" />}
              <span>
                {a.forte
                  ? `${NIVEL_ALERTA[a.nivel]}: ${a.nome}`
                  : `Pode ser alguém da lista: ${a.nome} (${NIVEL_ALERTA[a.nivel].toLowerCase()})`}
              </span>
            </p>
            <p className="mt-1.5 text-ink">{a.nota}</p>
            {a.motivos.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-1">
                {a.motivos.map((m) => <span key={m} className="pill bg-surface text-ink">{MOTIVO_ALERTA[m]}</span>)}
              </p>
            )}
            <p className="mt-1.5 text-xs text-muted">
              Registado {a.criado_por ? `por ${a.criado_por} ` : ""}a {data(a.criado_em.slice(0, 10), true)} · {a.hotel}{a.reserva_numero ? `, reserva n.º ${a.reserva_numero}` : ""}.
              {pelo.length > 0 && ` Reconhecido pelo ${juntar(pelo.map((p) => PELO_ALERTA[p].replace(/^o /, "")))}.`}
              {!a.forte && " Só o nome coincide: confirme o documento antes de concluir que é a mesma pessoa."}
            </p>
          </div>
        );
      })}
      <p className="text-xs text-muted">É um aviso: pode receber o hóspede na mesma. O gerente pode retirar a avaliação em Gestão › Lista negra.</p>
    </div>
  );
}

/** Avisos para os dados que se estão a escrever (procura com uma pequena espera). Sem dados ou sem internet, vazio. */
export function useAlertas(p: { reserva?: string | null; hospede_id?: string | null; nome?: string | null; documento?: string | null; telefone?: string | null; email?: string | null } | null) {
  const [alertas, setAlertas] = useState<AlertaHospede[]>([]);
  const chave = JSON.stringify(p);
  useEffect(() => {
    let vivo = true;
    const pedido = chave === "null" ? null : (JSON.parse(chave) as Record<string, string | null>);
    const vazio = !pedido || !Object.values(pedido).some((v) => v && String(v).trim().length >= 2);
    const t = setTimeout(() => {
      if (vazio) { setAlertas([]); return; }
      api.hospedeAlertas(pedido!).then((l) => vivo && setAlertas(l)).catch(() => vivo && setAlertas([]));
    }, vazio ? 0 : 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [chave]);
  return alertas;
}

/** O nível de cada reserva de uma lista (Hoje, Reservas, Pedidos online). Sem internet, nada. */
export function useAlertasReservas(ids: string[]) {
  const [niveis, setNiveis] = useState<Record<string, NivelAlerta>>({});
  const chave = [...new Set(ids)].sort().join(",");
  useEffect(() => {
    let vivo = true;
    if (!chave) { setTimeout(() => vivo && setNiveis({}), 0); return () => { vivo = false; }; }
    api.alertasReservas(chave.split(",")).then((r) => vivo && setNiveis(r ?? {})).catch(() => {});
    return () => { vivo = false; };
  }, [chave]);
  return niveis;
}

const MOTIVOS = Object.keys(MOTIVO_ALERTA) as MotivoAlerta[];

/**
 * Avaliar um hóspede (da reserva) ou, só o gerente, registar alguém à mão (`reserva` vazio: pede o nome e o documento,
 * o telefone ou o email).
 */
export function FormAvaliar({ reserva, nome, onFeito }: { reserva: string | null; nome?: string; onFeito: (alertas: AlertaHospede[]) => void }) {
  const [nivel, setNivel] = useState<NivelAlerta | null>(null);
  const [motivos, setMotivos] = useState<MotivoAlerta[]>([]);
  const [nota, setNota] = useState("");
  const [nomeMao, setNomeMao] = useState("");
  const [documento, setDocumento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const a = useAccao();
  const aMao = !reserva;
  const identificado = !aMao || (nomeMao.trim() && (documento.trim() || telefone.trim() || email.trim()));
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const p: DadosAvaliacao = aMao
        ? { nivel: nivel!, motivos, nota, nome: nomeMao, documento, telefone, email }
        : { reserva, nivel: nivel!, motivos, nota };
      const r = await a.fazer(() => api.hospedeAvaliar(p));
      if (r) onFeito(r.alertas);
    }}>
      {aMao ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">Para alguém que ainda não ficou neste hotel (por exemplo, um caso conhecido de outro hotel). Indique o nome e pelo menos o documento, o telefone ou o email.</p>
          <input className="field" placeholder="Nome completo" aria-label="Nome" value={nomeMao} onChange={(e) => setNomeMao(e.target.value)} maxLength={120} required />
          <input className="field" placeholder="Número do documento (BI, passaporte…)" aria-label="Número do documento" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={40} />
          <div className="grid grid-cols-2 gap-2">
            <input className="field" type="tel" inputMode="tel" placeholder="Telefone" aria-label="Telefone" value={telefone} onChange={(e) => setTelefone(e.target.value)} maxLength={40} />
            <input className="field" type="email" inputMode="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">
          Quando {nome ?? "este hóspede"} voltar a qualquer hotel da empresa, o BOSS avisa a recepção pelo número do documento, pelo telefone, pelo email ou pelo nome.
          Não impede a reserva: só avisa.
        </p>
      )}
      <div>
        <span className="field-label">Nível</span>
        <Escolha nome="Nível" valor={nivel} onMudar={setNivel} opcoes={[{ v: "atencao", nome: "Atenção" }, { v: "lista_negra", nome: "Lista negra" }]} />
        <p className="hint">{nivel === "lista_negra" ? "Lista negra: o hotel prefere não voltar a recebê-lo." : "Atenção: pode ficar, mas com cuidado (por exemplo, pedir a caução à entrada)."}</p>
      </div>
      <div>
        <span className="field-label">O que aconteceu</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Motivos">
          {MOTIVOS.map((m) => {
            const on = motivos.includes(m);
            return (
              <button key={m} type="button" aria-pressed={on} className={`tab ${on ? "tab-on" : ""}`}
                onClick={() => setMotivos(on ? motivos.filter((x) => x !== m) : [...motivos, m])}>{MOTIVO_ALERTA[m]}</button>
            );
          })}
        </div>
        <textarea className="field mt-2" rows={3} maxLength={500} placeholder="Descreva os factos (o que aconteceu e quando)" aria-label="Descrição do que aconteceu" value={nota} onChange={(e) => setNota(e.target.value)} required />
        <p className="hint">Escreva só factos. O hóspede pode pedir para saber o que o hotel guardou sobre ele.</p>
      </div>
      <Erro texto={a.erro} />
      <button type="submit" className={`btn w-full ${nivel === "lista_negra" ? "btn-danger" : "btn-primary"}`} disabled={a.ocupado || !nivel || nota.trim().length < 3 || !identificado}>
        {a.ocupado ? "A guardar…" : nivel === "lista_negra" ? "Pôr na lista negra" : "Guardar a avaliação"}
      </button>
    </form>
  );
}
