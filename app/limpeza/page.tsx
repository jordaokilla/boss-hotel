import { Suspense } from "react";
import { PaginaLimpeza } from "@/components/ecras/Limpeza";

export const metadata = { title: "Limpeza" };

export default function Page() {
  return (
    <Suspense>
      <PaginaLimpeza />
    </Suspense>
  );
}
