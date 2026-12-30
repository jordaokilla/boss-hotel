"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Building2, CloudOff, Mail, Phone, Plus, Printer, Trash2 } from "lucide-react";
import { ErroBase, api } from "@/lib/api";
import { CHAVES, checkinSemRede, checkinsPorEnviar, facturaDaEstadia } from "@/lib/semRede";
import { CheckoutSemRede, ImprimirSemInternet } from "@/components/CheckoutSemRede";
import { useFila, useLigacao } from "@/lib/sem-rede/react";
import { DOC_IDENT, DOCUMENTO, FORMA, ORIGEM, data, hojeEmLuanda, kz, noites, plural, quantidade, somaDias } from "@/lib/formato";
import type { AlertaHospede, Cliente, Conta, CreditoEmpresa, DocIdent, Disponibilidade, Eu, Forma, ProdutoBoss, ResultadoCancelamento } from "@/lib/tipos";
import { AvisoCredito, EscolherCliente, comEstaEstadia, comoCliente, useCreditoEmpresa } from "@/components/Empresa";
import { CancelarReserva } from "@/components/CancelarReserva";
import { Carregar, Moldura } from "@/components/Moldura";
import { PequenoAlmocoDaReserva } from "@/components/PequenoAlmoco";
import { Folha } from "@/components/Folha";
import { ImprimirDocumento } from "@/components/ImprimirDocumento";
import { ImprimirOuEnviar } from "@/components/ImprimirOuEnviar";
import { AvisoCopia, Erro, ErroDeCarga, Escolha, EstadoReservaPill, useAccao, useCarga } from "@/components/comum";
import { CampoPrecoCombinado, ResumoPrecos, lerKz } from "@/components/Precos";
import { AvisoHospede, FormAvaliar, useAlertas } from "@/components/AlertaHospede";

const FORMAS = (Object.keys(FORMA) as Forma[]).map((f) => ({ v: f, nome: FORMA[f] }));

