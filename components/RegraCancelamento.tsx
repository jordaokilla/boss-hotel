"use client";
// Gestão › Hotel › Cancelamentos: o prazo para cancelar sem custo e a multa (parte da caução) depois dele.
import { useState } from "react";
import { api } from "@/lib/api";
import { MULTAS, PRAZOS, textoRegra } from "@/lib/cancelamento";
import type { RegraCancelamento as Regra } from "@/lib/tipos";
import { Carregar } from "@/components/Moldura";
import { Erro, ErroDeCarga, Escolha, useAccao, useCarga } from "@/components/comum";

function Formulario({ regra, onGuardada }: { regra: Regra; onGuardada: (r: Regra) => void }) {
  const ligada = regra.horas != null;
  const [cobrar, setCobrar] = useState(ligada);
  const prazoConhecido = (h: number | null) => h != null && (PRAZOS as readonly number[]).includes(h);
  const multaConhecida = (m: number | null) => m != null && (MULTAS as readonly number[]).includes(Number(m));
  const [prazo, setPrazo] = useState<string>(ligada ? (prazoConhecido(regra.horas) ? String(regra.horas) : "outro") : "48");
  const [prazoOutro, setPrazoOutro] = useState(ligada && !prazoConhecido(regra.horas) ? String(regra.horas) : "");
  const [multa, setMulta] = useState<string>(ligada ? (multaConhecida(regra.multa_percentagem) ? String(Number(regra.multa_percentagem)) : "outra") : "100");
  const [multaOutra, setMultaOutra] = useState(ligada && !multaConhecida(regra.multa_percentagem) ? String(regra.multa_percentagem).replace(".", ",") : "");
  const [ok, setOk] = useState(false);
  const a = useAccao();

  const horas = prazo === "outro" ? Number(prazoOutro) : Number(prazo);
  const percentagem = multa === "outra" ? Number(multaOutra.replace(",", ".")) : Number(multa);
  const valida = Number.isInteger(horas) && horas >= 1 && horas <= 720 && percentagem > 0 && percentagem <= 100;
  const frase = cobrar && valida ? textoRegra({ horas, multa_percentagem: percentagem }) : null;
  const mudou = cobrar !== ligada || (cobrar && (horas !== regra.horas || percentagem !== Number(regra.multa_percentagem)));

  return (
    <form className="card max-w-xl space-y-4 p-5" onSubmit={async (e) => {
      e.preventDefault();
      setOk(false);
      const r = await a.fazer(() => api.cancelamentoRegraGuardar(cobrar ? horas : null, cobrar ? percentagem : null));
      if (r) { onGuardada(r); setOk(true); }
    }}>
      <div className="space-y-1">
        <h2 className="font-display text-lg font-bold">Cancelamentos</h2>
        <p className="text-sm text-muted">
          Quem cancela fora do prazo perde parte da caução: o BOSS factura a multa e devolve o resto. Sem caução, não há nada a reter.
        </p>
      </div>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={cobrar} onChange={(e) => { setOk(false); setCobrar(e.target.checked); }} />
        <span>
          <span className="font-semibold">Cobrar multa a quem cancela tarde</span>
          <span className="block text-sm text-muted">Sem esta opção, cancela-se sempre sem custo, como até aqui.</span>
        </span>
      </label>
      {cobrar && (
        <>
          <div className="space-y-2">
            <p className="field-label">Cancelar sem custo até</p>
            <Escolha nome="Prazo para cancelar sem custo" valor={prazo} onMudar={(v) => { setOk(false); setPrazo(v); }}
              opcoes={[...PRAZOS.map((h) => ({ v: String(h), nome: `${h} horas antes` })), { v: "outro", nome: "Outro prazo" }]} />
            {prazo === "outro" && (
              <div className="flex items-center gap-2">
                <input className="field w-28" type="number" inputMode="numeric" min={1} max={720} step={1} aria-label="Horas antes do check-in"
                  value={prazoOutro} onChange={(e) => { setOk(false); setPrazoOutro(e.target.value); }} required />
                <span className="text-sm text-muted">horas antes do check-in</span>
              </div>
            )}
            <p className="hint">Conta-se a partir da hora do check-in do dia da chegada ({regra.hora_entrada}).</p>
          </div>
          <div className="space-y-2">
            <p className="field-label">Depois do prazo, o hotel fica com</p>
            <Escolha nome="Multa" valor={multa} onMudar={(v) => { setOk(false); setMulta(v); }}
              opcoes={[{ v: "100", nome: "A caução toda" }, { v: "50", nome: "Metade da caução" }, { v: "outra", nome: "Outra parte" }]} />
            {multa === "outra" && (
              <div className="flex items-center gap-2">
                <input className="field w-28" inputMode="decimal" aria-label="Percentagem da caução" value={multaOutra}
                  onChange={(e) => { setOk(false); setMultaOutra(e.target.value); }} required />
                <span className="text-sm text-muted">% da caução</span>
              </div>
            )}
          </div>
          {frase && <p className="rounded-lg bg-divider px-3 py-2 text-sm">{frase}</p>}
          <p className="hint">Vale para as reservas feitas a partir de agora. As que já existem ficam com a regra do dia em que foram feitas. Aparece também na página de reservas online.</p>
        </>
      )}
      <Erro texto={a.erro} />
      {ok && <p className="text-sm font-semibold text-success" role="status">Guardado.</p>}
      <button type="submit" className="btn btn-primary" disabled={a.ocupado || !mudou || (cobrar && !valida)}>Guardar</button>
    </form>
  );
}

export function RegraCancelamento() {
  const { dados, erro, recarregar, setDados } = useCarga(() => api.cancelamentoRegra(), []);
  if (erro && !dados) return <div className="max-w-xl"><ErroDeCarga erro={erro} onTentar={recarregar} /></div>;
  if (!dados) return <Carregar />;
  return <Formulario regra={dados} onGuardada={setDados} />;
}
