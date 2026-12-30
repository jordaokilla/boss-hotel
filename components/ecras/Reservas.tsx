"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CloudOff, Mail, Phone, Plus, Search } from "lucide-react";
import { api, eFalhaDeRede } from "@/lib/api";
import { CHAVES, aparelhoId, disponibilidadeLocal, reservarSemRede, reservasPorEnviar, type ArgsReserva } from "@/lib/semRede";
import { useFila, useLigacao } from "@/lib/sem-rede/react";
import type { Accao } from "@/lib/sem-rede/fila";
import { ORIGEM, data, hora, hojeEmLuanda, kz, noites, plural, somaDias } from "@/lib/formato";
import type { Cliente, Disponibilidade, Hospede, NivelAlerta, Origem, Reserva } from "@/lib/tipos";
import { AvisoCredito, EscolherCliente, comEstaEstadia, comoCliente, useCreditoEmpresa } from "@/components/Empresa";
import { Carregar, Moldura } from "@/components/Moldura";
import { Folha } from "@/components/Folha";
import { AvisoCopia, Erro, ErroDeCarga, Escolha, EstadoReservaPill, useAccao, useCarga } from "@/components/comum";
import { CampoPrecoCombinado, ResumoPrecos, lerKz } from "@/components/Precos";
import { AvisoHospede, MarcaAlerta, useAlertas, useAlertasReservas } from "@/components/AlertaHospede";

export function LinhaReserva({ r, alerta }: { r: Reserva; alerta?: NivelAlerta | null }) {
  return (
    <Link href={`/reserva?r=${r.id}`} className="card flex items-center justify-between gap-3 p-3.5 hover:border-muted">
      <span className="min-w-0">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-[15px] font-semibold">{r.hospede.nome}</span>
          <MarcaAlerta nivel={alerta} />
        </span>
        <span className="block truncate text-sm text-muted">
          n.º {r.numero} · {data(r.entrada)} a {data(r.saida)} · {r.tipo}{r.quarto ? ` · quarto ${r.quarto}` : ""}
        </span>
      </span>
      <EstadoReservaPill estado={r.estado} />
    </Link>
  );
}

/** Uma reserva provisória (feita sem internet, ainda por enviar). */
function LinhaProvisoria({ a }: { a: Accao<ArgsReserva> }) {
  const { p, resumo } = a.args;
  return (
    <div className="card flex items-center justify-between gap-3 border-dashed p-3.5">
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold">{resumo.hospede}</span>
        <span className="block truncate text-sm text-muted">
          {data(p.entrada)} a {data(p.saida)} · {resumo.tipo}{resumo.quarto ? ` · quarto ${resumo.quarto}` : ""} · feita às {hora(a.feita_em)}
        </span>
      </span>
      <span className="pill shrink-0 bg-divider text-muted">Provisória</span>
    </div>
  );
}

