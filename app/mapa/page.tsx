import { Suspense } from "react";
import { PaginaMapa } from "@/components/ecras/Mapa";

export const metadata = { title: "Mapa de quartos" };

export default function Page() {
  return (
    <Suspense>
      <PaginaMapa />
    </Suspense>
  );
}
