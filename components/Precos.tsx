"use client";
import { data, kz, plural } from "@/lib/formato";
import type { TrocoPreco } from "@/lib/tipos";

/** Lê um valor em kwanzas escrito à angolana («15 000», «15000,50», «15.000,50»). Vazio ou inválido: null. */
export function lerKz(texto: string): number | null {
  const limpo = texto.replace(/\s|Kz/gi, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Uma linha por troço de noites com o mesmo preço: «2 noites a 15 000 Kz · Época alta (20/01 a 22/01)». */
export function ResumoPrecos({ precos, comDatas = false }: { precos: TrocoPreco[]; comDatas?: boolean }) {
  return (
    <ul className="space-y-0.5 text-sm text-muted">
      {precos.map((p) => (
        <li key={p.de}>
          {plural(p.noites, "noite", "noites")} a {kz(p.preco)}
          {p.pessoas ? ` · ${plural(p.pessoas, "pessoa", "pessoas")}` : ""}
          {p.combinado ? " · preço combinado" : p.epoca ? ` · ${p.epoca}` : ""}
          {comDatas && ` (${data(p.de)} a ${data(somar(p.de, p.noites))})`}
        </li>
      ))}
    </ul>
  );
}

function somar(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Campo do preço combinado: vazio = preço de tabela. */
export function CampoPrecoCombinado({ id, valor, onMudar, tabela }: { id: string; valor: string; onMudar: (v: string) => void; tabela: number | null }) {
  const n = lerKz(valor);
  return (
    <div>
      <label className="field-label" htmlFor={id}>Preço combinado por noite (opcional)</label>
      <input id={id} className="field" inputMode="decimal" placeholder={tabela !== null ? `Tabela: ${kz(tabela)}` : "Preço de tabela"} value={valor} onChange={(e) => onMudar(e.target.value)} aria-describedby={`${id}-ajuda`} />
      <p id={`${id}-ajuda`} className="hint">
        {valor.trim() && n === null ? "Escreva só o valor, por exemplo 25 000." : "Com IVA. Vale para todas as noites desta reserva. Vazio: o preço de tabela (com as épocas)."}
      </p>
    </div>
  );
}
