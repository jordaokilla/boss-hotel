"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Copy, ExternalLink, Pencil, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { aparelhoId } from "@/lib/semRede";
import { enderecoPublico } from "@/lib/config";
import { EQUIPA_NO_BOSS, ordemNaEquipa } from "@/lib/casas";
import { MOTIVO_ALERTA, PAPEL, data, hojeEmLuanda, kz, plural } from "@/lib/formato";
import { useSessao } from "@/lib/sessao";
import type { AvaliacaoGuardada, Epoca, Eu, ItemVerificacao, Papel, ProdutoBoss, Quarto, TipoQuarto } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { Erro, ErroDeCarga, LimpezaPill, useAccao, useCarga } from "@/components/comum";
import { lerKz } from "@/components/Precos";
import { ListaParaConferir } from "@/components/ParaConferir";
import { Empresas } from "@/components/ecras/Empresas";
import { RegraCancelamento } from "@/components/RegraCancelamento";
import { FormAvaliar, MarcaAlerta } from "@/components/AlertaHospede";

function DadosDoHotel({ eu }: { eu: Eu }) {
  const { recarregar } = useSessao();
  const h = eu.hotel!;
  const [f, setF] = useState({ nome: h.nome, hora_entrada: h.hora_entrada, hora_saida: h.hora_saida, telefone: h.telefone ?? "", email_reservas: h.email_reservas ?? "", morada: h.morada ?? "" });
  const [ok, setOk] = useState(false);
  const a = useAccao();
  const mudar = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setOk(false); setF({ ...f, [k]: e.target.value }); };
  return (
    <form className="card max-w-xl space-y-4 p-5" onSubmit={async (e) => { e.preventDefault(); if (await a.fazer(() => api.definicoesGuardar(f))) { await recarregar(); setOk(true); } }}>
      <div><label className="field-label" htmlFor="g-nome">Nome do hotel</label><input id="g-nome" className="field" value={f.nome} onChange={mudar("nome")} maxLength={120} required /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="field-label" htmlFor="g-entrada">Check-in a partir de</label><input id="g-entrada" type="time" className="field" value={f.hora_entrada} onChange={mudar("hora_entrada")} required /></div>
        <div><label className="field-label" htmlFor="g-saida">Check-out até</label><input id="g-saida" type="time" className="field" value={f.hora_saida} onChange={mudar("hora_saida")} required /></div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div><label className="field-label" htmlFor="g-tel">Telefone</label><input id="g-tel" type="tel" className="field" value={f.telefone} onChange={mudar("telefone")} maxLength={40} /></div>
        <div><label className="field-label" htmlFor="g-email">Email das reservas</label><input id="g-email" type="email" className="field" value={f.email_reservas} onChange={mudar("email_reservas")} /></div>
      </div>
      <p className="hint -mt-2">Os pedidos de reserva online chegam a este email, e as respostas dos hóspedes também.</p>
      <div><label className="field-label" htmlFor="g-morada">Morada</label><input id="g-morada" className="field" value={f.morada} onChange={mudar("morada")} maxLength={300} /></div>
      <Erro texto={a.erro} />
      {ok && <p className="text-sm font-semibold text-success" role="status">Guardado.</p>}
      <button type="submit" className="btn btn-primary" disabled={a.ocupado}>Guardar</button>
    </form>
  );
}

function ReporDemonstracao() {
  const { recarregar } = useSessao();
  const [feito, setFeito] = useState(false);
  const a = useAccao();
  return (
    <div className="card max-w-xl space-y-3 p-5">
      <p className="font-semibold">Demonstração</p>
      <p className="text-sm text-muted">
        Volta a pôr o dia de exemplo: hóspedes em casa, chegadas e saídas de hoje, pedidos online e quartos por limpar.
        Repõe-se sozinha de 30 em 30 minutos quando ninguém está a mexer.
      </p>
      <Erro texto={a.erro} />
      {feito && <p className="text-sm font-semibold text-success" role="status">Demonstração reposta.</p>}
      <button type="button" className="btn btn-ghost" disabled={a.ocupado}
        onClick={async () => { setFeito(false); if (await a.fazer(() => api.demoRepor())) { await recarregar(); setFeito(true); } }}>
        {a.ocupado ? "A repor…" : "Repor a demonstração"}
      </button>
    </div>
  );
}

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [feito, setFeito] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await navigator.clipboard.writeText(texto); setFeito(true); setTimeout(() => setFeito(false), 2000); }}>
      <Copy size={14} aria-hidden />{feito ? "Copiado" : rotulo}
    </button>
  );
}

