"use client";
import { useEffect, useState } from "react";
import { CloudOff, Printer } from "lucide-react";
import { mensagem } from "@/lib/api";
import { FORMA, kz, plural, quantidade } from "@/lib/formato";
import { checkoutSemInternet } from "@/lib/semRede";
import { MENCAO, clientesGuardados, dadosDaFacturaSemInternet, estadiaGuardada, ouvirProntidao, preverCheckout, prontidao, type ClienteGuardado, type FacturaSemInternet, type Previsao, type Prontidao } from "@/lib/contingencia";
import { problemaDoNif, soNif, type EstadiaCopia } from "@/lib/contingenciaContas";
import { TAMANHOS, guardarTamanho, imprimirSemInternet, tamanhoGuardado, type Tamanho } from "@/lib/imprimir";
import type { Conta, Eu, Forma } from "@/lib/tipos";
import { Carregar } from "@/components/Moldura";
import { Erro, Escolha } from "@/components/comum";

const FORMAS = (Object.keys(FORMA) as Forma[]).map((f) => ({ v: f, nome: FORMA[f] }));
const PAPEIS = TAMANHOS.map((t) => ({ v: t.valor, nome: t.nome }));

/** Imprime uma factura emitida neste aparelho. Devolve o erro (não saiu) ou nulo. */
export async function imprimirFacturaSemInternet(eu: Eu, f: FacturaSemInternet, tamanho: Tamanho): Promise<string | null> {
  try {
    await imprimirSemInternet(await dadosDaFacturaSemInternet(eu, f), tamanho);
    return null;
  } catch (e) {
    return (e as Error)?.message || "Não foi possível imprimir.";
  }
}

/** Escolha do papel e o botão que imprime (ou volta a imprimir) uma factura emitida sem internet. */
export function ImprimirSemInternet({ eu, f, texto = "Imprimir outra vez" }: { eu: Eu; f: FacturaSemInternet; texto?: string }) {
  const [tamanho, setTamanho] = useState<Tamanho>(() => tamanhoGuardado());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div>
        <span className="field-label">Tamanho do papel</span>
        <Escolha nome="Tamanho do papel" valor={tamanho} opcoes={PAPEIS} onMudar={(t) => { setTamanho(t); guardarTamanho(t); }} />
      </div>
      <button type="button" className="btn btn-ghost w-full" disabled={ocupado} onClick={async () => {
        setOcupado(true); setErro(null);
        setErro(await imprimirFacturaSemInternet(eu, f, tamanho));
        setOcupado(false);
      }}>
        <Printer size={18} aria-hidden />{ocupado ? "A preparar…" : texto}
      </button>
      <Erro texto={erro} />
    </div>
  );
}

/**
 * Check-out sem internet (lib/contingencia.ts): a Factura-Recibo da estadia sai deste aparelho, é impressa e segue para
 * o BOSS e para a AGT quando a ligação voltar. A caução que o aparelho conhece abate-se; com NIF, o cliente fica criado
 * no BOSS ao chegar. A crédito não: espera pela ligação.
 */
