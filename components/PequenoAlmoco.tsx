"use client";
// Pequeno-almoço dos hóspedes: quem pica é o restaurante (BOSS Restaurante › Pequeno-almoço). O hotel liga-o, escolhe o
// horário, quem conta, que tipos de quarto o incluem e o produto para cobrar a pessoa a mais; vê o relatório do dia e,
// na reserva, se ela o inclui (com excepção por reserva).
import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { data, hojeEmLuanda, hora, kz, plural } from "@/lib/formato";
import type { DefinicoesPequenoAlmoco, PequenoAlmocoReserva, ProdutoBoss, RelatorioPequenoAlmoco } from "@/lib/tipos";
import { Carregar } from "@/components/Moldura";
import { Erro, ErroDeCarga, Escolha, useAccao, useCarga } from "@/components/comum";

function Caixa({ marcada, onMudar, titulo, texto, disabled }: { marcada: boolean; onMudar: (v: boolean) => void; titulo: string; texto?: string; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-3 text-[15px]">
      <input type="checkbox" className="mt-1 h-5 w-5" checked={marcada} disabled={disabled} onChange={(e) => onMudar(e.target.checked)} />
      <span>
        <span className="font-semibold">{titulo}</span>
        {texto && <span className="block text-sm text-muted">{texto}</span>}
      </span>
    </label>
  );
}