function ReservaOnline({ eu }: { eu: Eu }) {
  const { recarregar } = useSessao();
  const h = eu.hotel!;
  const [codigo, setCodigo] = useState(h.codigo_publico ?? "");
  const a = useAccao();
  const link = enderecoPublico(`/reservar/${h.codigo_publico}`);
  const incorporar = `<div data-boss-hotel="${h.codigo_publico}"></div>\n<script src="${enderecoPublico("/incorporar.js")}" async></script>`;
  return (
    <div className="max-w-xl space-y-4">
      <div className="card space-y-3 p-5">
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={!!h.reservas_online} disabled={a.ocupado}
            onChange={async (e) => { const v = e.target.checked; if (await a.fazer(() => api.definicoesGuardar({ reservas_online: v }))) await recarregar(); }} />
          <span>
            <span className="font-semibold">Aceitar reservas online</span>
            <span className="block text-sm text-muted">Os pedidos chegam «por confirmar» a Reservas › Pedidos online e ao email das reservas. Só ocupam um quarto quando a recepção confirma.</span>
          </span>
        </label>
        {!h.email_reservas && <p className="text-sm text-accent-text">Ponha o email das reservas no separador Hotel, para receber os avisos de novos pedidos.</p>}
      </div>

      <form className="card space-y-3 p-5" onSubmit={async (e) => { e.preventDefault(); if (await a.fazer(() => api.definicoesGuardar({ codigo_publico: codigo }))) await recarregar(); }}>
        <label className="field-label" htmlFor="g-codigo">Endereço da página de reservas</label>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-sm text-muted">{enderecoPublico("/reservar/").replace(/^https?:\/\//, "")}</span>
          <input id="g-codigo" className="field" value={codigo} onChange={(e) => setCodigo(e.target.value.toLowerCase())} maxLength={40} />
        </div>
        <p className="hint">Só letras minúsculas, números e hífens, por exemplo «baia-azul».</p>
        <Erro texto={a.erro} />
        <button type="submit" className="btn btn-ghost btn-sm" disabled={a.ocupado || codigo === h.codigo_publico}>Guardar o endereço</button>
      </form>

      <div className="card space-y-3 p-5">
        <h3 className="font-semibold">1. Partilhar o link</h3>
        <p className="text-sm text-muted">Para o WhatsApp, o Instagram ou o Google: quem abre vê os quartos, os preços e reserva.</p>
        <p className="break-all rounded-lg bg-divider px-3 py-2 text-sm">{link}</p>
        <div className="flex gap-2">
          <Copiar texto={link} rotulo="Copiar o link" />
          <a className="btn btn-ghost btn-sm" href={link} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden />Abrir</a>
        </div>
      </div>

      <div className="card space-y-3 p-5">
        <h3 className="font-semibold">2. Pôr o formulário no website do hotel</h3>
        <p className="text-sm text-muted">Quem faz o website cola este código na página onde quer o formulário de reservas. Os pedidos chegam aqui da mesma forma.</p>
        <pre className="overflow-x-auto rounded-lg bg-divider px-3 py-2 text-xs">{incorporar}</pre>
        <Copiar texto={incorporar} rotulo="Copiar o código" />
      </div>
    </div>
  );
}

function FormTipo({ tipo, tipos, onFeito }: { tipo: TipoQuarto | null; tipos: TipoQuarto[]; onFeito: (l: TipoQuarto[]) => void }) {
  const produtos = useCarga(() => api.produtosBoss(), []);
  const [f, setF] = useState({ nome: tipo?.nome ?? "", descricao: tipo?.descricao ?? "", capacidade: String(tipo?.capacidade ?? 2), product: tipo?.product_id ?? "", visivel_online: tipo?.visivel_online ?? true, activo: tipo?.activo ?? true, usa: tipo?.usa_quartos_de ?? "", limite: tipo?.limite_noite ? String(tipo.limite_noite) : "" });
  const a = useAccao();
  const lista: ProdutoBoss[] = produtos.dados ?? [];
  // Pode usar os quartos de um tipo activo com quartos próprios (nunca de si próprio nem de um que já usa os de outro).
  const grupos = tipos.filter((t) => t.id !== tipo?.id && t.activo && !t.usa_quartos_de);
  const usaNome = grupos.find((t) => t.id === f.usa)?.nome;
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await a.fazer(() => api.tipoGuardar({ id: tipo?.id ?? null, product: f.product, nome: f.nome, descricao: f.descricao, capacidade: Number(f.capacidade), visivel_online: f.visivel_online, activo: f.activo, usa_quartos_de: f.usa || null, limite_noite: f.usa && f.limite ? Number(f.limite) : null })); if (r) onFeito(r); }}>
      <div><label className="field-label" htmlFor="t-nome">Nome</label><input id="t-nome" className="field" placeholder="Duplo, Suite, Twin…" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={80} required /></div>
      <div>
        <label className="field-label" htmlFor="t-prod">Preço da noite (produto do BOSS)</label>
        <select id="t-prod" className="field" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })} required>
          <option value="">Escolher…</option>
          {lista.map((p) => <option key={p.product_id} value={p.product_id}>{p.nome} · {kz(p.preco)}</option>)}
        </select>
        <p className="hint">O preço, o IVA e a isenção são os do produto. Crie um produto (serviço) por tipo de quarto no BOSS, em Produtos.</p>
      </div>
      <div><label className="field-label" htmlFor="t-cap">Pessoas no máximo</label><input id="t-cap" type="number" min={1} max={20} className="field" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} required /></div>
      <div>
        <label className="field-label" htmlFor="t-usa">Quartos</label>
        <select id="t-usa" className="field" value={f.usa} onChange={(e) => setF({ ...f, usa: e.target.value })}>
          <option value="">Tem quartos próprios</option>
          {grupos.map((t) => <option key={t.id} value={t.id}>Usa os quartos de «{t.nome}»</option>)}
        </select>
        <p className="hint">
          {usaNome
            ? `Vende os mesmos quartos de «${usaNome}», com o preço e as pessoas deste tipo (por exemplo, pondo ou tirando uma cama). Um quarto nunca é vendido duas vezes nas mesmas noites, e a limpeza é avisada para preparar o quarto.`
            : "Escolha «Usa os quartos de…» quando este tipo é o mesmo quarto montado de outra maneira (por exemplo, solteiro com mais uma cama)."}
        </p>
      </div>
      {f.usa && (
        <div>
          <label className="field-label" htmlFor="t-lim">Até quantos por noite (opcional)</label>
          <input id="t-lim" type="number" min={1} max={999} className="field" placeholder="Sem limite" value={f.limite} onChange={(e) => setF({ ...f, limite: e.target.value })} />
          <p className="hint">Por exemplo, se só há 5 camas a mais, escreva 5. Vazio: sem limite.</p>
        </div>
      )}
      <div><label className="field-label" htmlFor="t-desc">Descrição (aparece na reserva online)</label><textarea id="t-desc" className="field" rows={2} maxLength={600} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></div>
      <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={f.visivel_online} onChange={(e) => setF({ ...f, visivel_online: e.target.checked })} />Mostrar na reserva online</label>
      {tipo && <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />Activo</label>}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado}>Guardar</button>
    </form>
  );
}

