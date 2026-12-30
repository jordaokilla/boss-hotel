"use client";
// Conteúdo da folha «Cancelar a reserva»: com a regra de cancelamento do hotel (migração
// 20270760090000_hotel_multa_cancelamento.sql), fora do prazo a caução paga a multa e devolve-se o resto.
// Devolver dinheiro ao hóspede é do gerente (a recepção pode ficar com a caução como multa ou mantê-la).
import { useEffect, useState } from "react";
import { ErroBase, api } from "@/lib/api";
import { kz } from "@/lib/formato";
import { textoMulta } from "@/lib/cancelamento";
import type { CancelamentoPrevisto, Conta, Papel, Reserva } from "@/lib/tipos";
import { Erro, useAccao } from "@/components/comum";

type Escolha = "devolver" | "manter" | "multa";

export function CancelarReserva({ c, papel, onFeito }: { c: Conta; papel: Papel | null; onFeito: (r: Reserva) => void }) {
  const [motivo, setMotivo] = useState("");
  const [previsto, setPrevisto] = useState<CancelamentoPrevisto | null | undefined>(undefined);
  const [comCaucao, setComCaucao] = useState(false);
  const a = useAccao();

  useEffect(() => {
    let vivo = true;
    // Sem a migração da regra, a folha continua como antes (devolver ou manter).
    api.cancelamentoPrevisto(c.id).then((p) => { if (vivo) setPrevisto(p); }).catch(() => { if (vivo) setPrevisto(null); });
    return () => { vivo = false; };
  }, [c.id]);

  const gerente = (previsto?.papel ?? papel) === "gerente";
  const caucao = previsto?.caucao ?? c.caucao;
  const cancelar = async (caucaoEscolha: Escolha | null) => {
    const r = await a.fazer(() => api.reservaCancelar(c.id, motivo || null, caucaoEscolha));
    if (r) onFeito(r);
  };

  if (previsto === undefined) return <p className="text-sm text-muted" role="status">A ver o prazo de cancelamento…</p>;

  const fora = !!previsto?.regra && previsto.fora_do_prazo;
  const multa = fora ? previsto!.multa : 0;
  const devolver = fora ? previsto!.devolver : caucao;
  const temCaucao = comCaucao || caucao > 0;

  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      try {
        const r = await api.reservaCancelar(c.id, motivo || null, null);
        onFeito(r);
      } catch (err) {
        if (err instanceof ErroBase && err.codigo === "P0003") setComCaucao(true);
        else a.setErro(err instanceof Error ? err.message : String(err));
      }
    }}>
      {previsto?.regra && (
        fora ? (
          <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="status">
            O prazo para cancelar sem custo acabou a {previsto.prazo_texto}.
            {temCaucao ? ` Pela regra do hotel, ${textoMulta(Number(previsto.multa_percentagem))}.` : " Sem caução, não há multa a reter."}
          </p>
        ) : (
          <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">
            Ainda dentro do prazo: cancela-se sem custo até {previsto.prazo_texto}.
          </p>
        )
      )}
      <textarea className="field" rows={2} maxLength={300} placeholder="Motivo (opcional)" aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      {!temCaucao ? (
        <button type="submit" className="btn btn-danger w-full" disabled={a.ocupado}>Cancelar a reserva</button>
      ) : fora && multa > 0 ? (
        <div className="space-y-2">
          <div className="card divide-y divide-line p-0 text-[15px]">
            <p className="flex justify-between gap-3 px-4 py-2"><span className="text-muted">Caução</span><span className="font-semibold tabular-nums">{kz(caucao)}</span></p>
            <p className="flex justify-between gap-3 px-4 py-2"><span className="text-muted">Multa (factura)</span><span className="font-semibold tabular-nums">{kz(multa)}</span></p>
            <p className="flex justify-between gap-3 px-4 py-2"><span className="text-muted">A devolver ao hóspede</span><span className="font-semibold tabular-nums">{kz(devolver)}</span></p>
          </div>
          <button type="button" className="btn btn-danger w-full" disabled={a.ocupado || (devolver > 0 && !gerente)} onClick={() => cancelar("multa")}>
            {devolver > 0 ? `Cancelar com a multa e devolver ${kz(devolver)}` : "Cancelar e ficar com a caução como multa"}
          </button>
          {devolver > 0 && !gerente && <p className="hint">Com esta multa ainda há dinheiro a devolver, e só um gerente devolve a caução. Peça ao gerente, ou mantenha a caução.</p>}
          {gerente && (
            <button type="button" className="btn btn-ghost w-full" disabled={a.ocupado} onClick={() => cancelar("devolver")}>Dispensar a multa e devolver tudo</button>
          )}
          <button type="button" className="btn btn-ghost w-full" disabled={a.ocupado} onClick={() => cancelar("manter")}>Cancelar e manter a caução</button>
          <p className="hint">Manter: a Factura de Adiantamento fica no BOSS, para a regularizar depois na Facturação.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm">Esta reserva tem {kz(caucao)} de caução. O que faz com ela?</p>
          {gerente && <button type="button" className="btn btn-danger w-full" disabled={a.ocupado} onClick={() => cancelar("devolver")}>Cancelar e devolver a caução</button>}
          <button type="button" className={`btn w-full ${gerente ? "btn-ghost" : "btn-danger"}`} disabled={a.ocupado} onClick={() => cancelar("manter")}>Cancelar e manter a caução</button>
          <p className="hint">Manter: a Factura de Adiantamento fica no BOSS, para a regularizar depois na Facturação.</p>
          {!gerente && <p className="hint">Só um gerente devolve a caução de uma reserva cancelada. Se o hóspede tem de receber o dinheiro, peça ao gerente.</p>}
        </div>
      )}
      <Erro texto={a.erro} />
    </form>
  );
}