function EscolherProduto({ actual, onEscolher, onRetirar }: { actual: DefinicoesPequenoAlmoco["produto"]; onEscolher: (p: ProdutoBoss) => void; onRetirar: () => void }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<ProdutoBoss[] | null>(null);
  const a = useAccao();
  const procurar = async () => {
    const r = await a.fazer(() => api.produtosExtras(texto.trim() || undefined));
    if (r) setLista(r);
  };
  return (
    <div className="space-y-2">
      <p className="field-label">Produto do BOSS para cobrar</p>
      {actual && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-divider px-3 py-2 text-sm">
          <span className="min-w-0"><span className="font-semibold">{actual.nome}</span> · {kz(actual.preco)}
            {actual.activo === false && <span className="block font-medium text-danger">Este produto está desactivado na Facturação: escolha outro.</span>}</span>
          <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={onRetirar}>Retirar</button>
        </div>
      )}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input className="field pl-9" type="search" placeholder="Procurar «pequeno-almoço»" aria-label="Procurar produto" value={texto}
            onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void procurar(); } }} />
        </div>
        <button type="button" className="btn btn-ghost" disabled={a.ocupado} onClick={() => void procurar()}>Procurar</button>
      </div>
      <Erro texto={a.erro} />
      {lista && (lista.length === 0
        ? <p className="text-sm text-muted">Nenhum produto. Crie primeiro o produto «Pequeno-almoço» na Facturação do BOSS.</p>
        : (
          <ul className="card max-h-56 divide-y divide-line overflow-y-auto px-3">
            {lista.slice(0, 30).map((p) => (
              <li key={p.product_id}>
                <button type="button" className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-[15px]" onClick={() => { onEscolher(p); setLista(null); setTexto(""); }}>
                  <span className="min-w-0 truncate">{p.nome}</span>
                  <span className="shrink-0 tabular-nums text-muted">{kz(p.preco)}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

function Formulario({ d, onGuardada }: { d: DefinicoesPequenoAlmoco; onGuardada: (d: DefinicoesPequenoAlmoco) => void }) {
  const [ligado, setLigado] = useState(d.ligado);
  const [inicio, setInicio] = useState(d.inicio);
  const [fim, setFim] = useState(d.fim);
  const [criancas, setCriancas] = useState(d.criancas);
  const [chegada, setChegada] = useState(d.chegada);
  const [cobrar, setCobrar] = useState(d.cobrar);
  const [produto, setProduto] = useState(d.produto);
  const [tipos, setTipos] = useState(() => Object.fromEntries(d.tipos.map((t) => [t.id, t.incluido])));
  const [ok, setOk] = useState(false);
  const a = useAccao();
  const mudar = <T,>(f: (v: T) => void) => (v: T) => { setOk(false); f(v); };
  // Um produto desactivado só trava quando é escolhido agora; o que já estava não impede guardar o resto (nem desligar).
  const valido = !!inicio && !!fim && fim > inicio && (!cobrar || (!!produto && (produto.activo !== false || produto.id === d.produto?.id)));

  return (
    <form className="card max-w-xl space-y-4 p-5" onSubmit={async (e) => {
      e.preventDefault();
      setOk(false);
      const r = await a.fazer(() => api.pequenoAlmocoGuardar({
        ligado, inicio, fim, criancas, chegada, cobrar,
        // o produto só segue quando muda (um produto desactivado depois de escolhido não impede guardar o resto)
        ...((produto?.id ?? null) !== (d.produto?.id ?? null) ? { produto_id: produto?.id ?? null } : {}),
        tipos: d.tipos.map((t) => ({ id: t.id, incluido: !!tipos[t.id] })),
      }));
      if (r) { onGuardada(r); setOk(true); }
    }}>
      <div className="space-y-1">
        <h2 className="font-display text-lg font-bold">Pequeno-almoço dos hóspedes</h2>
        <p className="text-sm text-muted">
          A equipa do restaurante pica, por quarto e por pessoa, quem já tomou o pequeno-almoço. Aparece no BOSS Restaurante, no separador «Pequeno-almoço».
        </p>
      </div>
      <Caixa marcada={ligado} onMudar={mudar(setLigado)} titulo="Ligar o pequeno-almoço" texto="Desligado, o restaurante não vê o separador e nada muda." />
      <div className="rounded-lg bg-divider px-3 py-2 text-sm">
        {d.restaurantes.length === 0
          ? "Ainda nenhum restaurante da empresa está ligado a este hotel. Ligue o BOSS Restaurante no mesmo estabelecimento, ou escolha este hotel nas definições do restaurante."
          : <>Aparece em: <span className="font-semibold">{d.restaurantes.join(", ")}</span>.</>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1"><span className="field-label">Começa às</span><input className="field" type="time" value={inicio} onChange={(e) => mudar(setInicio)(e.target.value)} required /></label>
        <label className="space-y-1"><span className="field-label">Acaba às</span><input className="field" type="time" value={fim} onChange={(e) => mudar(setFim)(e.target.value)} required /></label>
      </div>
      {inicio && fim && fim <= inicio && <p className="text-sm font-medium text-danger">A hora do fim tem de ser depois da hora do início.</p>}
      <p className="hint">Fora do horário, só o gerente do restaurante pica.</p>

      <Caixa marcada={criancas} onMudar={mudar(setCriancas)} titulo="As crianças contam" texto="Um quarto com 2 adultos e 1 criança tem 3 pequenos-almoços incluídos." />
      <Caixa marcada={chegada} onMudar={mudar(setChegada)} titulo="Quem chega hoje também conta" texto="Normalmente não: o pequeno-almoço é da manhã a seguir à noite dormida." />

      <div className="space-y-2">
        <p className="field-label">Tipos de quarto que incluem o pequeno-almoço</p>
        {d.tipos.length === 0 ? <p className="text-sm text-muted">Ainda não há tipos de quarto.</p> : (
          <ul className="card divide-y divide-line px-4">
            {d.tipos.map((t) => (
              <li key={t.id} className="py-2.5">
                <Caixa marcada={!!tipos[t.id]} onMudar={(v) => { setOk(false); setTipos({ ...tipos, [t.id]: v }); }} titulo={t.nome} />
              </li>
            ))}
          </ul>
        )}
        <p className="hint">Numa reserva, a recepção pode abrir uma excepção (incluir ou tirar só nessa reserva).</p>
      </div>

      <div className="space-y-3">
        <p className="field-label">Pessoa a mais, ou reserva sem pequeno-almoço</p>
        <Escolha nome="Pessoa a mais" valor={cobrar ? "cobrar" : "registar"} onMudar={(v) => mudar(setCobrar)(v === "cobrar")}
          opcoes={[{ v: "registar", nome: "Só registar" }, { v: "cobrar", nome: "Cobrar na conta do quarto" }]} />
        <p className="hint">
          {cobrar
            ? "O restaurante lança o produto na conta do quarto. Servir sem cobrar só com o gerente do restaurante, e fica o nome dele."
            : "O restaurante pode servir; fica registado como «a mais», com o nome de quem picou, no relatório abaixo."}
        </p>
        {cobrar && <EscolherProduto actual={produto} onEscolher={(p) => { setOk(false); setProduto({ id: p.product_id, nome: p.nome, preco: p.preco, activo: true }); }} onRetirar={() => { setOk(false); setProduto(null); }} />}
      </div>

      <Erro texto={a.erro} />
      {ok && <p className="text-sm font-semibold text-success" role="status">Guardado.</p>}
      <button type="submit" className="btn btn-primary" disabled={a.ocupado || !valido}>Guardar</button>
    </form>
  );
}

const TIPO = { incluido: "Incluído", a_mais: "Pessoa a mais", sem_incluido: "Sem pequeno-almoço incluído" } as const;

function Relatorio() {
  const [dia, setDia] = useState(hojeEmLuanda());
  const { dados, erro, recarregar } = useCarga<RelatorioPequenoAlmoco>(() => api.pequenoAlmocoRelatorio(dia), [dia]);
  return (
    <section className="card max-w-xl space-y-4 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Relatório do dia</h2>
        <label className="space-y-1"><span className="sr-only">Dia</span><input className="field" type="date" value={dia} max={hojeEmLuanda()} onChange={(e) => e.target.value && setDia(e.target.value)} /></label>
      </div>
      {erro && !dados ? <ErroDeCarga erro={erro} onTentar={recarregar} /> : !dados ? <Carregar /> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Tomaram", `${dados.tomaram} de ${dados.esperados}`], ["A mais", dados.a_mais], ["Cobrados", dados.cobrados], ["Desfeitos", dados.desfeitos]].map(([n, v]) => (
              <div key={n as string} className="rounded-xl bg-divider p-3">
                <p className="text-xs font-bold tracking-wider text-muted uppercase">{n}</p>
                <p className="mt-1 font-display text-xl font-extrabold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          {dados.excepcoes.length === 0 ? <p className="text-sm text-muted">Sem pessoas a mais nem toques desfeitos neste dia.</p> : (
            <ul className="divide-y divide-line">
              {dados.excepcoes.map((x, i) => (
                <li key={i} className="py-2.5 text-[15px]">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className={`font-semibold ${x.desfeito_em ? "text-muted line-through" : ""}`}>Quarto {x.quarto ?? "?"} · {x.tipo === "incluido" && x.por_excepcao ? "Incluído por excepção" : TIPO[x.tipo]}</span>
                    <span className="text-sm text-muted tabular-nums">{hora(x.em)}</span>
                  </span>
                  <span className="block text-sm text-muted">
                    {[
                      `Picado por ${x.por}`,
                      x.por_excepcao ? `excepção posta por ${x.excepcao_por ?? "?"}` : null,
                      x.sem_internet ? "sem internet" : null,
                      x.cobrado ? "cobrado na conta do quarto" : x.autorizado_por ? `servido sem cobrar, autorizado por ${x.autorizado_por}` : x.tipo !== "incluido" ? "não cobrado" : null,
                      x.desfeito_em ? `desfeito por ${x.desfeito_por ?? "?"} às ${hora(x.desfeito_em)}${x.motivo ? ` (${x.motivo})` : ""}` : null,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(dados.mudancas?.length ?? 0) > 0 && (
            <div className="space-y-1">
              <p className="field-label">Excepções mudadas neste dia</p>
              <ul className="divide-y divide-line">
                {dados.mudancas!.map((m, i) => (
                  <li key={i} className="py-2 text-sm">
                    <span className="font-semibold">Quarto {m.quarto ?? "?"}</span> · {m.incluido === null ? "voltou ao tipo de quarto" : m.incluido ? "passou a incluir" : "deixou de incluir"}
                    <span className="block text-muted">{m.hospede} · por {m.por} às {hora(m.em)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="hint">Tudo o que se pica fica guardado: desfazer não apaga, marca quem desfez, quando e porquê.</p>
        </>
      )}
    </section>
  );
}

/** Gestão › Pequeno-almoço (só o gerente). */
export function GestaoPequenoAlmoco() {
  const { dados, erro, recarregar, setDados } = useCarga(() => api.pequenoAlmoco(), []);
  if (erro && !dados) return <div className="max-w-xl"><ErroDeCarga erro={erro} onTentar={recarregar} /></div>;
  if (!dados) return <Carregar />;
  return (
    <div className="space-y-4">
      <Formulario d={dados} onGuardada={setDados} />
      {dados.ligado && <Relatorio />}
    </div>
  );
}

/**
 * Na reserva: se inclui pequeno-almoço (pelo tipo de quarto ou por excepção) e quantos já tomaram hoje. A recepção e o
 * gerente abrem ou tiram a excepção. Sem o pequeno-almoço ligado no hotel, não aparece nada.
 */
export function PequenoAlmocoDaReserva({ reserva, alteravel }: { reserva: string; alteravel: boolean }) {
  const { dados, setDados } = useCarga<PequenoAlmocoReserva>(() => api.reservaPequenoAlmoco(reserva), [reserva]);
  const [editar, setEditar] = useState(false);
  const a = useAccao();
  if (!dados || !dados.ligado) return null;
  const valor = dados.excepcao ? (dados.incluido ? "sim" : "nao") : "tipo";
  const origem = dados.excepcao ? "excepção desta reserva" : "pelo tipo de quarto";
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold">Pequeno-almoço</h2>
          <p className="text-sm text-muted">
            {dados.incluido ? `Incluído para ${plural(dados.pessoas, "pessoa", "pessoas")}` : "Não incluído"} · {origem}
          </p>
        </div>
        {alteravel && !editar && <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => setEditar(true)}>Mudar</button>}
      </div>
      {dados.na_lista_hoje && <p className="text-[15px]">Hoje: <span className="font-semibold">{dados.hoje} de {dados.incluido ? dados.pessoas : 0}</span> já tomaram.</p>}
      {dados.dias.length > 0 && (
        <p className="text-sm text-muted">{dados.dias.map((x) => `${data(x.dia)}: ${x.tomaram}`).join(" · ")}</p>
      )}
      {editar && (
        <div className="space-y-2">
          <Escolha nome="Pequeno-almoço nesta reserva" valor={valor} onMudar={async (v) => {
            const r = await a.fazer(() => api.reservaPequenoAlmocoDefinir(reserva, v === "tipo" ? null : v === "sim"));
            if (r) { setDados(r); setEditar(false); }
          }} opcoes={[{ v: "tipo", nome: `Como o tipo (${dados.do_tipo ? "inclui" : "não inclui"})` }, { v: "sim", nome: "Incluir" }, { v: "nao", nome: "Não incluir" }]} />
          <Erro texto={a.erro} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditar(false)}>Cancelar</button>
        </div>
      )}
    </section>
  );
}