export function CheckoutSemRede({ eu, c, onFeito }: { eu: Eu; c: Conta; onFeito: (r: { factura: FacturaSemInternet; erroImpressao: string | null }) => void }) {
  const [pronto, setPronto] = useState<Prontidao | null>(null);
  const [estadia, setEstadia] = useState<EstadiaCopia | null | undefined>(undefined);
  const [conta, setConta] = useState<Previsao | { problema: string } | null>(null);
  const [forma, setForma] = useState<Forma | null>(null);
  const [comNif, setComNif] = useState(false);
  const [escolhido, setEscolhido] = useState<ClienteGuardado | null>(null);
  const [nif, setNif] = useState("");
  const [nome, setNome] = useState("");
  const [guardados, setGuardados] = useState<ClienteGuardado[]>([]);
  const [procura, setProcura] = useState("");
  const [tamanho, setTamanho] = useState<Tamanho>(() => tamanhoGuardado());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const ler = () => void prontidao(eu).then((p) => vivo && setPronto(p));
    ler();
    void clientesGuardados(eu).then((l) => vivo && setGuardados(l));
    void estadiaGuardada(eu, c.id).then(async (e) => {
      if (!vivo) return;
      setEstadia(e);
      if (!e) return;
      try {
        const p = await preverCheckout(eu, e);
        if (vivo) setConta(p);
      } catch (err) {
        if (vivo) setConta({ problema: mensagem(err) });
      }
    });
    const largar = ouvirProntidao(ler);
    return () => { vivo = false; largar(); };
  }, [eu, c.id]);

  if (!pronto || estadia === undefined) return <Carregar />;
  const falha = (t: string) => <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">{t}</p>;
  if (!pronto.pode) return falha(pronto.motivo ?? "Este aparelho não pode emitir facturas sem internet.");
  if (!estadia) return falha("A conta desta estadia não está guardada neste aparelho (o hóspede entrou depois da última ligação). O check-out faz-se quando a ligação voltar.");
  if (!conta) return <Carregar />;
  if ("problema" in conta) return falha(conta.problema);

  const daCaucao = estadia.caucao > 0 && estadia.caucao_cliente ? estadia.caucao_cliente : null;
  const termo = procura.trim().toLowerCase();
  const achados = termo.length < 2 ? [] : guardados.filter((x) => x.nome.toLowerCase().includes(termo) || soNif(x.nif).includes(soNif(termo))).slice(0, 6);
  const problemaNif = comNif && !escolhido ? (soNif(nif) ? problemaDoNif(nif, nome) : "Escreva o NIF do cliente.") : null;
  const cobrar = conta.aPagar > 0;

  async function emitir() {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      const cliente = daCaucao ? null : escolhido ? { id: escolhido.id, nome: escolhido.nome, nif: escolhido.nif } : comNif ? { nome: nome.trim(), nif: soNif(nif) } : null;
      const factura = await checkoutSemInternet({ eu, conta: c, estadia: estadia!, forma: cobrar ? forma : null, cliente });
      const erroImpressao = await imprimirFacturaSemInternet(eu, factura, tamanho);
      onFeito({ factura, erroImpressao });
    } catch (e) {
      setErro(mensagem(e));
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="flex gap-2 rounded-xl bg-divider p-3 text-sm">
        <CloudOff size={16} aria-hidden className="mt-0.5 shrink-0" />
        <span><span className="font-semibold">Sem internet: a Factura-Recibo sai deste aparelho.</span>{" "}
          Leva a menção «{MENCAO.replace(/\.$/, "")}» e segue para o BOSS e para a AGT quando a ligação voltar.</span>
      </p>
      <ul className="card divide-y divide-line px-4">
        {conta.linhas.map((l, i) => (
          <li key={i} className="flex justify-between gap-3 py-2.5 text-[15px]">
            <span className="min-w-0">{l.nome.startsWith("Alojamento") ? `${l.nome.split(" (")[0]} · ${plural(l.quantidade, "noite", "noites")}` : `${quantidade(l.quantidade)} × ${l.nome}`}</span>
            <span className="shrink-0 tabular-nums">{kz(Math.round((l.subtotal + l.iva) * 100) / 100)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-3 py-2.5 text-[15px] font-semibold"><span>Estadia ({plural(conta.noites, "noite", "noites")}) e extras</span><span className="tabular-nums">{kz(conta.total)}</span></li>
        {conta.caucao > 0 && <li className="flex justify-between gap-3 py-2.5 text-[15px]"><span className="text-muted">Caução já paga</span><span className="tabular-nums">− {kz(conta.caucao)}</span></li>}
        <li className="flex justify-between gap-3 py-3 font-display text-lg font-bold"><span>A pagar agora</span><span className="tabular-nums">{kz(conta.aPagar)}</span></li>
        {conta.devolver > 0 && <li className="flex justify-between gap-3 py-3 font-display text-lg font-bold"><span>A devolver ao hóspede</span><span className="tabular-nums">{kz(conta.devolver)}</span></li>}
      </ul>

      {cobrar && <div><span className="field-label">Como pagou</span><Escolha nome="Como pagou" valor={forma} onMudar={setForma} opcoes={FORMAS} /></div>}

      {daCaucao ? (
        <p className="text-sm text-muted">A factura vai para o mesmo cliente da caução: {daCaucao.nome}{daCaucao.nif ? `, NIF ${daCaucao.nif}` : ""}.</p>
      ) : escolhido ? (
        <div className="card flex items-center justify-between gap-3 p-3">
          <span className="min-w-0"><span className="block truncate font-semibold">{escolhido.nome}</span><span className="text-sm text-muted">NIF {escolhido.nif}</span></span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEscolhido(null)}>Mudar</button>
        </div>
      ) : comNif ? (
        <div className="card space-y-3 p-3.5">
          {guardados.length > 0 && (
            <div>
              <label className="field-label" htmlFor="co-procura">Cliente guardado</label>
              <input id="co-procura" className="field" placeholder="Nome ou NIF" autoComplete="off" value={procura} onChange={(e) => setProcura(e.target.value)} />
              {achados.length > 0 && (
                <ul className="mt-1.5 divide-y divide-line rounded-xl border border-line">
                  {achados.map((x) => (
                    <li key={x.id}>
                      <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm" onClick={() => { setEscolhido(x); setProcura(""); }}>
                        <span className="font-medium">{x.nome}</span><span className="shrink-0 text-muted">{x.nif}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {termo.length >= 2 && achados.length === 0 && <p className="hint">Nenhum cliente guardado com esse nome ou NIF. Escreva-o em baixo: fica criado no BOSS quando a ligação voltar.</p>}
            </div>
          )}
          <div><label className="field-label" htmlFor="co-nif">NIF do cliente</label><input id="co-nif" className="field" autoComplete="off" value={nif} onChange={(e) => setNif(e.target.value)} maxLength={20} /></div>
          <div><label className="field-label" htmlFor="co-nome">Nome (pessoa ou empresa)</label><input id="co-nome" className="field" autoComplete="off" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} /></div>
          <p className="hint">Sem internet, o BOSS não confirma o NIF. Confira-o com o hóspede.</p>
          {problemaNif && (soNif(nif) || nome) && <p className="text-sm font-medium text-danger" role="alert">{problemaNif}</p>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setComNif(false); setNif(""); setNome(""); }}>Sem NIF (consumidor final)</button>
        </div>
      ) : (
        <div className="space-y-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setComNif(true)}>Factura com NIF</button>
          <p className="hint">Sem NIF, a factura vai para «Consumidor final».</p>
        </div>
      )}

      <div>
        <span className="field-label">Tamanho do papel</span>
        <Escolha nome="Tamanho do papel" valor={tamanho} opcoes={PAPEIS} onMudar={(t) => { setTamanho(t); guardarTamanho(t); }} />
      </div>
      {pronto.avisar && <p className="rounded-xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent-text">{pronto.avisar}</p>}
      <p className="text-xs text-muted">
        Sai uma Factura-Recibo da estadia inteira.{conta.caucao > 0 ? " A caução abate-se no BOSS quando a ligação voltar." : ""} Facturar a crédito precisa de internet. O quarto fica por limpar.
      </p>
      <Erro texto={erro} />
      <button type="button" className="btn btn-strong w-full" disabled={ocupado || (cobrar && !forma) || !!problemaNif} onClick={emitir}>
        {ocupado ? "A emitir a factura…" : `Emitir a factura e fazer o check-out · ${kz(conta.total)}`}
      </button>
    </div>
  );
}
