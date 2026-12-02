"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSessao } from "@/lib/sessao";
import { Carregar, inicioDe } from "@/components/Moldura";
import { precisaEscolherCasa } from "@/lib/casas";

/** A raiz leva cada pessoa ao seu ecrã: painel do dia, limpeza, configuração ou login. */
export function Inicio() {
  const { estado } = useSessao();
  const router = useRouter();
  const destino =
    estado.fase === "sem_sessao" ? "/entrar"
    // Com estabelecimentos e nenhum escolhido, o ecrã do dia pergunta primeiro em que casa a pessoa está.
    : estado.fase === "pronto" ? (estado.eu.activo && estado.eu.papel ? inicioDe(estado.eu) : estado.eu.gere_empresa && !precisaEscolherCasa(estado.eu) ? "/configurar" : "/hoje")
    : estado.fase === "erro" ? "/hoje"
    : null;
  useEffect(() => {
    if (destino) router.replace(destino);
  }, [destino, router]);
  return <Carregar />;
}
