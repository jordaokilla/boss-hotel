import { Suspense } from "react";
import { ReservarPublico } from "@/components/ecras/ReservarPublico";

export const metadata = { title: "Reservar" };

export default function Page() {
  return (
    <Suspense>
      <ReservarPublico />
    </Suspense>
  );
}
