"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, eFalhaDeRede, mensagem } from "./api";
import { ouvirLigacao } from "./sem-rede/ligacao";
import { euGuardado, facturasPorEnviar, limparSemRede, prepararSemRede, quantasPorEnviar } from "./semRede";
import { supabase } from "./supabase";
import { BASE_DE_TESTES } from "./config";
import { porta } from "./segundoFactor";
import type { Eu } from "./tipos";

type Estado =
  | { fase: "a_carregar" }
  | { fase: "sem_sessao" }
  | { fase: "erro"; erro: string }
  /** A conta tem segundo factor: falta o código (aplicação autenticadora ou SMS). */
  | { fase: "codigo"; userId: string; factorId?: string; smsPhone?: string }
  /** A conta é obrigada a ter segundo factor e ainda não o activou (faz-se em app.boss.ao). */
  | { fase: "activar_factor" }
  /** semRede: a ficha é a última guardada no aparelho (a aplicação abriu sem internet). */
  | { fase: "pronto"; eu: Eu; semRede?: boolean };

interface Sessao {
  estado: Estado;
  recarregar: () => Promise<void>;
  sair: () => Promise<void>;
}

const Ctx = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: React.ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ fase: "a_carregar" });

  const recarregar = useCallback(async () => {
    const { data } = await supabase().auth.getSession();
    if (!data.session) {
      // Sem internet, uma sessão expirada não se renova: abre com a última ficha guardada, se for da mesma pessoa.
      const eu = utilizadorGuardado();
      if (eu && typeof navigator !== "undefined" && !navigator.onLine) {
        prepararSemRede(eu);
        return setEstado({ fase: "pronto", eu, semRede: true });
      }
      return setEstado({ fase: "sem_sessao" });
    }
    try {
      // A base de testes não tem o segundo factor do BOSS; em produção falha fechada.
      if (!BASE_DE_TESTES) {
        const p = await porta(data.session.user.id);
        if (p.tipo === "codigo") return setEstado({ fase: "codigo", userId: data.session.user.id, factorId: p.factorId, smsPhone: p.smsPhone });
        if (p.tipo === "activar") return setEstado({ fase: "activar_factor" });
      }
      const eu = await api.eu();
      if (eu) prepararSemRede(eu);
      setEstado(eu ? { fase: "pronto", eu } : { fase: "sem_sessao" });
    } catch (err) {
      // Sem internet: a última ficha desta pessoa guardada no aparelho (só depois de ter entrado com o segundo factor).
      const guardado = eFalhaDeRede(err) ? euGuardado(data.session.user.id) : null;
      if (guardado) {
        prepararSemRede(guardado);
        return setEstado({ fase: "pronto", eu: guardado, semRede: true });
      }
      setEstado({ fase: "erro", erro: mensagem(err) });
    }
  }, []);

  useEffect(() => {
    const primeiro = setTimeout(recarregar, 0);
    const { data } = supabase().auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT") setTimeout(recarregar, 0);
    });
    return () => {
      clearTimeout(primeiro);
      data.subscription.unsubscribe();
    };
  }, [recarregar]);

  // Abriu sem internet: quando a ligação voltar, confirma a sessão e a ficha no servidor.
  const semRede = estado.fase === "pronto" && estado.semRede;
  useEffect(() => {
    if (!semRede) return;
    return ouvirLigacao((ligado) => { if (ligado) void recarregar(); });
  }, [semRede, recarregar]);

  const sair = useCallback(async () => {
    // Uma factura emitida sem internet já está nas mãos do hóspede: tem de chegar ao BOSS antes de se sair da conta.
    const facturas = facturasPorEnviar().length;
    if (facturas > 0) {
      window.alert(`Há ${facturas === 1 ? "1 factura emitida sem internet que ainda não chegou" : `${facturas} facturas emitidas sem internet que ainda não chegaram`} ao BOSS. Não saia da conta neste aparelho: espere pela ligação.`);
      return;
    }
    const n = quantasPorEnviar();
    if (n > 0 && !window.confirm(`Há ${n === 1 ? "1 acção feita sem internet que ainda não chegou" : `${n} acções feitas sem internet que ainda não chegaram`} ao BOSS. Se sair agora, perdem-se. Sair mesmo assim?`)) return;
    await limparSemRede();
    await supabase().auth.signOut();
    setEstado({ fase: "sem_sessao" });
  }, []);

  return <Ctx.Provider value={{ estado, recarregar, sair }}>{children}</Ctx.Provider>;
}

/** O utilizador da sessão guardada no aparelho (sem a validar), para abrir sem internet. */
function utilizadorGuardado(): Eu | null {
  try {
    const s = JSON.parse(localStorage.getItem("boss-hotel") ?? "null") as { user?: { id?: string } } | null;
    return s?.user?.id ? euGuardado(s.user.id) : null;
  } catch {
    return null;
  }
}

export function useSessao(): Sessao {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSessao fora do SessaoProvider");
  return v;
}