function FormQuarto({ quarto, tipos, onFeito }: { quarto: Quarto | null; tipos: TipoQuarto[]; onFeito: (l: Quarto[]) => void }) {
  const [serie, setSerie] = useState(!quarto);
  const proprios = tipos.filter((t) => t.activo && !t.usa_quartos_de);
  const [f, setF] = useState({ tipo: quarto?.tipo_id ?? proprios[0]?.id ?? "", nome: quarto?.nome ?? "", piso: quarto?.piso ?? "", nota: quarto?.nota ?? "", activo: quarto?.activo ?? true, de: "101", ate: "110" });
  const a = useAccao();
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const r = await a.fazer(() => serie
        ? api.quartosSerie(f.tipo, Number(f.de), Number(f.ate), f.piso || null)
        : api.quartoGuardar({ id: quarto?.id ?? null, tipo: f.tipo, nome: f.nome, piso: f.piso || null, nota: f.nota || null, activo: f.activo }));
      if (r) onFeito(r);
    }}>
      {!quarto && (
        <div className="flex gap-1.5">
          <button type="button" className={`tab ${serie ? "tab-on" : ""}`} onClick={() => setSerie(true)}>Vários seguidos</button>
          <button type="button" className={`tab ${!serie ? "tab-on" : ""}`} onClick={() => setSerie(false)}>Um quarto</button>
        </div>
      )}
      <div>
        <label className="field-label" htmlFor="q-tipo">Tipo</label>
        <select id="q-tipo" className="field" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} required>
          {proprios.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      </div>
      {serie ? (
        <div className="grid grid-cols-2 gap-2">
          <div><label className="field-label" htmlFor="q-de">Do número</label><input id="q-de" type="number" min={0} className="field" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} required /></div>
          <div><label className="field-label" htmlFor="q-ate">Ao número</label><input id="q-ate" type="number" min={0} className="field" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} required /></div>
        </div>
      ) : (
        <div><label className="field-label" htmlFor="q-nome">Número ou nome</label><input id="q-nome" className="field" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={20} required /></div>
      )}
      <div><label className="field-label" htmlFor="q-piso">Piso (opcional)</label><input id="q-piso" className="field" value={f.piso} onChange={(e) => setF({ ...f, piso: e.target.value })} maxLength={20} /></div>
      {!serie && <div><label className="field-label" htmlFor="q-nota">Nota (opcional)</label><input id="q-nota" className="field" placeholder="Vista para o mar, cama de bebé…" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} maxLength={300} /></div>}
      {quarto && <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-5 w-5" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />Activo</label>}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || !f.tipo}>Guardar</button>
    </form>
  );
}

