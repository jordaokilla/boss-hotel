import { Suspense } from "react";
import { PaginaHoje } from "@/components/ecras/Hoje";

export const metadata = { title: "Hoje" };

export default function Page() {
  return (
    <Suspense>
      <PaginaHoje />
    </Suspense>
  );
}
