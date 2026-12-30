"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Building2 } from "lucide-react";
import { api } from "@/lib/api";
import { kz } from "@/lib/formato";
import type { Cliente, CreditoEmpresa, EstadoCredito } from "@/lib/tipos";

/** Procurar um cliente do BOSS (nome ou NIF). Com `empresa`, só clientes com NIF (nunca o «Consumidor final»). */
/** `empresa`: tira o «Consumidor final» (factura a crédito). `comNif`: só clientes com NIF (a empresa que paga a estadia). */
export function EscolherCliente({ valor, onMudar, empresa, comNif = false, id }: { valor: Cliente | null; onMudar: (c: Cliente | null) => void; empresa: boolean; comNif?: boolean; id?: string }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<Cliente[]>([]);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => api.clientes(texto).then((l) => vivo && setLista(l.filter((c) => (!empresa || !c.consumidor_final) && (!comNif || !!c.nif)))).catch(() => {}), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [texto, empresa, comNif]);
  if (valor) {
    return (
      <div className="card flex items-center justify-between gap-3 p-3">
        <span className="min-w-0"><span className="block truncate font-semibold">{valor.nome}</span>{valor.nif && <span className="text-sm text-muted">NIF {valor.nif}</span>}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMudar(null)}>Mudar</button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <input id={id} className="field" placeholder={comNif ? "Procurar empresa no BOSS (nome ou NIF)" : "Procurar cliente do BOSS (nome ou NIF)"} aria-label={comNif ? "Procurar empresa" : "Procurar cliente"} value={texto} onChange={(e) => setTexto(e.target.value)} />
      <ul className="max-h-48 overflow-y-auto">
        {lista.map((c) => (
          <li key={c.id}>
            <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-divider" onClick={() => onMudar(c)}>
              <span className="font-semibold">{c.nome}</span> {c.nif && <span className="text-sm text-muted">NIF {c.nif}</span>}
            </button>
          </li>
        ))}
      </ul>
      {comNif
        ? <p className="hint">A empresa é um cliente do BOSS com NIF. Se ainda não existir, crie-a no BOSS, em Facturação › Clientes.</p>
        : !empresa && <p className="hint">Sem cliente escolhido, a factura vai para «Consumidor final».</p>}
    </div>
  );
}

/**
 * O crédito de uma empresa (com a reserva, se vier), lido da base sempre que a empresa muda. `conhecido` evita ler
 * outra vez o que já se tem (a empresa da própria reserva).
 */
export function useCreditoEmpresa(cliente: string | null, reserva?: string | null, conhecido?: CreditoEmpresa | null): CreditoEmpresa | null {
  const [lido, setLido] = useState<{ chave: string; c: CreditoEmpresa } | null>(null);
  const chave = cliente ? `${cliente}:${reserva ?? ""}` : null;
  const usarConhecido = !!conhecido && conhecido.id === cliente;
  useEffect(() => {
    if (!cliente || usarConhecido) return;
    let vivo = true;
    api.empresaCredito(cliente, reserva ?? null).then((c) => vivo && setLido({ chave: `${cliente}:${reserva ?? ""}`, c })).catch(() => {});
    return () => { vivo = false; };
  }, [cliente, reserva, usarConhecido]);
  if (!cliente) return null;
  if (usarConhecido) return conhecido!;
  return lido?.chave === chave ? lido.c : null;
}

/** A empresa como cliente (para o check-out e os formulários). */
export const comoCliente = (e: CreditoEmpresa): Cliente => ({ id: e.id, nome: e.nome, nif: e.nif, consumidor_final: false });

/** A situação do crédito com outro valor para esta estadia (no check-out conta o que fica por pagar se sair hoje). */
export function comEstaEstadia(c: CreditoEmpresa, valor: number): CreditoEmpresa {
  const total = Math.round((c.em_divida + c.em_curso + valor) * 100) / 100;
  let estado: EstadoCredito = "sem_limite";
  if (c.limite != null) estado = total > c.limite ? "passa" : total >= Math.round(c.limite * 80) / 100 ? "perto" : "ok";
  return { ...c, esta_estadia: valor, total, estado, disponivel: c.limite == null ? null : Math.round((c.limite - total) * 100) / 100 };
}

const ESTILO: Record<EstadoCredito, string> = {
  passa: "border-danger/40 bg-danger-soft text-danger",
  perto: "border-accent-text/40 bg-accent-soft text-accent-text",
  ok: "border-line bg-surface",
  sem_limite: "border-line bg-surface",
};

/**
 * O que a empresa deve e o limite dela. Passar o limite é um aviso (a recepção continua), nunca um bloqueio.
 * `comEsta`: a conta inclui esta estadia (na reserva e no check-out).
 */
export function AvisoCredito({ c, comEsta = true, titulo }: { c: CreditoEmpresa; comEsta?: boolean; titulo?: string }) {
  const aviso = c.estado === "passa" || c.estado === "perto";
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${ESTILO[c.estado]}`} role={aviso ? "alert" : undefined}>
      <p className="flex items-center gap-2 font-semibold">
        {aviso ? <AlertTriangle size={16} aria-hidden className="shrink-0" /> : <Building2 size={16} aria-hidden className="shrink-0 text-muted" />}
        <span className="min-w-0 truncate">{titulo ?? c.nome}</span>
      </p>
      {c.estado === "passa" && (
        <p className="mt-1 font-medium">
          Passa o limite de crédito em {kz(c.total - (c.limite ?? 0))}. Pode continuar, mas confirme com o gerente ou peça um pagamento à empresa.
        </p>
      )}
      {c.estado === "perto" && <p className="mt-1 font-medium">Perto do limite de crédito: ficam só {kz(c.disponivel ?? 0)} disponíveis.</p>}
      <dl className={`mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums ${aviso ? "" : "text-muted"}`}>
        <dt>Facturas por pagar{c.facturas_por_pagar ? ` (${c.facturas_por_pagar})` : ""}</dt><dd className="text-right">{kz(c.em_divida)}</dd>
        {c.estadias_em_curso > 0 && <><dt>Outras estadias em curso ({c.estadias_em_curso})</dt><dd className="text-right">{kz(c.em_curso)}</dd></>}
        {comEsta && <><dt>Esta estadia</dt><dd className="text-right">{kz(c.esta_estadia)}</dd></>}
        <dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{kz(c.total)}</dd>
        <dt>Limite</dt><dd className="text-right">{c.limite == null ? "Sem limite" : kz(c.limite)}</dd>
      </dl>
    </div>
  );
}
