import { Suspense } from "react";
import { PaginaFecho } from "@/components/ecras/Fecho";

export const metadata = { title: "Fecho do dia" };

export default function Page() {
  return (
    <Suspense>
      <PaginaFecho />
    </Suspense>
  );
}
