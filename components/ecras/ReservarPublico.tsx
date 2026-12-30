"use client";
import Image from "next/image";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mail, MapPin, Phone, Users } from "lucide-react";
import { mensagem, publico } from "@/lib/api";
import { data, kz, noites, plural, somaDias } from "@/lib/formato";
import { textoRegra } from "@/lib/cancelamento";
import type { DisponibilidadePublica, HotelPublico, PedidoFeito } from "@/lib/tipos";

/** Dentro do website do hotel (iframe): diz à página de fora a altura, para o formulário não ter barra de deslocar. */
function useAlturaParaFora(codigo: string, ligado: boolean) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ligado || !raiz.current || window.parent === window) return;
    const enviar = () => window.parent.postMessage({ bossHotel: codigo, altura: Math.ceil(document.documentElement.scrollHeight) }, "*");
    const ro = new ResizeObserver(enviar);
    ro.observe(raiz.current);
    enviar();
    return () => ro.disconnect();
  }, [codigo, ligado]);
  return raiz;
}

/** A reserva online do hotel: página própria (link) ou formulário incorporado no website dele (?incorporado=1). */
export function ReservarPublico() {
  const codigo = String(useParams().codigo ?? "");
  const incorporado = useSearchParams().get("incorporado") === "1";
  const raiz = useAlturaParaFora(codigo, incorporado);
  const [hotel, setHotel] = useState<HotelPublico | null | undefined>(undefined);
  const [erroHotel, setErroHotel] = useState<string | null>(null);
  const [entrada, setEntrada] = useState("");
  const [saida, setSaida] = useState("");
  const [adultos, setAdultos] = useState("2");
  const [criancas, setCriancas] = useState("0");
  const [disp, setDisp] = useState<DisponibilidadePublica | null>(null);
  const [tipo, setTipo] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [nota, setNota] = useState("");
  const [armadilha, setArmadilha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<PedidoFeito | null>(null);
  const [regra, setRegra] = useState<string | null>(null);

  useEffect(() => {
    publico.hotel(codigo)
      .then((h) => {
        setHotel(h);
        if (h) { setEntrada(h.hoje); setSaida(somaDias(h.hoje, 1)); }
      })
      .catch((e) => setErroHotel(mensagem(e)));
    // A regra de cancelamento do hotel; sem ela (ou sem a função na base), a página fica como sempre.
    publico.cancelamento(codigo).then((r) => setRegra(textoRegra(r))).catch(() => setRegra(null));
  }, [codigo]);

  const moldura = incorporado ? "p-3" : "mx-auto w-full max-w-xl px-4 py-8";

  if (erroHotel) return <div ref={raiz} className={moldura}><p className="card p-5 text-[15px]">{erroHotel}</p></div>;
  if (hotel === undefined) return <div ref={raiz} className={moldura}><p className="text-sm text-muted" role="status">A carregar…</p></div>;
  if (hotel === null) {
    return (
      <div ref={raiz} className={moldura}>
        <div className="card p-6 text-center">
          <h1 className="h-title">Reserva online indisponível</h1>
          <p className="mt-2 text-[15px] text-muted">Este hotel não está a aceitar reservas online de momento. Contacte-o directamente.</p>
        </div>
      </div>
    );
  }

  if (feito) {
    return (
      <div ref={raiz} className={moldura}>
        <div className="card space-y-3 p-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-success" aria-hidden />
          <h1 className="h-title">Pedido enviado</h1>
          <p className="text-[15px]">
            O seu pedido n.º {feito.numero} no {feito.hotel} foi recebido: {feito.tipo}, de {data(feito.entrada, true)} a {data(feito.saida, true)}
            ({plural(feito.noites, "noite", "noites")}), {kz(feito.total)}.
          </p>
          <p className="text-[15px] text-muted">Ainda não é uma reserva confirmada. O hotel vai verificar a disponibilidade e responde-lhe por email.</p>
        </div>
      </div>
    );
  }

  const datasOk = entrada && saida && saida > entrada;
  const escolhido = disp?.tipos.find((t) => t.id === tipo) ?? null;

  return (
    <div ref={raiz} className={moldura}>
      <div className="space-y-5">
        {!incorporado && (
          <header className="space-y-1">
            <h1 className="font-display text-2xl font-bold">{hotel.nome}</h1>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              {hotel.morada && <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden />{hotel.morada}</span>}
              {hotel.telefone && <a className="inline-flex items-center gap-1 underline" href={`tel:${hotel.telefone}`}><Phone size={14} aria-hidden />{hotel.telefone}</a>}
              {hotel.email && <a className="inline-flex items-center gap-1 underline" href={`mailto:${hotel.email}`}><Mail size={14} aria-hidden />{hotel.email}</a>}
            </p>
            <p className="text-sm text-muted">Check-in a partir das {hotel.hora_entrada} · check-out até às {hotel.hora_saida}</p>
            {regra && <p className="text-sm text-muted">{regra}</p>}
          </header>
        )}

        <form
          className="card space-y-3 p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErro(null);
            setTipo(null);
            setOcupado(true);
            try {
              setDisp(await publico.disponibilidade(codigo, entrada, saida, Number(adultos) || 1, Number(criancas) || 0));
            } catch (err) {
              setErro(mensagem(err));
              setDisp(null);
            } finally {
              setOcupado(false);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <div><label className="field-label" htmlFor="p-entrada">Entrada</label><input id="p-entrada" type="date" className="field" min={hotel.hoje} value={entrada} onChange={(e) => { setEntrada(e.target.value); setDisp(null); if (saida <= e.target.value) setSaida(somaDias(e.target.value, 1)); }} required /></div>
            <div><label className="field-label" htmlFor="p-saida">Saída</label><input id="p-saida" type="date" className="field" min={somaDias(entrada || hotel.hoje, 1)} value={saida} onChange={(e) => { setSaida(e.target.value); setDisp(null); }} required /></div>
            <div><label className="field-label" htmlFor="p-adultos">Adultos</label><input id="p-adultos" type="number" min={1} max={20} className="field" value={adultos} onChange={(e) => { setAdultos(e.target.value); setDisp(null); }} required /></div>
            <div><label className="field-label" htmlFor="p-criancas">Crianças</label><input id="p-criancas" type="number" min={0} max={20} className="field" value={criancas} onChange={(e) => { setCriancas(e.target.value); setDisp(null); }} /></div>
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={ocupado || !datasOk}>
            {ocupado && !disp ? "A procurar…" : datasOk ? `Ver quartos para ${plural(noites(entrada, saida), "noite", "noites")}` : "Ver quartos"}
          </button>
        </form>

        {!disp && hotel.tipos.length > 0 && (
          <ul className="space-y-2">
            {hotel.tipos.map((t) => (
              <li key={t.id} className="card flex gap-3 overflow-hidden">
                {t.foto && <Image src={t.foto} alt="" width={160} height={120} className="h-auto w-28 shrink-0 object-cover" unoptimized />}
                <div className={`min-w-0 py-3 pr-3 ${t.foto ? "" : "pl-3.5"}`}>
                  <p className="font-semibold">{t.nome}</p>
                  {t.descricao && <p className="line-clamp-2 text-sm text-muted">{t.descricao}</p>}
                  <p className="mt-1 text-sm"><Users size={13} className="inline" aria-hidden /> até {t.capacidade} · desde {kz(t.preco_noite)} a noite</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {disp && (
          <fieldset className="space-y-2">
            <legend className="field-label">Escolha o quarto</legend>
            {disp.tipos.map((t) => (
              <button key={t.id} type="button" disabled={!t.disponivel} aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}
                className={`card flex w-full items-center justify-between gap-3 p-3.5 text-left disabled:opacity-50 ${tipo === t.id ? "border-strong ring-2 ring-strong" : ""}`}>
                <span><span className="block font-semibold">{t.nome}</span><span className="block text-sm text-muted">{!t.cabe ? `Leva até ${t.capacidade} pessoas` : t.disponivel ? (t.varios_precos ? `média de ${kz(t.preco_noite)} a noite` : `${kz(t.preco_noite)} a noite`) : "Sem quartos livres nessas datas"}</span></span>
                {t.disponivel && <span className="shrink-0 whitespace-nowrap font-display font-bold tabular-nums">{kz(t.total)}</span>}
              </button>
            ))}
          </fieldset>
        )}

        {escolhido && (
          <form
            className="card space-y-3 p-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (armadilha) return; // campo escondido: só robôs o preenchem
              setErro(null);
              setOcupado(true);
              try {
                setFeito(await publico.reservar({ codigo, tipo_id: escolhido.id, entrada, saida, adultos: Number(adultos) || 1, criancas: Number(criancas) || 0, nome, telefone, email, nota }));
              } catch (err) {
                setErro(mensagem(err));
              } finally {
                setOcupado(false);
              }
            }}
          >
            <p className="text-[15px]"><strong>{escolhido.nome}</strong> · {data(entrada, true)} a {data(saida, true)} · <strong>{kz(escolhido.total)}</strong> (IVA incluído)</p>
            <div><label className="field-label" htmlFor="p-nome">Nome completo</label><input id="p-nome" className="field" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required /></div>
            <div><label className="field-label" htmlFor="p-tel">Telefone</label><input id="p-tel" type="tel" inputMode="tel" autoComplete="tel" className="field" placeholder="923 000 000" value={telefone} onChange={(e) => setTelefone(e.target.value)} maxLength={40} required /></div>
            <div><label className="field-label" htmlFor="p-email">Email</label><input id="p-email" type="email" autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required /><p className="hint">É para aqui que enviamos a confirmação.</p></div>
            <div><label className="field-label" htmlFor="p-nota">Pedido especial (opcional)</label><textarea id="p-nota" className="field" rows={2} maxLength={600} value={nota} onChange={(e) => setNota(e.target.value)} /></div>
            <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden"><label>Não preencher <input tabIndex={-1} autoComplete="off" value={armadilha} onChange={(e) => setArmadilha(e.target.value)} /></label></div>
            {erro && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">{erro}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={ocupado}>{ocupado ? "A enviar…" : "Pedir a reserva"}</button>
            <p className="text-xs text-muted">O pedido fica por confirmar pelo hotel. Não paga nada agora.</p>
            {regra && <p className="text-xs text-muted">{regra}</p>}
          </form>
        )}
        {erro && !escolhido && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger" role="alert">{erro}</p>}

        <p className="flex items-center justify-center gap-2 text-xs text-muted">
          <Image src="/boss.png" alt="" width={32} height={32} className="h-4 w-4 rounded" /> Reservas pelo BOSS Hotel
        </p>
      </div>
    </div>
  );
}