function Quartos() {
  const tipos = useCarga(() => api.tipos(), []);
  const quartos = useCarga(() => api.quartos(), []);
  const [tipo, setTipo] = useState<TipoQuarto | null | "novo">(null);
  const [quarto, setQuarto] = useState<Quarto | null | "novo">(null);
  if (tipos.erro && !tipos.dados) return <ErroDeCarga erro={tipos.erro} onTentar={tipos.recarregar} />;
  if (!tipos.dados || !quartos.dados) return <Carregar />;
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">Tipos de quarto</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTipo("novo")}><Plus size={15} aria-hidden />Tipo</button>
        </div>
        {tipos.dados.length === 0 ? <p className="text-sm text-muted">Comece por criar os tipos de quarto (por exemplo Single, Duplo e Suite), cada um com o produto do BOSS que tem o preço da noite.</p> : (
          <ul className="card divide-y divide-line px-4">
            {tipos.dados.map((t) => (
              <li key={t.id}>
                <button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setTipo(t)}>
                  <span><span className="block font-semibold">{t.nome}{!t.activo && " (desligado)"}</span><span className="text-sm text-muted">{t.usa_quartos_de_nome ? `Usa os ${t.quartos} quartos de «${t.usa_quartos_de_nome}»${t.limite_noite ? ` (até ${t.limite_noite} por noite)` : ""}` : `${t.quartos} quartos`} · até {t.capacidade} pessoas{!t.visivel_online && " · não aparece online"}</span></span>
                  <span className="tabular-nums">{kz(t.preco_noite)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">Quartos ({quartos.dados.filter((q) => q.activo).length})</h2>
          <button type="button" className="btn btn-ghost btn-sm" disabled={tipos.dados.length === 0} onClick={() => setQuarto("novo")}><Plus size={15} aria-hidden />Quartos</button>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {quartos.dados.map((q) => (
            <li key={q.id}>
              <button type="button" className={`card w-full p-3 text-left ${q.activo ? "" : "opacity-50"}`} onClick={() => setQuarto(q)}>
                <span className="block font-display text-lg font-bold">{q.nome}</span>
                <span className="block truncate text-xs text-muted">{q.tipo}{q.piso ? ` · piso ${q.piso}` : ""}</span>
                {q.limpeza !== "limpo" && <LimpezaPill estado={q.limpeza} />}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Folha aberta={tipo !== null} titulo={tipo === "novo" ? "Novo tipo de quarto" : "Tipo de quarto"} onFechar={() => setTipo(null)}>
        {tipo !== null && <FormTipo tipo={tipo === "novo" ? null : tipo} tipos={tipos.dados} onFeito={(l) => { tipos.setDados(l); setTipo(null); }} />}
      </Folha>
      <Folha aberta={quarto !== null} titulo={quarto === "novo" ? "Novos quartos" : `Quarto ${quarto?.nome ?? ""}`} onFechar={() => setQuarto(null)}>
        {quarto !== null && <FormQuarto quarto={quarto === "novo" ? null : quarto} tipos={tipos.dados} onFeito={(l) => { quartos.setDados(l); tipos.recarregar(); setQuarto(null); }} />}
      </Folha>
    </div>
  );
}

function FormEpoca({ epoca, tipos, onFeito }: { epoca: Epoca | null; tipos: TipoQuarto[]; onFeito: (l: Epoca[]) => void }) {
  const hoje = hojeEmLuanda();
  const activos = tipos.filter((t) => t.activo || epoca?.precos.some((p) => p.tipo_id === t.id));
  const [nome, setNome] = useState(epoca?.nome ?? "");
  const [de, setDe] = useState(epoca?.de ?? "");
  const [ate, setAte] = useState(epoca?.ate ?? "");
  const [precos, setPrecos] = useState<Record<string, string>>(
    Object.fromEntries(activos.map((t) => [t.id, String(epoca?.precos.find((p) => p.tipo_id === t.id)?.preco ?? "")])));
  const [apagar, setApagar] = useState(false);
  const a = useAccao();
  const invalido = activos.some((t) => (precos[t.id] ?? "").trim() !== "" && lerKz(precos[t.id]) === null);
  const algum = activos.some((t) => lerKz(precos[t.id] ?? "") !== null);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const r = await a.fazer(() => api.epocaGuardar({ id: epoca?.id ?? null, nome, de, ate,
        precos: activos.map((t) => ({ tipo_id: t.id, preco: lerKz(precos[t.id] ?? "") })) }));
      if (r) onFeito(r);
    }}>
      <div>
        <label className="field-label" htmlFor="e-nome">Nome</label>
        <input id="e-nome" className="field" placeholder="Época alta, Fim de ano, Época baixa…" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} required />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-label" htmlFor="e-de">Primeira noite</label>
          <input id="e-de" type="date" className="field" min={epoca ? undefined : hoje} value={de} onChange={(e) => { setDe(e.target.value); if (!ate || ate < e.target.value) setAte(e.target.value); }} required />
        </div>
        <div>
          <label className="field-label" htmlFor="e-ate">Última noite</label>
          <input id="e-ate" type="date" className="field" min={de || hoje} value={ate} onChange={(e) => setAte(e.target.value)} required />
        </div>
      </div>
      <p className="hint">Conta a noite em que o hóspede dorme: quem sai a 1 de Fevereiro dorme a última noite a 31 de Janeiro.</p>
      <fieldset className="space-y-2">
        <legend className="field-label">Preço por noite, com IVA</legend>
        {activos.length === 0 ? <p className="text-sm text-muted">Crie primeiro os tipos de quarto, no separador Quartos.</p> : activos.map((t) => (
          <div key={t.id} className="grid grid-cols-[1fr_9.5rem] items-center gap-3">
            <label htmlFor={`e-p-${t.id}`} className="min-w-0">
              <span className="block truncate font-semibold">{t.nome}</span>
              <span className="block text-xs text-muted">Sempre: {kz(t.preco_noite)}</span>
            </label>
            <input id={`e-p-${t.id}`} className="field tabular-nums" inputMode="decimal" placeholder="Igual" value={precos[t.id] ?? ""} onChange={(e) => setPrecos({ ...precos, [t.id]: e.target.value })} />
          </div>
        ))}
        <p className="hint">{invalido ? "Escreva só o valor, por exemplo 25 000." : "Deixe vazio o tipo que mantém o preço de sempre nesta época."}</p>
      </fieldset>
      <p className="rounded-xl bg-divider px-3.5 py-2.5 text-sm">As reservas já feitas mantêm o preço com que foram feitas. A época vale para as reservas novas e para as noites acrescentadas depois.</p>
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || invalido || !algum || !nome.trim() || !de || !ate}>Guardar a época</button>
      {epoca && (apagar ? (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="text-sm">Apagar «{epoca.nome}»? As reservas já feitas não mudam.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setApagar(false)}>Não</button>
            <button type="button" className="btn btn-danger" disabled={a.ocupado} onClick={async () => { const r = await a.fazer(() => api.epocaApagar(epoca.id)); if (r) onFeito(r); }}>Apagar</button>
          </div>
        </div>
      ) : <button type="button" className="btn btn-ghost w-full" onClick={() => setApagar(true)}>Apagar a época</button>)}
    </form>
  );
}

/** Épocas de preços: o preço por noite de cada tipo num período. Fora delas vale o preço do produto do BOSS. */
function Precos() {
  const epocas = useCarga(() => api.epocas(), []);
  const tipos = useCarga(() => api.tipos(), []);
  const [aberta, setAberta] = useState<Epoca | null | "nova">(null);
  const [verPassadas, setVerPassadas] = useState(false);
  if (epocas.erro && !epocas.dados) return <ErroDeCarga erro={epocas.erro} onTentar={epocas.recarregar} />;
  if (!epocas.dados || !tipos.dados) return <Carregar />;
  const passadas = epocas.dados.filter((e) => e.passada);
  const vistas = epocas.dados.filter((e) => !e.passada || verPassadas);
  return (
    <div className="max-w-2xl space-y-4">
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">Épocas</h2>
          <button type="button" className="btn btn-ghost btn-sm" disabled={tipos.dados.length === 0} onClick={() => setAberta("nova")}><Plus size={15} aria-hidden />Época</button>
        </div>
        <p className="text-sm text-muted">
          Numa época (por exemplo a época alta ou o fim de ano), cada tipo de quarto pode ter outro preço por noite. Fora das épocas
          vale o preço de sempre, o do produto no BOSS. Uma reserva que apanha duas épocas paga cada noite ao seu preço, e a factura
          mostra uma linha por época.
        </p>
        {vistas.length === 0 ? (
          <p className="card p-4 text-sm text-muted">Ainda não há épocas. Todas as noites usam o preço de sempre de cada tipo de quarto.</p>
        ) : (
          <ul className="space-y-2">
            {vistas.map((e) => (
              <li key={e.id}>
                <button type="button" className={`card w-full p-4 text-left hover:border-muted ${e.passada ? "opacity-60" : ""}`} onClick={() => setAberta(e)}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-semibold">{e.nome}</span>
                      <span className="block text-sm text-muted">{data(e.de, true)} a {data(e.ate, true)} · {plural(e.noites, "noite", "noites")}</span>
                    </span>
                    {e.a_decorrer ? <span className="pill shrink-0 bg-success-soft text-success">A decorrer</span> : e.passada ? <span className="pill shrink-0 bg-divider text-muted">Passou</span> : null}
                  </span>
                  <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {e.precos.map((p) => <span key={p.tipo_id}>{p.tipo}: <span className="font-semibold tabular-nums">{kz(p.preco)}</span></span>)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {passadas.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVerPassadas(!verPassadas)}>
            {verPassadas ? "Esconder as que já passaram" : `Ver as que já passaram (${passadas.length})`}
          </button>
        )}
      </section>
      <section className="space-y-1">
        <h2 className="font-display text-lg font-bold">Preço combinado</h2>
        <p className="text-sm text-muted">
          Para um hóspede ou uma empresa com um preço acordado, a recepção escreve o «Preço combinado por noite» ao fazer ou alterar a
          reserva. Fica registado quem o combinou e vale para todas as noites dessa reserva. Um preço abaixo da tabela fica em «Para
          conferir»; a recepção só baixa até ao desconto máximo que escolher nesse separador.
        </p>
      </section>
      <Folha aberta={aberta !== null} titulo={aberta === "nova" ? "Nova época" : "Época"} onFechar={() => setAberta(null)}>
        {aberta !== null && <FormEpoca epoca={aberta === "nova" ? null : aberta} tipos={tipos.dados} onFeito={(l) => { epocas.setDados(l); setAberta(null); }} />}
      </Folha>
    </div>
  );
}

function FormItem({ item, onFeito }: { item: ItemVerificacao | null; onFeito: (l: ItemVerificacao[]) => void }) {
  const [nome, setNome] = useState(item?.nome ?? "");
  const [activo, setActivo] = useState(item?.activo ?? true);
  const a = useAccao();
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await a.fazer(() => api.verificacaoItemGuardar(item?.id ?? null, nome, activo)); if (r) onFeito(r); }}>
      <div>
        <label className="field-label" htmlFor="vi-nome">Nome do item</label>
        <input id="vi-nome" className="field" placeholder="Roupão, chinelos, chaleira…" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} required />
        <p className="hint">Escreva o que a limpeza tem de conferir. Cada item responde-se com «OK», «Falta» ou «Avariado».</p>
      </div>
      {item && (
        <label className="flex items-start gap-3 text-[15px]">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          <span>Ligado<span className="block text-sm text-muted">Desligado, deixa de aparecer na verificação. As verificações antigas ficam como estavam.</span></span>
        </label>
      )}
      <Erro texto={a.erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado}>Guardar</button>
    </form>
  );
}

/** A lista que a limpeza confere em cada quarto antes de o marcar como limpo. */
function Verificacao() {
  const { dados, erro, recarregar, setDados } = useCarga(() => api.verificacaoItens(), []);
  const [item, setItem] = useState<ItemVerificacao | null | "novo">(null);
  const a = useAccao();
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const mover = async (n: number, para: number) => {
    const ids = dados.map((i) => i.id);
    [ids[n], ids[para]] = [ids[para], ids[n]];
    const r = await a.fazer(() => api.verificacaoItensOrdenar(ids));
    if (r) setDados(r);
  };
  const ligados = dados.filter((i) => i.activo).length;
  return (
    <div className="max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Verificação dos quartos ({ligados})</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setItem("novo")}><Plus size={15} aria-hidden />Item</button>
      </div>
      <p className="text-sm text-muted">
        Quando marca um quarto como limpo, a limpeza confere estes itens e responde «OK», «Falta» ou «Avariado» a cada um.
        Os problemas aparecem em Verificações e avisam a recepção. Mude a ordem com as setas; para tirar um item, desligue-o.
      </p>
      <Erro texto={a.erro} />
      <ul className="card divide-y divide-line px-2">
        {dados.map((i, n) => (
          <li key={i.id} className="flex items-center gap-1 py-1.5">
            <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left" onClick={() => setItem(i)} aria-label={`Mudar «${i.nome}»`}>
              <span className={`min-w-0 break-words py-1 text-[15px] ${i.activo ? "font-semibold" : "text-muted line-through"}`}>{i.nome}</span>
              {!i.activo && <span className="pill shrink-0">Desligado</span>}
              <Pencil size={14} aria-hidden className="ml-auto shrink-0 text-muted" />
            </button>
            <button type="button" className="btn btn-ghost btn-sm min-h-11 min-w-11 px-0" aria-label={`Subir «${i.nome}»`} disabled={a.ocupado || n === 0} onClick={() => mover(n, n - 1)}><ChevronUp size={16} aria-hidden /></button>
            <button type="button" className="btn btn-ghost btn-sm min-h-11 min-w-11 px-0" aria-label={`Descer «${i.nome}»`} disabled={a.ocupado || n === dados.length - 1} onClick={() => mover(n, n + 1)}><ChevronDown size={16} aria-hidden /></button>
          </li>
        ))}
      </ul>
      <Folha aberta={item !== null} titulo={item === "novo" ? "Novo item" : "Item da verificação"} onFechar={() => setItem(null)}>
        {item !== null && <FormItem item={item === "novo" ? null : item} onFeito={(l) => { setDados(l); setItem(null); }} />}
      </Folha>
    </div>
  );
}

function Equipa({ eu }: { eu: Eu }) {
  const { dados, erro, recarregar, setDados } = useCarga(() => api.equipa(), []);
  const a = useAccao();
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const lista = [...dados].sort((x, y) => ordemNaEquipa(x, eu.casa ?? null) - ordemNaEquipa(y, eu.casa ?? null));
  return (
    <div className="max-w-2xl space-y-3">
      <p className="text-sm text-muted">
        Dê um papel a cada pessoa. A recepção faz reservas, check-in e check-out; a limpeza só vê a lista dos quartos, sem preços nem hóspedes.
        As contas das pessoas criam-se no BOSS{eu.casa && <>, e põem-se em cada estabelecimento em <a className="underline" href={EQUIPA_NO_BOSS}>Configurações › Estabelecimentos</a></>}.
      </p>
      <Erro texto={a.erro} />
      <ul className="card divide-y divide-line px-4">
        {lista.map((p) => (
          <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="min-w-0"><span className="block truncate font-semibold">{p.nome ?? p.email}</span><span className="block truncate text-sm text-muted">{p.email}</span></span>
            {p.gere_empresa ? <span className="pill">Gerente (gere a empresa)</span> : (
              <select className="field w-auto min-w-40" aria-label={`Papel de ${p.nome ?? p.email}`} value={p.papel ?? ""} disabled={a.ocupado}
                onChange={async (e) => { const r = await a.fazer(() => api.equipaDefinir(p.user_id, (e.target.value || null) as Papel | null)); if (r) setDados(r); }}>
                <option value="">Sem acesso</option>
                {(Object.keys(PAPEL) as Papel[]).map((k) => <option key={k} value={k}>{PAPEL[k]}</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Sem internet: o gerente escolhe o aparelho da recepção que pode fazer reservas quando a internet falha (só um, para
 * dois aparelhos não darem o mesmo quarto). Os outros só consultam durante a falha. Escolhe-se com ligação, no próprio
 * aparelho.
 */
function SemInternet() {
  const este = aparelhoId();
  const { dados, erro, recarregar, setDados } = useCarga(() => api.copiaReservas(este, 0), []);
  const [nome, setNome] = useState("Recepção");
  const a = useAccao();
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const ap = dados.aparelho;
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-5">
        <h2 className="font-display text-lg font-bold">Quando a internet falha</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
          <li>A aplicação abre neste aparelho com a última cópia dos dados (o dia, as reservas, o mapa e a limpeza), com o aviso «sem internet».</li>
          <li>A limpeza continua a marcar os quartos e a verificá-los. Tudo segue sozinho quando a ligação voltar.</li>
          <li>As reservas só se fazem num aparelho: o que escolher aqui. Ficam provisórias e o BOSS confirma-as quando a ligação voltar; se o quarto entretanto tiver sido dado, dá outro que o tipo possa usar e avisa no ecrã Hoje.</li>
          <li>O check-in de uma reserva confirmada com quarto atribuído faz-se em qualquer aparelho da recepção, no quarto da reserva. As fichas das chegadas do dia ficam guardadas sozinhas.</li>
          <li>Check-out, caução, contas e facturas precisam de internet.</li>
        </ul>
        <p className="text-sm text-muted">Para a aplicação abrir sem internet, cada aparelho tem de a ter aberto antes com ligação. Instale-a no ecrã inicial e não limpe os dados do navegador enquanto houver coisas por enviar.</p>
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-display text-lg font-bold">Aparelho das reservas sem internet</h2>
        {ap ? (
          <p className="text-[15px]">
            {ap.este ? <><span className="font-semibold">Este aparelho</span> («{ap.nome}»)</> : <>O aparelho <span className="font-semibold">«{ap.nome}»</span></>} faz as reservas quando a internet falha.
          </p>
        ) : (
          <p className="text-[15px]">Ainda nenhum aparelho faz reservas sem internet: sem ligação, ninguém reserva.</p>
        )}
        <Erro texto={a.erro} />
        {!ap?.este && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const r = await a.fazer(() => api.aparelhoReservasDefinir(este, nome));
            if (r) setDados(r);
          }}>
            <div className="min-w-48 flex-1">
              <label className="field-label" htmlFor="ap-nome">Nome deste aparelho</label>
              <input id="ap-nome" className="field" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Recepção · computador" required />
            </div>
            <button type="submit" className="btn btn-primary" disabled={a.ocupado || !nome.trim()}>{ap ? "Passar para este aparelho" : "Usar este aparelho"}</button>
          </form>
        )}
        {ap && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={a.ocupado} onClick={async () => {
            const r = await a.fazer(() => api.aparelhoReservasDefinir(null));
            if (r) setDados(r);
          }}>Deixar de reservar sem internet</button>
        )}
      </section>
    </div>
  );
}

/** O rasto das operações que podem esconder dinheiro (preços abaixo da tabela, cauções devolvidas, anulações…). */
function ParaConferir() {
  const [todas, setTodas] = useState(false);
  const { dados, erro, recarregar, setDados } = useCarga(() => api.ocorrencias(todas), [todas]);
  const [limite, setLimite] = useState<string | null>(null);
  const a = useAccao();
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  const valorLimite = limite ?? String(dados.desconto_max_recepcao).replace(".", ",");
  return (
    <div className="max-w-2xl space-y-5">
      <section className="space-y-2">
        <h2 className="font-display text-lg font-bold">Para conferir ({dados.por_conferir})</h2>
        <p className="text-sm text-muted">
          Tudo o que pode esconder dinheiro fica aqui, com quem fez, quando e quanto: preços combinados abaixo da tabela, cauções
          devolvidas, check-outs a crédito ou antes do previsto, lançamentos anulados, facturas sem internet que não batem com a conta,
          quartos usados sem hóspede e diferenças na caixa. Confira cada um e marque-o. Os mais graves chegam também por aviso no telemóvel.
        </p>
        <div className="flex gap-1.5" role="tablist">
          <button type="button" role="tab" aria-selected={!todas} className={`tab ${!todas ? "tab-on" : ""}`} onClick={() => setTodas(false)}>Por conferir</button>
          <button type="button" role="tab" aria-selected={todas} className={`tab ${todas ? "tab-on" : ""}`} onClick={() => setTodas(true)}>Últimos 30 dias</button>
        </div>
        {dados.lista.length === 0 ? (
          <p className="card p-4 text-sm text-muted">{todas ? "Nada nos últimos 30 dias." : "Nada por conferir. Está tudo em dia."}</p>
        ) : (
          <ListaParaConferir lista={dados.lista} podeConferir onConferida={(o) => setDados({
            ...dados,
            por_conferir: Math.max(0, dados.por_conferir - 1),
            lista: todas ? dados.lista.map((x) => (x.id === o.id ? o : x)) : dados.lista.filter((x) => x.id !== o.id),
          })} />
        )}
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-display text-lg font-bold">Desconto máximo da recepção</h2>
        <p className="text-sm text-muted">
          Até quanto abaixo da tabela a recepção pode pôr o preço combinado de uma reserva. Abaixo disso, só um gerente. Com 0 %, só os
          gerentes combinam preços abaixo da tabela.
        </p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
          e.preventDefault();
          const n = Number(valorLimite.replace(",", "."));
          if (!Number.isFinite(n)) { a.setErro("Indique uma percentagem de 0 a 100."); return; }
          const r = await a.fazer(() => api.descontoMaxGuardar(Math.round(n * 10) / 10));
          if (r) { setDados({ ...dados, desconto_max_recepcao: r.desconto_max_recepcao }); setLimite(null); }
        }}>
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold">Percentagem</span>
            <span className="flex items-center gap-2">
              <input className="field w-28 tabular-nums" inputMode="decimal" value={valorLimite} onChange={(e) => setLimite(e.target.value)} aria-label="Desconto máximo da recepção em percentagem" />
              <span className="text-muted">%</span>
            </span>
          </label>
          <button type="submit" className="btn btn-primary" disabled={a.ocupado || limite === null}>{a.ocupado ? "A guardar…" : "Guardar"}</button>
        </form>
        <Erro texto={a.erro} />
      </section>
    </div>
  );
}

/** Os hóspedes avaliados com «Atenção» ou «Lista negra» em qualquer hotel da empresa. Só o gerente retira. */
function ListaNegra() {
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [retirados, setRetirados] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBusca(texto.trim()), 300); return () => clearTimeout(t); }, [texto]);
  const { dados, erro, recarregar, setDados } = useCarga(() => api.listaNegra(busca || null, retirados), [busca, retirados]);
  const [nova, setNova] = useState(false);
  const [retirar, setRetirar] = useState<AvaliacaoGuardada | null>(null);
  const [motivo, setMotivo] = useState("");
  const a = useAccao();
  return (
    <div className="max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Lista negra{dados ? ` (${dados.filter((x) => !x.retirado_em).length})` : ""}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNova(true)}><Plus size={15} aria-hidden />Registar</button>
      </div>
      <p className="text-sm text-muted">
        Hóspedes avaliados pela recepção ou pelo gerente, em qualquer hotel da empresa. Quando um deles volta, a recepção recebe um aviso
        (pelo número do documento, pelo telefone, pelo email ou pelo nome), mas pode recebê-lo na mesma. Avalia-se na própria reserva.
      </p>
      <div className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input className="field pl-9" placeholder="Procurar por nome, documento, telefone ou email" aria-label="Procurar na lista negra" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={retirados} onChange={(e) => setRetirados(e.target.checked)} />
        Mostrar também as avaliações retiradas
      </label>
      {erro && !dados ? <ErroDeCarga erro={erro} onTentar={recarregar} /> : !dados ? <Carregar /> : dados.length === 0 ? (
        <p className="text-sm text-muted">{busca ? "Ninguém encontrado." : "Ainda não há hóspedes avaliados."}</p>
      ) : (
        <ul className="space-y-2">
          {dados.map((x) => (
            <li key={x.id} className={`card space-y-2 p-4 ${x.retirado_em ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold">{x.nome}</span>
                  <span className="block truncate text-sm text-muted">{[x.documento, x.telefone, x.email].filter(Boolean).join(" · ") || "Sem contactos"}</span>
                </span>
                {x.retirado_em ? <span className="pill shrink-0 bg-divider text-muted">Retirada</span> : <MarcaAlerta nivel={x.nivel} />}
              </div>
              <p className="text-[15px]">{x.nota}</p>
              {x.motivos.length > 0 && <p className="flex flex-wrap gap-1">{x.motivos.map((m) => <span key={m} className="pill">{MOTIVO_ALERTA[m]}</span>)}</p>}
              <p className="text-xs text-muted">
                {x.criado_por ?? "Alguém da equipa"} a {data(x.criado_em.slice(0, 10), true)} · {x.hotel}{x.reserva_numero ? `, reserva n.º ${x.reserva_numero}` : ", registo à mão"}
                {x.retirado_em && ` · retirada${x.retirado_por ? ` por ${x.retirado_por}` : ""} a ${data(x.retirado_em.slice(0, 10), true)}: ${x.retirado_motivo ?? ""}`}
              </p>
              <div className="flex flex-wrap gap-2">
                {x.reserva_id && <Link href={`/reserva?r=${x.reserva_id}`} className="btn btn-ghost btn-sm">Ver a reserva</Link>}
                {!x.retirado_em && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMotivo(""); a.setErro(null); setRetirar(x); }}>Retirar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Folha aberta={nova} titulo="Registar na lista negra" onFechar={() => setNova(false)}>
        {nova && <FormAvaliar reserva={null} onFeito={() => { setNova(false); recarregar(); }} />}
      </Folha>
      <Folha aberta={retirar !== null} titulo="Retirar a avaliação" onFechar={() => setRetirar(null)}>
        {retirar && (
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            const r = await a.fazer(() => api.hospedeAvaliacaoRetirar(retirar.id, motivo));
            if (r) { setRetirar(null); if (retirados || busca) recarregar(); else setDados(r); }
          }}>
            <p className="text-sm text-muted">{retirar.nome} deixa de dar aviso. A avaliação fica guardada, com o motivo, nas retiradas.</p>
            <textarea className="field" rows={2} maxLength={300} placeholder="Porque retira (por exemplo, pagou os danos)" aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
            <Erro texto={a.erro} />
            <button type="submit" className="btn btn-primary w-full" disabled={a.ocupado || motivo.trim().length < 3}>Retirar a avaliação</button>
          </form>
        )}
      </Folha>
    </div>
  );
}

const ABAS = { conferir: "Para conferir", hotel: "Hotel", online: "Reserva online", quartos: "Quartos", precos: "Preços", empresas: "Empresas", verificacao: "Verificação", "lista-negra": "Lista negra", equipa: "Equipa", "sem-internet": "Sem internet" } as const;
type Aba = keyof typeof ABAS;

function Gestao({ eu }: { eu: Eu }) {
  const params = useSearchParams();
  const router = useRouter();
  const aba = ((params.get("aba") as Aba) in ABAS ? params.get("aba") : "quartos") as Aba;
  return (
    <div className="space-y-4">
      <h1 className="h-title">Gestão</h1>
      <div className="flex gap-1.5 overflow-x-auto" role="tablist">
        {(Object.keys(ABAS) as Aba[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} className={`tab ${aba === k ? "tab-on" : ""}`} onClick={() => router.replace(`/gestao?aba=${k}`)}>{ABAS[k]}</button>
        ))}
      </div>
      {aba === "hotel" && (
        <div className="space-y-4">
          {eu.demonstracao && <ReporDemonstracao />}
          <DadosDoHotel key={eu.hotel?.id} eu={eu} />
          <RegraCancelamento />
        </div>
      )}
      {aba === "conferir" && <ParaConferir />}
      {aba === "online" && <ReservaOnline eu={eu} />}
      {aba === "quartos" && <Quartos />}
      {aba === "precos" && <Precos />}
      {aba === "empresas" && <Empresas />}
      {aba === "verificacao" && <Verificacao />}
      {aba === "lista-negra" && <ListaNegra />}
      {aba === "equipa" && <Equipa eu={eu} />}
      {aba === "sem-internet" && <SemInternet />}
    </div>
  );
}

export function PaginaGestao() {
  return <Moldura papeis={["gerente"]}>{(eu) => <Gestao eu={eu} />}</Moldura>;
}
