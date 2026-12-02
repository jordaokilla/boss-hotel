"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { PROGRESSIER } from "@/lib/config";

/**
 * O script do Progressier (notificações e «instalar a aplicação») é só para a equipa: na reserva online, aberta pelos
 * clientes ou dentro do website do hotel, não aparece nada do Progressier.
 */
export function ProgressierScript() {
  const caminho = usePathname();
  if (!PROGRESSIER || caminho.startsWith("/reservar")) return null;
  return <Script src={PROGRESSIER.script} strategy="afterInteractive" />;
}
