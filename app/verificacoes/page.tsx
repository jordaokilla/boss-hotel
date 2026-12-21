import { Suspense } from "react";
import { PaginaVerificacoes } from "@/components/ecras/Verificacoes";

export const metadata = { title: "Verificação dos quartos" };

export default function Page() {
  return (
    <Suspense>
      <PaginaVerificacoes />
    </Suspense>
  );
}