/** Nova reserva: datas e pessoas → tipo de quarto livre (e o quarto, se já se souber) → hóspede. */
export function NovaReserva({ inicial, onFeita, onGuardada }: {
  inicial: { tipo?: string; quarto?: string; entrada?: string };
  onFeita: (r: Reserva) => void;
  /** Sem internet: a reserva ficou provisória, guardada neste aparelho. */
  onGuardada?: (a: Accao<ArgsReserva>) => void;
}) {
  const hoje = hojeEmLuanda();
  const ligado = useLigacao();
  const fila = useFila();
  // A cópia para reservar sem internet (com ligação, actualiza-se ao abrir).
  const copia = useCarga(() => api.copiaReservas(aparelhoId()), [], CHAVES.copiaReservas);
  const semRede = !ligado;
  const podeSemRede = !!copia.dados?.aparelho?.este;
  const [entrada, setEntrada] = useState(inicial.entrada ?? hoje);
  const [saida, setSaida] = useState(somaDias(inicial.entrada ?? hoje, 1));
  const [adultos, setAdultos] = useState("2");
  const [criancas, setCriancas] = useState("0");
  const [tipo, setTipo] = useState<string | null>(inicial.tipo ?? null);
  const [quarto, setQuarto] = useState<string | null>(inicial.quarto ?? null);
  const [disp, setDisp] = useState<Disponibilidade[] | null>(null);
  const [erroDisp, setErroDisp] = useState<string | null>(null);
  const [procura, setProcura] = useState("");
  const [encontrados, setEncontrados] = useState<Hospede[]>([]);
  const [hospede, setHospede] = useState<Hospede | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [origem, setOrigem] = useState<Origem>("balcao");
  const [nota, setNota] = useState("");
  const [combinado, setCombinado] = useState("");
  // A empresa que paga: escolhida à mão (de = null) ou trazida pelo hóspede escolhido (de = id dele). A trazida por um
  // hóspede deixa de valer quando se muda de hóspede, para a reserva de outra pessoa não ir para a empresa errada.
  const [escolha, setEscolha] = useState<{ cliente: Cliente | null; de: string | null }>({ cliente: null, de: null });
  const empresa = escolha.de === null || escolha.de === hospede?.id ? escolha.cliente : null;
  const [semEmpresa, setSemEmpresa] = useState<{ reserva: Reserva; erro: string } | null>(null);
  const { ocupado, erro, fazer } = useAccao();

  // O hóspede que já ficou em nome de uma empresa traz essa empresa (pode tirar-se). Uma escolhida à mão fica.
  useEffect(() => {
    if (!hospede || semRede) return;
    let vivo = true;
    const de = hospede.id;
    api.hospedeEmpresa(de).then((e) => {
      if (vivo && e) setEscolha((a) => (a.cliente && a.de === null ? a : { cliente: comoCliente(e), de }));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [hospede, semRede]);
  const creditoEmpresa = useCreditoEmpresa(semRede ? null : empresa?.id ?? null);

  const datasOk = entrada && saida && saida > entrada;
  useEffect(() => {
    if (!datasOk || semRede) return;
    let vivo = true;
    // O preço depende das pessoas (preço por ocupação): espera um instante enquanto se escreve.
    const t = setTimeout(() => api.disponibilidade(entrada, saida, null, { adultos: Number(adultos) || 1, criancas: Number(criancas) || 0 })
      .then((d) => { if (vivo) { setDisp(d); setErroDisp(null); } })
      .catch((e) => { if (vivo && !eFalhaDeRede(e)) setErroDisp(e.message); }), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [entrada, saida, datasOk, semRede, adultos, criancas]);

  // Sem internet, o que está livre calcula-se no aparelho, com a cópia e as reservas provisórias por enviar.
  const provisorias = reservasPorEnviar(fila);
  const dispLocal = semRede && datasOk && copia.dados ? disponibilidadeLocal(copia.dados, entrada, saida, provisorias, Number(adultos) || 1, Number(criancas) || 0) : null;
  const dispVista = semRede ? dispLocal : disp;

  useEffect(() => {
    if (procura.trim().length < 2 || semRede) return;
    let vivo = true;
    const t = setTimeout(() => api.hospedes(procura).then((h) => vivo && setEncontrados(h)).catch(() => {}), 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [procura, semRede]);

  // Lista negra: avisa enquanto se escolhe ou escreve o hóspede (só com internet).
  const alertas = useAlertas(semRede ? null : hospede ? { hospede_id: hospede.id } : { nome, telefone, email });

  const escolhido = dispVista?.find((d) => d.tipo_id === tipo) ?? null;
  const pessoas = (Number(adultos) || 0) + (Number(criancas) || 0);
  // O preço combinado vale para todas as noites; sem ele, o total é o da tabela (com as épocas).
  const precoCombinado = semRede ? null : lerKz(combinado);
  const combinadoInvalido = !semRede && combinado.trim() !== "" && precoCombinado === null;
  const total = escolhido ? (precoCombinado !== null ? precoCombinado * escolhido.noites : escolhido.total) : 0;

  if (semRede && !podeSemRede) {
    return (
      <div className="space-y-3" role="status">
        <p className="flex items-center gap-2 font-semibold"><CloudOff size={18} aria-hidden />Sem internet</p>
        <p className="text-[15px] text-muted">
          {!copia.dados
            ? "Este aparelho ainda não tem a cópia dos quartos e das reservas. Sem internet, as reservas só se fazem no aparelho que o gerente escolheu."
            : copia.dados.aparelho
              ? `Sem internet, as reservas só se fazem no aparelho «${copia.dados.aparelho.nome}», para dois aparelhos não darem o mesmo quarto. Este aparelho só consulta até a ligação voltar.`
              : "Nenhum aparelho foi escolhido para fazer reservas sem internet. O gerente escolhe-o em Gestão › Sem internet, com ligação."}
        </p>
      </div>
    );
  }

  if (semEmpresa) {
    return (
      <div className="space-y-3" role="alert">
        <p className="rounded-xl bg-danger-soft px-4 py-3 text-[15px] text-danger">
          <span className="font-semibold">A reserva n.º {semEmpresa.reserva.numero} foi feita, mas a empresa {empresa?.nome ?? ""} não ficou nela.</span>{" "}
          {semEmpresa.erro} Abra a reserva e ponha a empresa em «Em nome de uma empresa».
        </p>
        <button type="button" className="btn btn-primary w-full" onClick={() => onFeita(semEmpresa.reserva)}>Abrir a reserva</button>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!tipo) return;
        const p = {
          tipo_id: tipo, quarto_id: quarto, entrada, saida, adultos: Number(adultos) || 1, criancas: Number(criancas) || 0,
          hospede_id: hospede?.id ?? null, nome, telefone, email, origem, nota: nota || null,
          ...(precoCombinado !== null ? { preco_combinado: precoCombinado } : {}),
        };
        if (semRede) {
          // Provisória: fica neste aparelho e o BOSS confirma-a quando a ligação voltar.
          const r = await fazer(() => reservarSemRede({ p, resumo: {
            hospede: hospede?.nome ?? nome.trim(), tipo: escolhido?.nome ?? "", total,
            quarto: escolhido?.quartos_livres.find((q) => q.id === quarto)?.nome ?? null,
          } }));
          if (!r) return;
          if (r.reserva) onFeita(r.reserva);
          else onGuardada?.(r.accao);
          return;
        }
        let falhou: string | null = null;
        const r = await fazer(async () => {
          const feita = await api.reservaGuardar(p);
          // A empresa que paga fica na reserva logo a seguir (e o hóspede ligado a ela). Se falhar, a reserva já está
          // feita: diz-se claramente que a empresa não ficou, para a recepção a pôr na reserva.
          if (empresa) await api.reservaEmpresaDefinir(feita.id, empresa.id).catch((e: unknown) => { falhou = e instanceof Error ? e.message : String(e); });
          return feita;
        });
        if (r && falhou) setSemEmpresa({ reserva: r, erro: falhou });
        else if (r) onFeita(r);
      }}
    >
      {semRede && (
        <p className="flex items-start gap-2 rounded-xl border border-line bg-divider px-3.5 py-2.5 text-sm" role="status">
          <CloudOff size={16} aria-hidden className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Sem internet: a reserva fica provisória.</span>{" "}
            Os quartos livres vêm da cópia {copia.copiaEm ? `das ${hora(new Date(copia.copiaEm).toISOString())}` : "guardada"}. Quando a ligação voltar, o BOSS confirma-a; se o quarto entretanto tiver sido dado, escolhe outro que o tipo possa usar e avisa.
          </span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-label" htmlFor="n-entrada">Entrada</label>
          <input id="n-entrada" type="date" className="field" min={hoje} value={entrada} onChange={(e) => { setEntrada(e.target.value); if (saida <= e.target.value) setSaida(somaDias(e.target.value, 1)); }} required />
        </div>
        <div>
          <label className="field-label" htmlFor="n-saida">Saída</label>
          <input id="n-saida" type="date" className="field" min={somaDias(entrada || hoje, 1)} value={saida} onChange={(e) => setSaida(e.target.value)} required />
        </div>
        <div>
          <label className="field-label" htmlFor="n-adultos">Adultos</label>
          <input id="n-adultos" type="number" className="field" min={1} max={20} value={adultos} onChange={(e) => setAdultos(e.target.value)} required />
        </div>
        <div>
          <label className="field-label" htmlFor="n-criancas">Crianças</label>
          <input id="n-criancas" type="number" className="field" min={0} max={20} value={criancas} onChange={(e) => setCriancas(e.target.value)} />
        </div>
      </div>
      {datasOk && <p className="text-sm text-muted">{plural(noites(entrada, saida), "noite", "noites")}</p>}

      <fieldset className="space-y-2">
        <legend className="field-label">Tipo de quarto</legend>
        {erroDisp && !semRede && <Erro texto={erroDisp} />}
        {!dispVista ? <p className="text-sm text-muted">A ver o que está livre…</p> : dispVista.length === 0 ? (
          <p className="text-sm text-muted">Ainda não há tipos de quarto. Crie-os em Gestão.</p>
        ) : dispVista.map((d) => {
          const cabe = pessoas <= d.capacidade;
          const pode = d.livres > 0 && cabe;
          return (
            <button
              key={d.tipo_id}
              type="button"
              disabled={!pode}
              aria-pressed={tipo === d.tipo_id}
              onClick={() => { setTipo(d.tipo_id); if (!d.quartos_livres.some((q) => q.id === quarto)) setQuarto(null); }}
              className={`card flex w-full items-center justify-between gap-3 p-3 text-left disabled:opacity-50 ${tipo === d.tipo_id ? "border-strong ring-2 ring-strong" : ""}`}
            >
              <span>
                <span className="block font-semibold">{d.nome}</span>
                <span className="block text-sm text-muted">
                  {!cabe ? `Leva até ${d.capacidade} pessoas` : d.livres > 0 ? `${plural(d.livres, "livre", "livres")} · ${(d.precos?.length ?? 0) > 1 ? "preço por época" : `${kz(d.preco_noite)} a noite`}${d.precos?.some((p) => p.pessoas) ? ` para ${plural(d.precos.find((p) => p.pessoas)!.pessoas!, "pessoa", "pessoas")}` : ""}` : "Cheio nessas noites"}
                </span>
                {pode && d.precos && d.precos.length > 1 && <ResumoPrecos precos={d.precos} />}
              </span>
              {pode && <span className="shrink-0 whitespace-nowrap font-display font-bold tabular-nums">{kz(d.tipo_id === tipo && precoCombinado !== null ? total : d.total)}</span>}
            </button>
          );
        })}
      </fieldset>

      {escolhido && escolhido.quartos_livres.length > 0 && (
        <div>
          <label className="field-label" htmlFor="n-quarto">Quarto</label>
          <select id="n-quarto" className="field" value={quarto ?? ""} onChange={(e) => setQuarto(e.target.value || null)}>
            <option value="">Escolher depois (até ao check-in)</option>
            {escolhido.quartos_livres.map((q) => <option key={q.id} value={q.id}>Quarto {q.nome}{q.piso ? ` · piso ${q.piso}` : ""}</option>)}
          </select>
        </div>
      )}

      {escolhido && !semRede && <CampoPrecoCombinado id="n-combinado" valor={combinado} onMudar={setCombinado} tabela={escolhido.preco_noite} />}

      <fieldset className="space-y-2">
        <legend className="field-label">Hóspede</legend>
        {hospede ? (
          <div className="card flex items-center justify-between gap-3 p-3">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{hospede.nome}</span>
              <span className="block truncate text-sm text-muted">{[hospede.telefone, hospede.email].filter(Boolean).join(" · ")}</span>
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHospede(null)}>Mudar</button>
          </div>
        ) : (
          <>
            {semRede ? <p className="text-xs text-muted">Sem internet não se procuram hóspedes: escreva os dados (com o mesmo nome e contacto, o BOSS junta-o ao hóspede que já existir). O telefone ou o email é obrigatório.</p> : (
            <div className="relative">
              <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input className="field pl-9" placeholder="Procurar hóspede (nome, telefone, documento)" aria-label="Procurar hóspede" value={procura} onChange={(e) => setProcura(e.target.value)} />
            </div>
            )}
            {!semRede && procura.trim().length >= 2 && encontrados.length > 0 && (
              <ul className="space-y-1">
                {encontrados.map((h) => (
                  <li key={h.id}>
                    <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-divider" onClick={() => { setHospede(h); setProcura(""); setEncontrados([]); }}>
                      <span className="font-semibold">{h.nome}</span> <span className="text-sm text-muted">{h.telefone ?? h.email ?? ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!semRede && <p className="text-xs text-muted">Ou escreva os dados de um hóspede novo:</p>}
            <input className="field" placeholder="Nome completo" aria-label="Nome do hóspede" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
            <div className="grid grid-cols-2 gap-2">
              <input className="field" type="tel" inputMode="tel" placeholder="Telefone" aria-label="Telefone" value={telefone} onChange={(e) => setTelefone(e.target.value)} maxLength={40} />
              <input className="field" type="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </>
        )}
      </fieldset>
      <AvisoHospede alertas={alertas} />

      {semRede && empresa && (
        <p className="rounded-xl border border-line bg-divider px-3.5 py-2.5 text-sm" role="status">
          Sem internet, a empresa {empresa.nome} não fica nesta reserva. Quando a ligação voltar, ponha-a na reserva, em «Em nome de uma empresa».
        </p>
      )}
      {!semRede && (
        <div className="space-y-2">
          <span className="field-label">Em nome de uma empresa (opcional)</span>
          <EscolherCliente valor={empresa} onMudar={(e) => setEscolha({ cliente: e, de: null })} empresa comNif />
          {creditoEmpresa && <AvisoCredito c={comEstaEstadia(creditoEmpresa, total)} comEsta={total > 0} />}
        </div>
      )}

      <div>
        <span className="field-label">Como reservou</span>
        <Escolha nome="Como reservou" valor={origem} onMudar={setOrigem} opcoes={(["balcao", "telefone", "email"] as Origem[]).map((o) => ({ v: o, nome: ORIGEM[o] }))} />
      </div>
      <div>
        <label className="field-label" htmlFor="n-nota">Nota (opcional)</label>
        <textarea id="n-nota" className="field" rows={2} maxLength={600} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Chega tarde, cama extra, aniversário…" />
      </div>
      <Erro texto={erro} />
      <button type="submit" className="btn btn-primary w-full" disabled={ocupado || !tipo || !datasOk || combinadoInvalido || (!hospede && !nome.trim()) || (semRede && !telefone.trim() && !email.trim())}>
        {ocupado ? "A reservar…" : semRede ? (escolhido ? `Guardar reserva provisória · ${kz(total)}` : "Guardar reserva provisória") : escolhido ? `Reservar · ${kz(total)}` : "Reservar"}
      </button>
    </form>
  );
}

function PedidosOnline() {
  const { dados, erro, recarregar } = useCarga(() => api.pedidosOnline(), []);
  const niveis = useAlertasReservas((dados ?? []).map((r) => r.id));
  const [recusar, setRecusar] = useState<Reserva | null>(null);
  const [motivo, setMotivo] = useState("");
  const accao = useAccao();
  if (erro && !dados) return <ErroDeCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregar />;
  if (dados.length === 0) return <p className="text-sm text-muted">Não há pedidos online por responder.</p>;
  return (
    <>
      <Erro texto={accao.erro} />
      <ul className="space-y-3">
        {dados.map((r) => (
          <li key={r.id} className="card space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><span className="truncate text-[15px] font-semibold">{r.hospede.nome}</span><MarcaAlerta nivel={niveis[r.id]} /></p>
                <p className="text-sm text-muted">n.º {r.numero} · pedido a {data(r.criado_em.slice(0, 10))}</p>
                {niveis[r.id] && <Link href={`/reserva?r=${r.id}`} className="text-sm font-semibold underline">Ver o aviso antes de confirmar</Link>}
              </div>
              <span className="font-display font-bold tabular-nums">{kz(r.total)}</span>
            </div>
            <p className="text-sm">
              {data(r.entrada, true)} a {data(r.saida, true)} · {plural(r.noites, "noite", "noites")} · {r.tipo} · {plural(r.adultos, "adulto", "adultos")}{r.criancas > 0 && ` e ${plural(r.criancas, "criança", "crianças")}`}
            </p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {r.hospede.telefone && <a className="inline-flex items-center gap-1 font-semibold underline" href={`tel:${r.hospede.telefone}`}><Phone size={14} aria-hidden />{r.hospede.telefone}</a>}
              {r.hospede.email && <a className="inline-flex items-center gap-1 font-semibold underline" href={`mailto:${r.hospede.email}`}><Mail size={14} aria-hidden />{r.hospede.email}</a>}
            </p>
            {r.nota && <p className="rounded-lg bg-divider px-3 py-2 text-sm">«{r.nota}»</p>}
            <p className={`text-sm font-semibold ${(r.livres ?? 0) > 0 ? "text-success" : "text-danger"}`}>
              {(r.livres ?? 0) > 0 ? `Há ${plural(r.livres ?? 0, "quarto livre", "quartos livres")} deste tipo nessas noites.` : "Já não há quartos deste tipo livres nessas noites."}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-ghost" disabled={accao.ocupado} onClick={() => { setRecusar(r); setMotivo(""); }}>Recusar</button>
              <button type="button" className="btn btn-primary" disabled={accao.ocupado || (r.livres ?? 0) <= 0} onClick={async () => { if (await accao.fazer(() => api.reservaConfirmar(r.id))) recarregar(); }}>
                Confirmar
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Ao confirmar ou recusar, o hóspede recebe um email.</p>
      <Folha aberta={!!recusar} titulo="Recusar o pedido" onFechar={() => setRecusar(null)}>
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (recusar && await accao.fazer(() => api.reservaRecusar(recusar.id, motivo))) { setRecusar(null); recarregar(); } }}>
          <p className="text-sm text-muted">O motivo vai no email ao hóspede (por exemplo, «não temos quartos nessas datas»).</p>
          <textarea className="field" rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" />
          <Erro texto={accao.erro} />
          <button type="submit" className="btn btn-danger w-full" disabled={accao.ocupado}>Recusar o pedido</button>
        </form>
      </Folha>
    </>
  );
}

function Lista() {
  const hoje = hojeEmLuanda();
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  useEffect(() => { const t = setTimeout(() => setBusca(texto.trim()), 300); return () => clearTimeout(t); }, [texto]);
  const { dados, erro, recarregar, copiaEm } = useCarga(
    () => busca ? api.reservas(somaDias(hoje, -365), somaDias(hoje, 365), null, busca) : api.reservas(hoje, somaDias(hoje, 60), ["confirmada", "em_casa"]),
    [busca, hoje],
    busca ? null : CHAVES.reservas,
  );
  const provisorias = reservasPorEnviar(useFila());
  const niveis = useAlertasReservas((dados ?? []).map((r) => r.id));
  return (
    <div className="space-y-3">
      {provisorias.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold"><CloudOff size={18} aria-hidden />Provisórias, por enviar ({provisorias.length})</h2>
          <p className="text-sm text-muted">Feitas sem internet neste aparelho. O BOSS confirma-as quando a ligação voltar.</p>
          <ul className="space-y-2">
            {provisorias.map((a) => <li key={a.id}><LinhaProvisoria a={a} /></li>)}
          </ul>
        </section>
      )}
      <AvisoCopia em={copiaEm} />
      <div className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input className="field pl-9" placeholder="Procurar por nome, telefone ou número" aria-label="Procurar reserva" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      {!busca && <p className="text-sm text-muted">Reservas confirmadas e hóspedes em casa, nos próximos 60 dias.</p>}
      {erro && !dados ? <ErroDeCarga erro={erro} onTentar={recarregar} /> : !dados ? <Carregar /> : dados.length === 0 ? (
        <p className="text-sm text-muted">{busca ? "Nenhuma reserva encontrada." : "Não há reservas nos próximos 60 dias."}</p>
      ) : (
        <ul className="space-y-2">{dados.map((r) => <li key={r.id}><LinhaReserva r={r} alerta={niveis[r.id]} /></li>)}</ul>
      )}
    </div>
  );
}

/**
 * Muda só o endereço desta mesma página (abrir ou fechar a folha da nova reserva). Com o histórico do navegador, e não
 * com o router, porque o router iria buscar a página ao servidor e, sem internet, acabaria por recarregá-la inteira.
 */
function mesmaPagina(url: string) {
  // A folha também se fecha quando a página muda (por exemplo para a reserva acabada de fazer): nesse momento o endereço
  // já é o da página nova e não pode voltar a ser /reservas, senão a reserva abria sem o seu número.
  if (window.location.pathname !== new URL(url, window.location.href).pathname) return;
  window.history.replaceState(null, "", url);
}

function Reservas() {
  const params = useSearchParams();
  const router = useRouter();
  const [aba, setAba] = useState<"lista" | "online">(params.get("aba") === "online" ? "online" : "lista");
  const nova = params.get("nova") === "1";
  const [guardada, setGuardada] = useState<Accao<ArgsReserva> | null>(null);
  const inicial = { tipo: params.get("tipo") ?? undefined, quarto: params.get("quarto") ?? undefined, entrada: params.get("entrada") ?? undefined };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h-title">Reservas</h1>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => mesmaPagina("/reservas?nova=1")}><Plus size={15} aria-hidden />Nova reserva</button>
      </div>
      <div className="flex gap-1.5" role="tablist">
        <button type="button" role="tab" aria-selected={aba === "lista"} className={`tab ${aba === "lista" ? "tab-on" : ""}`} onClick={() => setAba("lista")}>Reservas</button>
        <button type="button" role="tab" aria-selected={aba === "online"} className={`tab ${aba === "online" ? "tab-on" : ""}`} onClick={() => setAba("online")}>Pedidos online</button>
      </div>
      {aba === "lista" ? <Lista /> : <PedidosOnline />}
      <Folha aberta={nova} titulo={guardada ? "Reserva provisória guardada" : "Nova reserva"} onFechar={() => { setGuardada(null); mesmaPagina("/reservas"); }}>
        {guardada ? (
          <div className="space-y-4" role="status">
            <p className="text-[15px]">
              A reserva de <span className="font-semibold">{guardada.args.resumo.hospede}</span>, de {data(guardada.args.p.entrada)} a {data(guardada.args.p.saida)}
              {guardada.args.resumo.quarto ? `, no quarto ${guardada.args.resumo.quarto}` : `, ${guardada.args.resumo.tipo}`}, ficou guardada neste aparelho.
            </p>
            <p className="text-sm text-muted">
              Quando a internet voltar, segue sozinha para o BOSS. Se o quarto já tiver sido dado entretanto, o BOSS escolhe outro que o tipo possa usar; se não houver lugar, avisa para contactar o hóspede. Não feche a sessão nem limpe os dados do navegador até ela seguir.
            </p>
            <button type="button" className="btn btn-primary w-full" onClick={() => { setGuardada(null); mesmaPagina("/reservas"); }}>Feito</button>
          </div>
        ) : (
          <NovaReserva key={params.toString()} inicial={inicial} onFeita={(r) => router.replace(`/reserva?r=${r.id}`)} onGuardada={setGuardada} />
        )}
      </Folha>
    </div>
  );
}

export function PaginaReservas() {
  return <Moldura papeis={["gerente", "recepcao"]}>{() => <Reservas />}</Moldura>;
}
