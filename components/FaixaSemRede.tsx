"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from "lucide-react";
import { hora, plural } from "@/lib/formato";
import { arrumar, enviarFila, porEnviar } from "@/lib/sem-rede/fila";
import { instalarNavegacaoSemRede } from "@/lib/sem-rede/navegacao";
import { useFila, useLigacao } from "@/lib/sem-rede/react";
import type { Papel } from "@/lib/tipos";

/**
 * A faixa «sem internet» por baixo do cabeçalho: diz que não há ligação, o que fica guardado no aparelho, quantas
 * acções faltam enviar e, depois de enviadas, o que não ficou exactamente como se fez (avisos e recusas).
 */
export function FaixaSemRede({ papel }: { papel: Papel }) {
  const ligado = useLigacao();
  const fila = useFila();
  const [aberta, setAberta] = useState(false);
  useEffect(() => instalarNavegacaoSemRede(), []);

  const pendentes = porEnviar(fila);
  const problemas = fila.filter((a) => a.estado === "aviso" || a.estado === "recusado");
  const feitas = fila.filter((a) => a.estado === "feito");
  const oQue = papel === "limpeza"
    ? "Pode continuar a marcar os quartos: fica guardado neste aparelho e segue sozinho quando a ligação voltar."
    : "Pode consultar o que estava guardado, marcar a limpeza, fazer o check-in das reservas com quarto e o check-out (a factura sai deste aparelho); reservas novas só no aparelho escolhido pelo gerente. Tudo segue sozinho para o BOSS e para a AGT quando a ligação voltar.";

  if (ligado && pendentes.length === 0 && problemas.length === 0 && feitas.length === 0) return null;

  return (
    <div className="print:hidden" role="status" aria-live="polite">
      {!ligado && (
        <div className="border-b border-line bg-strong text-on-strong">
          <div className="container-x py-2.5 text-sm">
            <p className="flex items-center gap-2">
              <CloudOff size={16} aria-hidden className="shrink-0" />
              <span className="font-semibold">Sem internet</span>
              {pendentes.length > 0 && <span className="pill ml-auto bg-surface text-ink">{plural(pendentes.length, "por enviar", "por enviar")}</span>}
            </p>
            <p className="mt-0.5 opacity-90">{oQue}</p>
          </div>
        </div>
      )}
      {ligado && pendentes.length > 0 && (
        <div className="border-b border-line bg-accent-soft text-accent-text">
          <div className="container-x flex items-center gap-2 py-2.5 text-sm font-medium">
            <RefreshCw size={15} aria-hidden className="shrink-0 animate-spin" />
            A enviar ao BOSS {plural(pendentes.length, "acção feita sem internet", "acções feitas sem internet")}…
          </div>
        </div>
      )}
      {(problemas.length > 0 || (ligado && feitas.length > 0)) && (
        <div className={`border-b border-line ${problemas.length > 0 ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}>
          <div className="container-x py-2.5 text-sm">
            <button type="button" className="flex w-full items-center gap-2 text-left font-medium" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
              {problemas.length > 0 ? <AlertTriangle size={15} aria-hidden className="shrink-0" /> : <CheckCircle2 size={15} aria-hidden className="shrink-0" />}
              <span className="flex-1">
                {problemas.length > 0
                  ? `${plural(problemas.length, "acção feita sem internet precisa", "acções feitas sem internet precisam")} da sua atenção.`
                  : `${plural(feitas.length, "acção feita sem internet chegou", "acções feitas sem internet chegaram")} ao BOSS.`}
              </span>
              <span className="font-bold underline">{aberta ? "Fechar" : "Ver"}</span>
            </button>
            {aberta && (
              <ul className="mt-2 space-y-2 text-ink">
                {[...problemas, ...feitas].map((a) => (
                  <li key={a.id} className="card flex items-start justify-between gap-3 p-3">
                    <span className="min-w-0">
                      <span className="block font-semibold">{a.descricao}</span>
                      <span className="block text-xs text-muted">Feita às {hora(a.feita_em)}{a.enviado_em ? ` · chegou às ${hora(a.enviado_em)}` : ""}</span>
                      {a.mensagem && <span className={`mt-1 block text-sm ${a.estado === "recusado" ? "font-semibold text-danger" : ""}`}>{a.mensagem}</span>}
                    </span>
                    {a.tipo === "checkout" && a.estado === "recusado"
                      ? <span className="shrink-0 text-xs font-semibold text-danger">Volta a seguir sozinha</span>
                      : <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => void arrumar(a.id)}>Percebi</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {!ligado && pendentes.length > 0 && (
        <span className="sr-only">{plural(pendentes.length, "acção guardada", "acções guardadas")} neste aparelho.</span>
      )}
      {ligado && pendentes.length > 0 && <TentarAgora />}
    </div>
  );
}

/** Ao montar com ligação e coisas por enviar, tenta já (por exemplo, ao abrir a aplicação). */
function TentarAgora() {
  useEffect(() => { void enviarFila(); }, []);
  return null;
}
