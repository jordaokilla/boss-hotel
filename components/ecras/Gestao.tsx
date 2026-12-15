"use client";
import { useSearchParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, ExternalLink, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { enderecoPublico } from "@/lib/config";
import { EQUIPA_NO_BOSS, ordemNaEquipa } from "@/lib/casas";
import { PAPEL, kz } from "@/lib/formato";
import { useSessao } from "@/lib/sessao";
import type { Eu, Papel, ProdutoBoss, Quarto, TipoQuarto } from "@/lib/tipos";
import { Carregar, Moldura } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { Erro, ErroDeCarga, LimpezaPill, useAccao, useCarga } from "@/components/comum";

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

/** A opção «Permitir aluguer por horas» (desligada por omissão). Os preços por hora ficam em cada tipo de quarto. */
function AluguerHoras({ eu }: { eu: Eu }) {
  const { recarregar } = useSessao();
  const a = useAccao();
  const ligado = !!eu.hotel?.aluguer_horas;
  return (
    <div className="card max-w-xl space-y-3 p-5">
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={ligado} disabled={a.ocupado}
          onChange={async (e) => { const v = e.target.checked; if (await a.fazer(() => api.definicoesGuardar({ aluguer_horas: v }))) await recarregar(); }} />
        <span>
          <span className="font-semibold">Permitir aluguer por horas</span>
          <span className="block text-sm text-muted">
            A recepção passa a poder alugar um quarto livre por algumas horas, em Hoje e no Mapa. A recepção e quem gere recebem um aviso
            10 minutos antes do fim, na hora e 10 minutos depois, se o quarto ainda estiver ocupado. O hóspede nunca recebe mensagens.
          </span>
        </span>
      </label>
      {ligado && <p className="text-sm">Ponha o preço por hora em cada tipo de quarto, em <a className="font-semibold underline" href="/gestao?aba=quartos">Quartos</a>. Um tipo sem preço por hora não se aluga por horas.</p>}
      <Erro texto={a.erro} />
    </div>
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

function FormTipo({ tipo, onFeito, porHoras }: { tipo: TipoQuarto | null; onFeito: (l: TipoQuarto[]) => void; porHoras: boolean }) {
  const produtos = useCarga(() => api.produtosBoss(), []);
  const [f, setF] = useState({ nome: tipo?.nome ?? "", descricao: tipo?.descricao ?? "", capacidade: String(tipo?.capacidade ?? 2), product: tipo?.product_id ?? "", visivel_online: tipo?.visivel_online ?? true, activo: tipo?.activo ?? true, preco_hora: tipo?.preco_hora != null ? String(tipo.preco_hora) : "", horas_minimas: String(tipo?.horas_minimas ?? 1) });
  const a = useAccao();
  const lista: ProdutoBoss[] = produtos.dados ?? [];
  const guardar = async () => {
    let r = await api.tipoGuardar({ id: tipo?.id ?? null, product: f.product, nome: f.nome, descricao: f.descricao, capacidade: Number(f.capacidade), visivel_online: f.visivel_online, activo: f.activo });
    const id = tipo?.id ?? r.find((t) => t.nome.toLowerCase() === f.nome.trim().toLowerCase())?.id;
    const preco = f.preco_hora.trim() === "" ? null : Number(f.preco_hora.replace(",", "."));
    const mudouHoras = preco !== (tipo?.preco_hora ?? null) || Number(f.horas_minimas) !== (tipo?.horas_minimas ?? 1);
    if (porHoras && id && mudouHoras) r = await api.tipoHoras(id, preco, Number(f.horas_minimas) || 1);
    return r;
  };
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await a.fazer(guardar); if (r) onFeito(r); }}>
      <div><label className="field-label" htmlFor="t-nome">Nome</label><input id="t-nome" className="field" placeholder="Duplo, Suite, Twin…" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={80} required /></div>
      <div>
        <label className="field-label" htmlFor="t-prod">Preço da noite (produto do BOSS)</label>
        <select id="t-prod" className="field" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })} required>
          <option value="">Escolher…</option>
          {lista.map((p) => <option key={p.product_id} value={p.product_id}>{p.nome} · {kz(p.preco)}</option>)}
        </select>
        <p className="hint">O preço, o IVA e a isenção são os do produto. Crie um produto (serviço) por tipo de quarto no BOSS, em Produtos.</p>
      </div>
      {porHoras && (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="font-semibold">Aluguer por horas</p>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="field-label" htmlFor="t-hora">Preço por hora (com IVA)</label><input id="t-hora" inputMode="decimal" className="field" placeholder="Vazio: não se aluga" value={f.preco_hora} onChange={(e) => setF({ ...f, preco_hora: e.target.value })} /></div>
            <div><label className="field-label" htmlFor="t-min">Mínimo de horas</label><input id="t-min" type="number" min={1} max={12} className="field" value={f.horas_minimas} onChange={(e) => setF({ ...f, horas_minimas: e.target.value })} /></div>
          </div>
          <p className="hint">O IVA e a isenção são os do produto da noite. Deixe o preço vazio para este tipo não se alugar por horas.</p>
        </div>
      )}
      <div><label className="field-label" htmlFor="t-cap">Pessoas no máximo</label><input id="t-cap" type="number" min={1} max={20} className="field" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} required /></div>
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
  const [f, setF] = useState({ tipo: quarto?.tipo_id ?? tipos.find((t) => t.activo)?.id ?? "", nome: quarto?.nome ?? "", piso: quarto?.piso ?? "", nota: quarto?.nota ?? "", activo: quarto?.activo ?? true, de: "101", ate: "110" });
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
          {tipos.filter((t) => t.activo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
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

function Quartos({ porHoras }: { porHoras: boolean }) {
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
                  <span><span className="block font-semibold">{t.nome}{!t.activo && " (desligado)"}</span><span className="text-sm text-muted">{t.quartos} quartos · até {t.capacidade} pessoas{!t.visivel_online && " · não aparece online"}</span></span>
                  <span className="text-right tabular-nums">
                    <span className="block">{kz(t.preco_noite)}</span>
                    {porHoras && <span className="block text-sm text-muted">{t.preco_hora != null ? `${kz(t.preco_hora)}/hora` : "sem preço por hora"}</span>}
                  </span>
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
        {tipo !== null && <FormTipo tipo={tipo === "novo" ? null : tipo} porHoras={porHoras} onFeito={(l) => { tipos.setDados(l); setTipo(null); }} />}
      </Folha>
      <Folha aberta={quarto !== null} titulo={quarto === "novo" ? "Novos quartos" : `Quarto ${quarto?.nome ?? ""}`} onFechar={() => setQuarto(null)}>
        {quarto !== null && <FormQuarto quarto={quarto === "novo" ? null : quarto} tipos={tipos.dados} onFeito={(l) => { quartos.setDados(l); tipos.recarregar(); setQuarto(null); }} />}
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

const ABAS = { hotel: "Hotel", online: "Reserva online", quartos: "Quartos", equipa: "Equipa" } as const;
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
          <AluguerHoras eu={eu} />
        </div>
      )}
      {aba === "online" && <ReservaOnline eu={eu} />}
      {aba === "quartos" && <Quartos porHoras={!!eu.hotel?.aluguer_horas} />}
      {aba === "equipa" && <Equipa eu={eu} />}
    </div>
  );
}

export function PaginaGestao() {
  return <Moldura papeis={["gerente"]}>{(eu) => <Gestao eu={eu} />}</Moldura>;
}