function Linha({ nome, valor, forte = false }: { nome: string; valor: React.ReactNode; forte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1.5 ${forte ? "font-display text-lg font-bold" : "text-[15px]"}`}>
      <span className={forte ? "" : "text-muted"}>{nome}</span>
      <span className="text-right tabular-nums">{valor}</span>
    </div>
  );
}

/** Os quartos livres, cada um uma vez e com o nome do seu tipo (um tipo que usa os quartos de outro repete-os). */
function quartosLivres(disp: Disponibilidade[] | null) {
  const lista = (disp ?? []).filter((d) => !d.usa_quartos_de).flatMap((d) => d.quartos_livres.map((q) => ({ ...q, tipo: d.nome })));
  return lista.filter((q, i) => lista.findIndex((x) => x.id === q.id) === i);
}

/** Quartos livres para as noites da reserva (de qualquer tipo: um quarto melhor também serve). */
function useQuartosLivres(c: Conta | null) {
  const [disp, setDisp] = useState<Disponibilidade[] | null>(null);
  useEffect(() => {
    if (!c || !["confirmada", "em_casa"].includes(c.estado)) return;
    let vivo = true;
    const de = c.estado === "em_casa" ? (hojeEmLuanda() > c.entrada ? hojeEmLuanda() : c.entrada) : c.entrada;
    if (de >= c.saida) return;
    api.disponibilidade(de, c.saida).then((d) => vivo && setDisp(d)).catch(() => vivo && setDisp([]));
    return () => { vivo = false; };
  }, [c]);
  return disp;
}

function FolhaCaucao({ c, onFeito }: { c: Conta; onFeito: (c: Conta) => void }) {
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState<Forma | null>(null);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const a = useAccao();
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await a.fazer(() => api.caucao(c.id, Number(valor.replace(",", ".")), forma!, cliente?.id)); if (r) onFeito(r); }}>
      <p className="text-sm text-muted">
        Sai uma Factura de Adiantamento, paga logo com um Recibo. No check-out a caução é abatida na factura da estadia e o que sobrar devolve-se.
        O IVA arredonda ao cêntimo, por isso a factura pode ficar um cêntimo abaixo do valor que escrever.
      </p>
      <div>
        <label className="field-label" htmlFor="cc-valor">Valor recebido (Kz)</label>
        <input id="cc-valor" className="field" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={String(c.total)} required />
      </div>
      <div><span className="field-label">Como pagou</span><Escolha nome="Como pagou" valor={forma} onMudar={setForma} opcoes={FORMAS} /></div>
      <div>
        <span className="field-label">Em nome de</span>
        <EscolherCliente valor={cliente} onMudar={setCliente} empresa={false} />
        <p className="hint">A factura final da estadia vai para o mesmo cliente.</p>
      </div>
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !forma || !(Number(valor.replace(",", ".")) > 0)}>{a.ocupado ? "A emitir…" : "Receber a caução"}</button>
    </form>
  );
}

function FolhaCheckin({ c, disp, semRede, onFeito }: { c: Conta; disp: Disponibilidade[] | null; semRede: boolean; onFeito: (c: Conta, guardado?: boolean) => void }) {
  const [quarto, setQuarto] = useState(c.quarto_id ?? "");
  const [docTipo, setDocTipo] = useState<DocIdent | null>(c.ficha.documento_tipo ?? "bi");
  const [doc, setDoc] = useState(c.ficha.documento ?? "");
  const [nac, setNac] = useState(c.ficha.nacionalidade ?? "Angolana");
  const [nasc, setNasc] = useState(c.ficha.nascimento ?? "");
  const [morada, setMorada] = useState(c.ficha.morada ?? "");
  const [porLimpar, setPorLimpar] = useState<string | null>(null);
  const a = useAccao();
  const livres = quartosLivres(disp);
  // O documento escrito agora pode ser de alguém da lista negra com outro nome ou outro telefone.
  const doDocumento = useAlertas(!semRede && doc.trim().length >= 5 ? { reserva: c.id, documento: doc } : null).filter((x) => x.pelo.includes("documento"));
  const enviar = async (mesmo: boolean) => {
    setPorLimpar(null);
    if (semRede) {
      // Sem internet: o hóspede entra no quarto da reserva e o BOSS regista o check-in quando a ligação voltar.
      const ficha = { documento_tipo: docTipo!, documento: doc, nacionalidade: nac, nascimento: nasc || null, morada: morada || null };
      const r = await checkinSemRede(c, ficha);
      if (!r.resposta) { onFeito({ ...c, estado: "em_casa" }, true); return; }
      if (r.resposta.estado === "recusado") { a.setErro(r.resposta.mensagem ?? "O check-in não foi registado."); return; }
      onFeito({ ...c, estado: "em_casa" });
      return;
    }
    try {
      const r = await api.checkin(c.id, { quarto_id: quarto || null, documento_tipo: docTipo!, documento: doc, nacionalidade: nac, nascimento: nasc || null, morada: morada || null, mesmo_por_limpar: mesmo });
      onFeito(r);
    } catch (err) {
      if (err instanceof ErroBase && err.codigo === "P0002") setPorLimpar(err.message);
      else a.setErro(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await a.fazer(() => enviar(false)); }}>
      {semRede && (
        <p className="flex gap-2 rounded-xl bg-divider p-3 text-sm">
          <CloudOff size={16} aria-hidden className="mt-0.5 shrink-0" />
          <span><span className="font-semibold">Sem internet: o check-in fica guardado neste aparelho.</span>{" "}
            O hóspede entra no quarto da reserva. Quando a ligação voltar, o BOSS regista-o com a hora de agora. Mudar de quarto, a caução e a conta precisam de internet.</span>
        </p>
      )}
      <div>
        <label className="field-label" htmlFor="ci-quarto">Quarto</label>
        <select id="ci-quarto" className="field" value={quarto} onChange={(e) => setQuarto(e.target.value)} required disabled={semRede}>
          <option value="">Escolher…</option>
          {c.quarto_id && <option value={c.quarto_id}>Quarto {c.quarto} (o da reserva)</option>}
          {livres.filter((q) => q.id !== c.quarto_id).map((q) => <option key={q.id} value={q.id}>Quarto {q.nome} · {q.tipo}</option>)}
        </select>
      </div>
      <div>
        <span className="field-label">Documento</span>
        <select className="field" aria-label="Tipo de documento" value={docTipo ?? ""} onChange={(e) => setDocTipo(e.target.value as DocIdent)}>
          {(Object.keys(DOC_IDENT) as DocIdent[]).map((d) => <option key={d} value={d}>{DOC_IDENT[d]}</option>)}
        </select>
        <input className="field mt-2" placeholder="Número do documento" aria-label="Número do documento" value={doc} onChange={(e) => setDoc(e.target.value)} maxLength={40} required />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="field-label" htmlFor="ci-nac">Nacionalidade</label><input id="ci-nac" className="field" value={nac} onChange={(e) => setNac(e.target.value)} maxLength={60} required /></div>
        <div><label className="field-label" htmlFor="ci-nasc">Nascimento</label><input id="ci-nasc" type="date" className="field" value={nasc} onChange={(e) => setNasc(e.target.value)} /></div>
      </div>
      <div><label className="field-label" htmlFor="ci-morada">Morada (opcional)</label><input id="ci-morada" className="field" value={morada} onChange={(e) => setMorada(e.target.value)} maxLength={300} /></div>
      <AvisoHospede alertas={doDocumento} />
      {porLimpar && (
        <div className="rounded-xl bg-accent-soft p-3 text-sm text-accent-text" role="alert">
          <p className="font-semibold">{porLimpar}</p>
          <button type="button" className="btn btn-strong btn-sm mt-2" onClick={() => a.fazer(() => enviar(true))}>Fazer o check-in mesmo assim</button>
        </div>
      )}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado}>{a.ocupado ? "A registar…" : semRede ? "Guardar o check-in" : "Fazer o check-in"}</button>
    </form>
  );
}

function FolhaExtra({ c, onFeito }: { c: Conta; onFeito: (c: Conta) => void }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<ProdutoBoss[] | null>(null);
  const [qtd, setQtd] = useState("1");
  const a = useAccao();
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => api.produtosExtras(texto).then((l) => vivo && setLista(l)).catch(() => vivo && setLista([])), 200);
    return () => { vivo = false; clearTimeout(t); };
  }, [texto]);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_5rem] gap-2">
        <input className="field" placeholder="Procurar (minibar, lavandaria, transfer…)" aria-label="Procurar produto" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <input className="field" type="number" min={1} max={1000} aria-label="Quantidade" value={qtd} onChange={(e) => setQtd(e.target.value)} />
      </div>
      <Erro texto={a.erro} />
      {!lista ? <Carregar /> : lista.length === 0 ? <p className="text-sm text-muted">Nenhum produto. Os produtos criam-se no BOSS, em Produtos.</p> : (
        <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto">
          {lista.map((p) => (
            <li key={p.product_id}>
              <button type="button" disabled={a.ocupado} className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={async () => { const r = await a.fazer(() => api.contaLancar(c.id, p.product_id, Number(qtd) || 1)); if (r) onFeito(r); }}>
                <span className="min-w-0"><span className="block truncate font-semibold">{p.nome}</span>{p.categoria && <span className="text-xs text-muted">{p.categoria}</span>}</span>
                <span className="shrink-0 tabular-nums">{kz(p.preco)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FolhaCheckout({ c, empresa, onFeito }: { c: Conta; empresa: CreditoEmpresa | null; onFeito: (c: Conta) => void }) {
  const comCaucao = c.caucao > 0;
  // Com a empresa da reserva, o check-out já vem a crédito para ela (a não ser que a caução seja de outro cliente).
  const daEmpresa = !!empresa && !(comCaucao && c.caucao_cliente && c.caucao_cliente !== empresa.id);
  const [credito, setCredito] = useState(daEmpresa);
  const [forma, setForma] = useState<Forma | null>(null);
  const [cliente, setCliente] = useState<Cliente | null>(daEmpresa && empresa ? comoCliente(empresa) : null);
  // A empresa pode chegar depois de a folha abrir: se ainda ninguém mexeu em «a crédito», passa a vir marcada para ela.
  const [mexeu, setMexeu] = useState(false);
  const [empresaVista, setEmpresaVista] = useState(empresa?.id ?? null);
  if ((empresa?.id ?? null) !== empresaVista) {
    setEmpresaVista(empresa?.id ?? null);
    if (!mexeu) { setCredito(daEmpresa); setCliente(daEmpresa && empresa ? comoCliente(empresa) : null); }
  }
  const a = useAccao();
  const s = c.se_sair_hoje;
  const cobrar = !credito && s.por_pagar > 0;
  const clienteFactura = comCaucao && c.caucao_cliente ? c.caucao_cliente : cliente?.id ?? null;
  // A crédito: o que a empresa já deve mais o que esta estadia deixa por pagar (aviso, nunca bloqueio).
  const creditoCliente = useCreditoEmpresa(credito ? clienteFactura : null, c.id);
  const aviso = creditoCliente ? comEstaEstadia(creditoCliente, Math.max(s.total - c.caucao, 0)) : null;
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await a.fazer(() => api.checkout(c.id, { forma: cobrar ? forma : null, cliente_id: cliente?.id ?? null, a_credito: credito })); if (r) onFeito(r); }}>
      <div className="divide-y divide-line">
        <Linha nome={`Estadia (${plural(s.noites, "noite", "noites")}) e extras`} valor={kz(s.total)} />
        {comCaucao && <Linha nome="Caução já paga" valor={`− ${kz(Math.min(c.caucao, s.total))}`} />}
        {credito ? <Linha nome="Fica por pagar (empresa)" valor={kz(Math.max(s.total - c.caucao, 0))} forte /> : <Linha nome="A pagar agora" valor={kz(s.por_pagar)} forte />}
        {s.devolver > 0 && <Linha nome="A devolver ao hóspede" valor={kz(s.devolver)} forte />}
      </div>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={credito} onChange={(e) => { setMexeu(true); setCredito(e.target.checked); setCliente(e.target.checked && daEmpresa && empresa ? comoCliente(empresa) : null); }} />
        <span>Facturar a crédito <span className="block text-sm text-muted">{empresa ? `A estadia é da empresa ${empresa.nome}, que paga depois: sai uma Factura por pagar.` : "Uma empresa paga depois: sai uma Factura por pagar."}</span></span>
      </label>
      {!(comCaucao && c.caucao_cliente) && (
        <div>
          <span className="field-label">{credito ? "Empresa que paga" : "Factura em nome de"}</span>
          <EscolherCliente valor={cliente} onMudar={(x) => { setMexeu(true); setCliente(x); }} empresa={credito} />
        </div>
      )}
      {comCaucao && c.caucao_cliente && <p className="text-sm text-muted">A factura vai para o mesmo cliente da caução.</p>}
      {aviso && aviso.limite != null && <AvisoCredito c={aviso} />}
      {cobrar && <div><span className="field-label">Como pagou</span><Escolha nome="Como pagou" valor={forma} onMudar={setForma} opcoes={FORMAS} /></div>}
      <p className="text-xs text-muted">
        {comCaucao || credito ? "Sai uma Factura" + (comCaucao ? ", uma Nota de Crédito que abate a caução" : "") + (cobrar || comCaucao ? " e um Recibo" : "") + "." : "Sai uma Factura-Recibo."} O quarto fica por limpar.
      </p>
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-strong w-full" disabled={a.ocupado || (cobrar && !forma) || (credito && !cliente && !c.caucao_cliente)}>
        {a.ocupado ? "A emitir…" : aviso?.estado === "passa" ? "Fazer o check-out na mesma" : "Fazer o check-out"}
      </button>
    </form>
  );
}

/** Pôr, mudar ou tirar a empresa que paga a estadia. O hóspede fica ligado a ela para a próxima vez. */
function FolhaEmpresa({ c, empresa, onFeito }: { c: Conta; empresa: CreditoEmpresa | null; onFeito: (e: CreditoEmpresa | null) => void }) {
  const [escolhida, setEscolhida] = useState<Cliente | null>(empresa ? comoCliente(empresa) : null);
  const a = useAccao();
  const credito = useCreditoEmpresa(escolhida?.id ?? null, c.id, empresa);
  const mudou = (escolhida?.id ?? null) !== (empresa?.id ?? null);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const r = await a.fazer(async () => ({ v: await api.reservaEmpresaDefinir(c.id, escolhida?.id ?? null) }));
      if (r) onFeito(r.v);
    }}>
      <p className="text-sm text-muted">
        A empresa paga esta estadia. No check-out a factura sai em nome dela e fica por pagar (a crédito). {c.hospede.nome} fica ligado a esta empresa e, da próxima vez, ela já aparece.
      </p>
      <EscolherCliente valor={escolhida} onMudar={setEscolhida} empresa comNif />
      {credito && <AvisoCredito c={credito} />}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !mudou}>
        {a.ocupado ? "A guardar…" : escolhida ? (credito?.estado === "passa" ? "Guardar na mesma" : "Guardar") : "Tirar a empresa da reserva"}
      </button>
    </form>
  );
}

/**
 * Alterar uma reserva confirmada ou um pedido: datas, pessoas, tipo, quarto e nota. O hóspede, a caução e o número
 * ficam. A base confere outra vez se há lugar (sem contar com a própria reserva) e mantém o preço da noite enquanto o
 * tipo não muda.
 */
function FolhaAlterar({ c, onFeito }: { c: Conta; onFeito: () => void }) {
  const hoje = hojeEmLuanda();
  const minimo = c.entrada < hoje ? c.entrada : hoje;
  const [entrada, setEntrada] = useState(c.entrada);
  const [saida, setSaida] = useState(c.saida);
  const [adultos, setAdultos] = useState(String(c.adultos));
  const [criancas, setCriancas] = useState(String(c.criancas));
  const [tipo, setTipo] = useState<string>(c.tipo_id);
  const [quarto, setQuarto] = useState<string | null>(c.quarto_id);
  const [nota, setNota] = useState(c.nota ?? "");
  const [combinado, setCombinado] = useState(c.preco_combinado ? String(c.preco_combinado) : "");
  const [disp, setDisp] = useState<Disponibilidade[] | null>(null);
  const [erroDisp, setErroDisp] = useState<string | null>(null);
  const a = useAccao();
  const datasOk = !!entrada && !!saida && saida > entrada;
  useEffect(() => {
    if (!datasOk) return;
    let vivo = true;
    // As pessoas mudam o preço quando o tipo tem preço por ocupação.
    const t = setTimeout(() => api.disponibilidade(entrada, saida, c.id, { adultos: Number(adultos) || 1, criancas: Number(criancas) || 0 })
      .then((d) => { if (vivo) { setDisp(d); setErroDisp(null); } })
      .catch((e) => { if (vivo) setErroDisp(e instanceof Error ? e.message : String(e)); }), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [entrada, saida, datasOk, c.id, adultos, criancas]);
  const pessoas = (Number(adultos) || 0) + (Number(criancas) || 0);
  const escolhido = disp?.find((d) => d.tipo_id === tipo) ?? null;
  const n = datasOk ? noites(entrada, saida) : 0;
  // A base dá o total de cada tipo como a reserva o teria: as noites que já tinha mantêm o preço, as novas levam o de
  // hoje (com as épocas) e, com outro tipo, todas levam o de hoje desse tipo. O preço combinado vale para todas.
  const precoCombinado = lerKz(combinado);
  const combinadoInvalido = combinado.trim() !== "" && precoCombinado === null;
  const totalDe = (d: Disponibilidade) => (precoCombinado !== null ? precoCombinado * n : d.total);
  const total = escolhido ? totalDe(escolhido) : 0;
  const confirmada = c.estado === "confirmada";
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const r = await a.fazer(() => api.reservaGuardar({
        reserva: c.id, hospede_id: c.hospede.id, tipo_id: tipo, quarto_id: quarto, entrada, saida,
        adultos: Number(adultos) || 1, criancas: Number(criancas) || 0, nota: nota.trim() || null, origem: c.origem,
        preco_combinado: precoCombinado,
      }));
      if (r) onFeito();
    }}>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-label" htmlFor="a-entrada">Entrada</label>
          <input id="a-entrada" type="date" className="field" min={minimo} value={entrada} onChange={(e) => { setEntrada(e.target.value); if (saida <= e.target.value) setSaida(somaDias(e.target.value, 1)); }} required />
        </div>
        <div>
          <label className="field-label" htmlFor="a-saida">Saída</label>
          <input id="a-saida" type="date" className="field" min={somaDias(entrada || hoje, 1)} value={saida} onChange={(e) => setSaida(e.target.value)} required />
        </div>
        <div>
          <label className="field-label" htmlFor="a-adultos">Adultos</label>
          <input id="a-adultos" type="number" className="field" min={1} max={20} value={adultos} onChange={(e) => setAdultos(e.target.value)} required />
        </div>
        <div>
          <label className="field-label" htmlFor="a-criancas">Crianças</label>
          <input id="a-criancas" type="number" className="field" min={0} max={20} value={criancas} onChange={(e) => setCriancas(e.target.value)} />
        </div>
      </div>
      {datasOk && <p className="text-sm text-muted">{plural(n, "noite", "noites")}</p>}

      <fieldset className="space-y-2">
        <legend className="field-label">Tipo de quarto</legend>
        {erroDisp && <Erro texto={erroDisp} />}
        {!datasOk ? <p className="text-sm text-muted">A saída tem de ser depois da entrada.</p> : !disp ? <p className="text-sm text-muted">A ver o que está livre…</p> : disp.map((d) => {
          const cabe = pessoas <= d.capacidade;
          // Um pedido online ainda não ocupa lugar: só se confere ao confirmar.
          const pode = cabe && (d.livres > 0 || !confirmada);
          const variosPrecos = precoCombinado === null && (d.precos?.length ?? 0) > 1;
          const preco = precoCombinado ?? d.preco_noite;
          return (
            <button key={d.tipo_id} type="button" disabled={!pode} aria-pressed={tipo === d.tipo_id}
              onClick={() => { setTipo(d.tipo_id); if (!d.quartos_livres.some((q) => q.id === quarto)) setQuarto(null); }}
              className={`card flex w-full items-center justify-between gap-3 p-3 text-left disabled:opacity-50 ${tipo === d.tipo_id ? "border-strong ring-2 ring-strong" : ""}`}>
              <span>
                <span className="block font-semibold">{d.nome}{d.tipo_id === c.tipo_id ? " · o da reserva" : ""}</span>
                <span className="block text-sm text-muted">
                  {!cabe ? `Leva até ${d.capacidade} pessoas` : d.livres > 0 ? `${plural(d.livres, "livre", "livres")} · ${variosPrecos ? "preço por época" : `${kz(preco)} a noite`}` : "Cheio nessas noites"}
                </span>
                {pode && variosPrecos && d.precos && <ResumoPrecos precos={d.precos} />}
              </span>
              {pode && <span className="shrink-0 whitespace-nowrap font-display font-bold tabular-nums">{kz(totalDe(d))}</span>}
            </button>
          );
        })}
      </fieldset>

      {escolhido && escolhido.quartos_livres.length > 0 && (
        <div>
          <label className="field-label" htmlFor="a-quarto">Quarto</label>
          <select id="a-quarto" className="field" value={quarto ?? ""} onChange={(e) => setQuarto(e.target.value || null)}>
            <option value="">Escolher depois (até ao check-in)</option>
            {escolhido.quartos_livres.map((q) => <option key={q.id} value={q.id}>Quarto {q.nome}{q.piso ? ` · piso ${q.piso}` : ""}</option>)}
          </select>
        </div>
      )}

      <div>
        <label className="field-label" htmlFor="a-nota">Nota</label>
        <textarea id="a-nota" className="field" rows={2} maxLength={600} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Chega tarde, cama extra, aniversário…" />
      </div>
      <CampoPrecoCombinado id="a-combinado" valor={combinado} onMudar={setCombinado} tabela={escolhido && precoCombinado === null ? escolhido.preco_noite : null} />
      {precoCombinado === null && tipo !== c.tipo_id && <p className="hint">Com outro tipo de quarto, todas as noites passam ao preço de hoje desse tipo.</p>}
      {precoCombinado === null && tipo === c.tipo_id && <p className="hint">As noites que já estavam na reserva mantêm o preço; as noites novas levam o preço de hoje.</p>}
      {c.caucao > 0 && <p className="hint">A caução de {kz(c.caucao)} fica na reserva e abate-se no check-out.</p>}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !datasOk || !tipo || pessoas < 1 || combinadoInvalido}>
        {a.ocupado ? "A guardar…" : datasOk && escolhido ? `Guardar a alteração · ${kz(total)}` : "Guardar a alteração"}
      </button>
    </form>
  );
}

/** A empresa que paga a reserva e o crédito dela (só com internet; null sem empresa). */
function useEmpresaDaReserva(c: Conta | null, ligado: boolean) {
  const [empresa, setEmpresa] = useState<CreditoEmpresa | null>(null);
  const [vista, setVista] = useState(false);
  const id = c?.id, estado = c?.estado, conta = c?.se_sair_hoje?.total, caucao = c?.caucao;
  useEffect(() => {
    if (!id || !ligado) return;
    let vivo = true;
    api.reservaEmpresa(id).then((r) => { if (vivo) { setEmpresa(r); setVista(true); } }).catch(() => {});
    return () => { vivo = false; };
  }, [id, estado, conta, caucao, ligado]);
  return { empresa, setEmpresa, vista };
}

function Reserva({ eu, id }: { eu: Eu; id: string }) {
  const { dados: c, erro, recarregar, copiaEm, setDados } = useCarga(() => api.conta(id), [id], CHAVES.conta(id));
  const disp = useQuartosLivres(c);
  const ligado = useLigacao();
  const fila = useFila();
  const [checkinGuardado, setCheckinGuardado] = useState(false);
  const [folha, setFolha] = useState<null | "caucao" | "checkin" | "extra" | "checkout" | "cancelar" | "recusar" | "saida" | "quarto" | "alterar" | "empresa" | "avaliar">(null);
  const { empresa, setEmpresa, vista: empresaVista } = useEmpresaDaReserva(c, ligado);
  const alertasDaReserva = useAlertas(c ? { reserva: id } : null);
  const [alertasNovos, setAlertasNovos] = useState<AlertaHospede[] | null>(null);
  const [avaliado, setAvaliado] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [cancelada, setCancelada] = useState<ResultadoCancelamento | null>(null);
  const [novaSaida, setNovaSaida] = useState("");
  const [novoQuarto, setNovoQuarto] = useState("");
  const [imprimir, setImprimir] = useState<{ invoiceId: string; numero: string; nome: string } | null>(null);
  const [erroImpressao, setErroImpressao] = useState<string | null>(null);
  const a = useAccao();
  if (erro && !c) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!c) return <Carregar />;
  const hoje = hojeEmLuanda();
  const feito = (r: Conta | null) => { if (r) { setDados(r); setFolha(null); } };
  const semRede = !ligado || copiaEm !== null;
  const checkinPorEnviar = checkinsPorEnviar(fila).some((x) => x.args.reserva === c.id);
  // O check-out feito neste aparelho sem internet (a factura ainda está na fila, por enviar ou já respondida).
  const saidaAqui = facturaDaEstadia(c.id, fila);
  const actualizar = async () => { await recarregar(); setFolha(null); };
  const livres = quartosLivres(disp);
  const resultado = c.resultado;
  // A factura que o check-out acabou de emitir (a última «factura da estadia» da reserva).
  const facturaFinal = resultado ? [...c.documentos].reverse().find((d) => d.papel === "factura" && d.invoice_id) ?? null : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/reservas" className="inline-flex items-center gap-1 text-sm font-semibold text-muted"><ArrowLeft size={15} aria-hidden />Reservas</Link>
      {copiaEm && <AvisoCopia em={copiaEm} />}
      {semRede && <p className="text-sm text-muted">{c.estado === "confirmada" && c.quarto_id ? "Sem internet faz-se o check-in no quarto da reserva e, depois, o check-out com a factura emitida neste aparelho. A caução e a conta precisam de internet." : c.estado === "em_casa" ? "Sem internet, o check-out faz-se com a factura emitida neste aparelho. A caução, lançar na conta e mudar de quarto precisam de internet." : "Check-in, check-out, caução e a conta precisam de internet."}</p>}
      {checkinGuardado && (
        <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">
          Check-in de {c.hospede.nome} guardado neste aparelho. Segue para o BOSS quando a internet voltar; se a reserva tiver mudado entretanto, aparece um aviso em Hoje.
        </p>
      )}
      <AvisoHospede alertas={alertasNovos ?? alertasDaReserva} />
      <div className="card space-y-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="h-title truncate">{c.hospede.nome}</h1>
            <p className="text-sm text-muted">Reserva n.º {c.numero} · {ORIGEM[c.origem]}</p>
          </div>
          <span className="flex flex-col items-end gap-1">
            <EstadoReservaPill estado={c.estado} />
            {checkinPorEnviar && <span className="pill bg-divider text-muted"><CloudOff size={12} aria-hidden />Check-in por enviar</span>}
          </span>
        </div>
        <div className="divide-y divide-line">
          <Linha nome="Entrada" valor={`${data(c.entrada, true)} · ${eu.hotel?.hora_entrada ?? ""}`} />
          <Linha nome="Saída" valor={`${data(c.saida, true)} · ${eu.hotel?.hora_saida ?? ""}`} />
          <Linha nome="Quarto" valor={c.quarto ? `${c.quarto} · ${c.tipo}` : `${c.tipo} · por escolher`} />
          <Linha nome="Pessoas" valor={`${plural(c.adultos, "adulto", "adultos")}${c.criancas ? ` e ${plural(c.criancas, "criança", "crianças")}` : ""}`} />
          {(c.precos?.length ?? 0) > 1 ? (
            <div className="py-2">
              <Linha nome="Preço" valor={kz(c.total)} />
              <ResumoPrecos precos={c.precos!} comDatas />
            </div>
          ) : <Linha nome="Preço" valor={`${kz(c.preco_noite)} × ${c.noites} = ${kz(c.total)}${c.precos?.[0]?.pessoas ? ` · preço de ${plural(c.precos[0].pessoas, "pessoa", "pessoas")}` : ""}`} />}
          {c.preco_combinado != null && <p className="py-2 text-sm text-muted">Preço combinado{c.preco_combinado_por ? ` por ${c.preco_combinado_por}` : ""}{c.preco_combinado_em ? ` a ${data(c.preco_combinado_em.slice(0, 10))}` : ""}.</p>}
          {c.caucao > 0 && <Linha nome="Caução por usar" valor={kz(c.caucao)} />}
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {c.hospede.telefone && <a className="inline-flex items-center gap-1 font-semibold underline" href={`tel:${c.hospede.telefone}`}><Phone size={14} aria-hidden />{c.hospede.telefone}</a>}
          {c.hospede.email && <a className="inline-flex items-center gap-1 font-semibold underline" href={`mailto:${c.hospede.email}`}><Mail size={14} aria-hidden />{c.hospede.email}</a>}
        </p>
        {c.nota && <p className="rounded-lg bg-divider px-3 py-2 text-sm">{c.nota}</p>}
        {c.motivo && <p className="text-sm text-muted">Motivo: {c.motivo}</p>}
      </div>

      {!semRede && empresaVista && (empresa || ["pendente", "confirmada", "em_casa"].includes(c.estado)) && (
        empresa ? (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold">Empresa que paga</h2>
              {["pendente", "confirmada", "em_casa"].includes(c.estado) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFolha("empresa")}>Mudar</button>}
            </div>
            <AvisoCredito c={empresa} comEsta={["pendente", "confirmada", "em_casa"].includes(c.estado)} titulo={`${empresa.nome}${empresa.nif ? ` · NIF ${empresa.nif}` : ""}`} />
          </section>
        ) : (
          <button type="button" className="btn btn-ghost w-full" onClick={() => setFolha("empresa")}><Building2 size={16} aria-hidden />Em nome de uma empresa</button>
        )
      )}

      {resultado && (
        <div className="card space-y-1 border-success bg-success-soft p-5 text-success" role="status">
          <p className="font-display text-lg font-bold">Check-out feito</p>
          <p className="text-[15px]">
            {resultado.tipo === "FR" ? "Factura-Recibo" : "Factura"} {resultado.factura} · {kz(resultado.total)}.
            {resultado.caucao_usada > 0 && ` Caução abatida: ${kz(resultado.caucao_usada)}.`}
            {resultado.pago_agora > 0 && ` Recebido agora: ${kz(resultado.pago_agora)}.`}
            {resultado.a_credito && ` Fica por pagar: ${kz(resultado.por_pagar)}.`}
          </p>
          {resultado.devolver > 0 && <p className="font-bold">Devolva {kz(resultado.devolver)} ao hóspede.</p>}
        </div>
      )}

      {cancelada && c.estado === "cancelada" && (cancelada.multa > 0 || cancelada.devolvido > 0) && (
        <div className="card space-y-1 border-success bg-success-soft p-5 text-success" role="status">
          <p className="font-display text-lg font-bold">Reserva cancelada</p>
          <p className="text-[15px]">
            {cancelada.multa > 0 ? `Multa por cancelamento fora do prazo: ${kz(cancelada.multa)}${cancelada.factura_multa ? ` (Factura ${cancelada.factura_multa})` : ""}, paga com a caução.` : cancelada.dispensada ? "Multa dispensada pelo gerente." : ""}
          </p>
          {cancelada.devolvido > 0 && <p className="font-bold">Devolva {kz(cancelada.devolvido)} ao hóspede.</p>}
        </div>
      )}

      {saidaAqui && (
        <section className={`card space-y-3 p-5 ${saidaAqui.estado === "recusado" ? "border-danger bg-danger-soft" : "border-success bg-success-soft"}`} role="status">
          <div className={saidaAqui.estado === "recusado" ? "text-danger" : "text-success"}>
            <p className="font-display text-lg font-bold">Check-out feito sem internet</p>
            <p className="text-[15px]">
              Factura-Recibo {saidaAqui.args.factura.full_number} · {kz(saidaAqui.args.factura.total)}.
              {saidaAqui.args.factura.caucao > 0 && ` Caução abatida: ${kz(saidaAqui.args.factura.caucao)}.`}
              {saidaAqui.args.factura.pagamentos[0] && ` Recebido agora: ${kz(saidaAqui.args.factura.pagamentos[0].valor)} (${FORMA[saidaAqui.args.factura.pagamentos[0].forma]}).`}
            </p>
            {saidaAqui.args.factura.devolver > 0 && <p className="font-bold">Devolva {kz(saidaAqui.args.factura.devolver)} ao hóspede.</p>}
            <p className="mt-1 text-sm">
              {saidaAqui.estado === "por_enviar" || saidaAqui.estado === "a_enviar"
                ? <><CloudOff size={13} aria-hidden className="mr-1 inline" />A factura está neste aparelho e segue para o BOSS quando a ligação voltar.</>
                : saidaAqui.estado === "recusado" ? saidaAqui.mensagem : saidaAqui.mensagem ?? "A factura já chegou ao BOSS."}
            </p>
          </div>
          {erroImpressao && <Erro texto={`A factura ficou guardada, mas não saiu na impressora: ${erroImpressao}`} />}
          <ImprimirSemInternet eu={eu} f={saidaAqui.args.factura} />
        </section>
      )}

      {!semRede && ["pendente", "confirmada", "em_casa", "saiu"].includes(c.estado) && (
        <PequenoAlmocoDaReserva key={c.id} reserva={c.id} alteravel={["pendente", "confirmada", "em_casa"].includes(c.estado)} />
      )}

      {facturaFinal?.invoice_id && (
        <section className="card space-y-3 p-4">
          <h2 className="font-display text-lg font-bold">A factura</h2>
          <ImprimirOuEnviar
            key={facturaFinal.invoice_id}
            esquema="hotel"
            chave={facturaFinal.invoice_id}
            semEmail={semRede}
            painelImprimir={<ImprimirDocumento invoiceId={facturaFinal.invoice_id} texto={`Imprimir ${resultado?.tipo === "FR" ? "a Factura-Recibo" : "a Factura"}`} semRede={semRede} />}
          />
        </section>
      )}

      <Erro texto={a.erro} />

      {c.estado === "pendente" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => { setMotivo(""); setFolha("recusar"); }}>Recusar</button>
            <button type="button" className="btn btn-primary" disabled={a.ocupado} onClick={async () => { if (await a.fazer(() => api.reservaConfirmar(c.id))) recarregar(); }}>Confirmar</button>
          </div>
          {!semRede && <button type="button" className="btn btn-ghost w-full" onClick={() => setFolha("alterar")}>Alterar o pedido</button>}
        </div>
      )}

      {(c.estado === "nao_compareceu" || c.estado === "cancelada") && c.saida > hoje && !semRede && (
        <div className="card space-y-2 p-4">
          <p className="text-sm text-muted">
            {c.estado === "nao_compareceu" ? "O hóspede apareceu afinal?" : "Cancelada por engano, ou o hóspede voltou atrás?"} A reserva volta a confirmada se ainda houver lugar; fica no mesmo quarto se ele continuar livre.
          </p>
          <button type="button" className="btn btn-primary w-full" disabled={a.ocupado} onClick={async () => { if (await a.fazer(() => api.reservaRepor(c.id))) recarregar(); }}>Repor a reserva</button>
        </div>
      )}

      {c.estado === "confirmada" && (
        <div className="space-y-2">
          {c.entrada <= hoje && (!semRede || c.quarto_id) && <button type="button" className="btn btn-primary w-full" onClick={() => setFolha("checkin")}>Fazer o check-in</button>}
          <div className="grid grid-cols-2 gap-2">
            {!semRede && <button type="button" className="btn btn-ghost" onClick={() => setFolha("alterar")}>Alterar a reserva</button>}
            <button type="button" className="btn btn-ghost" onClick={() => { setNovoQuarto(c.quarto_id ?? ""); setFolha("quarto"); }}>{c.quarto ? "Mudar o quarto" : "Escolher o quarto"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setFolha("caucao")}>Receber caução</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setCancelada(null); setFolha("cancelar"); }}>Cancelar</button>
            {c.entrada <= hoje && <button type="button" className="btn btn-ghost" disabled={a.ocupado} onClick={async () => { if (await a.fazer(() => api.reservaNaoCompareceu(c.id))) recarregar(); }}>Não compareceu</button>}
          </div>
        </div>
      )}

      {c.estado === "em_casa" && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Conta do quarto</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFolha("extra")}><Plus size={15} aria-hidden />Lançar</button>
          </div>
          <ul className="card divide-y divide-line px-4">
            {c.linhas.map((l, k) => (
              <li key={l.id ?? `noites-${k}`} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0 text-[15px]">
                  <span className="block">{l.id ? `${quantidade(l.quantidade)} × ${l.origem === "restaurante" ? l.descricao.replace(/^Restaurante · /, "") : l.origem === "lavandaria" ? l.descricao.replace(/^Lavandaria · /, "") : l.descricao}` : `${l.descricao.split(" (")[0]} · ${plural(l.quantidade, "noite", "noites")}`}</span>
                  {l.origem === "restaurante" && <span className="pill mt-1">Restaurante</span>}
                  {l.origem === "lavandaria" && <span className="pill mt-1">Lavandaria</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                  {kz(l.total)}
                  {l.id && eu.papel === "gerente" && l.origem !== "restaurante" && l.origem !== "lavandaria" && (
                    <button type="button" className="rounded-lg p-1.5 text-muted hover:text-danger" aria-label={`Anular ${l.descricao}`} onClick={async () => {
                      const m = window.prompt("Motivo da anulação");
                      if (m) feito(await a.fazer(() => api.contaAnular(l.id!, m)));
                    }}><Trash2 size={16} /></button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="card divide-y divide-line px-4 py-1">
            <Linha nome={`Se sair hoje (${plural(c.se_sair_hoje.noites, "noite", "noites")})`} valor={kz(c.se_sair_hoje.total)} />
            {c.caucao > 0 && <Linha nome="Caução" valor={`− ${kz(c.caucao)}`} />}
            <Linha nome="A pagar" valor={kz(c.se_sair_hoje.por_pagar)} forte />
          </div>
          {!saidaAqui && <button type="button" className="btn btn-strong w-full" onClick={() => setFolha("checkout")}>Fazer o check-out</button>}
          <div className="grid grid-cols-3 gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNovaSaida(c.saida); setFolha("saida"); }}>Mudar a saída</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNovoQuarto(""); setFolha("quarto"); }}>Mudar de quarto</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFolha("caucao")}>Caução</button>
          </div>
        </section>
      )}

      {c.documentos.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Documentos no BOSS</h2>
          <ul className="card divide-y divide-line px-4">
            {c.documentos.map((d) => (
              <li key={d.numero} className="flex items-center justify-between gap-3 py-3 text-[15px]">
                <span className="min-w-0"><span className="block truncate font-semibold">{d.numero}</span><span className="text-sm text-muted">{DOCUMENTO[d.papel]}{d.forma ? ` · ${FORMA[d.forma]}` : ""}</span></span>
                <span className="flex shrink-0 items-center gap-1 tabular-nums">
                  {kz(d.total)}
                  {d.invoice_id && (
                    <button type="button" className="rounded-lg p-2 text-muted hover:text-ink" aria-label={`Imprimir ${d.numero}`} onClick={() => setImprimir({ invoiceId: d.invoice_id!, numero: d.numero, nome: DOCUMENTO[d.papel] })}>
                      <Printer size={18} aria-hidden />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Imprima aqui em A4 ou em talão, ou envie por e-mail ao cliente. Os documentos também estão na Facturação do BOSS.</p>
        </section>
      )}

      {!semRede && (
        <section className="space-y-2 pt-1">
          {avaliado && <p className="rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">Avaliação guardada. Se {c.hospede.nome} voltar, a recepção recebe o aviso.</p>}
          <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => setFolha("avaliar")}>
            {c.estado === "pendente" || c.estado === "confirmada" ? "Avisar sobre este hóspede (lista negra)" : "Avaliar o hóspede (lista negra)"}
          </button>
        </section>
      )}

      <Folha aberta={folha === "avaliar"} titulo="Avaliar o hóspede" onFechar={() => setFolha(null)}>
        {folha === "avaliar" && <FormAvaliar reserva={c.id} nome={c.hospede.nome} onFeito={(l) => { setAlertasNovos(l); setAvaliado(true); setFolha(null); }} />}
      </Folha>
      <Folha aberta={folha === "caucao"} titulo="Receber caução" onFechar={() => setFolha(null)}><FolhaCaucao c={c} onFeito={feito} /></Folha>
      <Folha aberta={folha === "checkin"} titulo="Check-in" onFechar={() => setFolha(null)}><FolhaCheckin c={c} disp={disp} semRede={semRede} onFeito={(r, guardado) => { feito(r); setCheckinGuardado(!!guardado); }} /></Folha>
      <Folha aberta={folha === "extra"} titulo="Lançar na conta" onFechar={() => setFolha(null)}><FolhaExtra c={c} onFeito={feito} /></Folha>
      <Folha aberta={folha === "checkout"} titulo={semRede ? "Check-out sem internet" : "Check-out"} onFechar={() => setFolha(null)}>
        {folha === "checkout" && (semRede
          ? <CheckoutSemRede eu={eu} c={c} onFeito={(r) => { setErroImpressao(r.erroImpressao); setDados({ ...c, estado: "saiu", caucao: 0 }); setFolha(null); }} />
          : <FolhaCheckout c={c} empresa={empresa} onFeito={feito} />)}
      </Folha>
      <Folha aberta={folha === "empresa"} titulo="Empresa que paga a estadia" onFechar={() => setFolha(null)}>
        {folha === "empresa" && <FolhaEmpresa c={c} empresa={empresa} onFeito={(e) => { setEmpresa(e); setFolha(null); }} />}
      </Folha>
      <Folha aberta={folha === "alterar"} titulo={c.estado === "pendente" ? "Alterar o pedido" : "Alterar a reserva"} onFechar={() => setFolha(null)}>
        {folha === "alterar" && <FolhaAlterar c={c} onFeito={actualizar} />}
      </Folha>
      <Folha aberta={imprimir !== null} titulo={imprimir ? imprimir.numero : "Documento"} onFechar={() => setImprimir(null)}>
        {imprimir && (
          <div className="space-y-3">
            <p className="text-sm text-muted">{imprimir.nome}</p>
            <ImprimirOuEnviar
              key={imprimir.invoiceId}
              esquema="hotel"
              chave={imprimir.invoiceId}
              titulo="Como entregar o documento?"
              semEmail={semRede}
              painelImprimir={<ImprimirDocumento invoiceId={imprimir.invoiceId} semRede={semRede} />}
            />
          </div>
        )}
      </Folha>
      <Folha aberta={folha === "quarto"} titulo={c.estado === "em_casa" ? "Mudar de quarto" : "Quarto da reserva"} onFechar={() => setFolha(null)}>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          if (c.estado === "em_casa") feito(await a.fazer(() => api.estadiaQuarto(c.id, novoQuarto)));
          else if (await a.fazer(() => api.reservaQuarto(c.id, novoQuarto || null))) await actualizar();
        }}>
          <select className="field" aria-label="Quarto" value={novoQuarto} onChange={(e) => setNovoQuarto(e.target.value)}>
            <option value="">{c.estado === "em_casa" ? "Escolher…" : "Sem quarto (escolher depois)"}</option>
            {livres.map((q) => <option key={q.id} value={q.id}>Quarto {q.nome} · {q.tipo}</option>)}
          </select>
          {disp && livres.length === 0 && <p className="text-sm text-muted">Não há outros quartos livres nessas noites.</p>}
          <Erro texto={a.erro} />
          <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || (c.estado === "em_casa" && !novoQuarto)}>Guardar</button>
        </form>
      </Folha>
      <Folha aberta={folha === "saida"} titulo="Mudar a data de saída" onFechar={() => setFolha(null)}>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); feito(await a.fazer(() => api.estadiaSaida(c.id, novaSaida))); }}>
          <input type="date" className="field" aria-label="Nova saída" min={somaDias(hoje, 1)} value={novaSaida} onChange={(e) => setNovaSaida(e.target.value)} required />
          <p className="hint">Para prolongar, a base confirma que o quarto continua livre nessas noites.</p>
          <Erro texto={a.erro} />
          <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado}>Guardar</button>
        </form>
      </Folha>
      <Folha aberta={folha === "cancelar"} titulo="Cancelar a reserva" onFechar={() => setFolha(null)}>
        {folha === "cancelar" && <CancelarReserva c={c} papel={eu.papel} onFeito={async (r) => { setCancelada(r.cancelamento ?? null); await actualizar(); }} />}
      </Folha>
      <Folha aberta={folha === "recusar"} titulo="Recusar o pedido" onFechar={() => setFolha(null)}>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.fazer(() => api.reservaRecusar(c.id, motivo))) await actualizar(); }}>
          <textarea className="field" rows={3} maxLength={300} placeholder="Motivo (vai no email ao hóspede)" aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <Erro texto={a.erro} />
          <button type="submit" className="btn btn-danger w-full" disabled={a.ocupado}>Recusar</button>
        </form>
      </Folha>
    </div>
  );
}

export function PaginaReserva() {
  const id = useSearchParams().get("r") ?? "";
  return <Moldura papeis={["gerente", "recepcao"]}>{(eu) => <Reserva key={id} eu={eu} id={id} />}</Moldura>;
}
