import { Suspense } from "react";
import { PaginaReserva } from "@/components/ecras/Reserva";

export const metadata = { title: "Reserva" };

export default function Page() {
  return (
    <Suspense>
      <PaginaReserva />
    </Suspense>
  );
}
