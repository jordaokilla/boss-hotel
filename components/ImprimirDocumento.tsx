"use client";
import { useState } from "react";
import { Printer } from "lucide-react";
import { TAMANHOS, guardarTamanho, imprimirDocumento, tamanhoGuardado, type Tamanho } from "@/lib/imprimir";
import { mensagem } from "@/lib/api";
import { Erro, Escolha } from "@/components/comum";

const OPCOES = TAMANHOS.map((t) => ({ v: t.valor, nome: t.nome }));

/**
 * Escolha do papel (A4, o normal no hotel, ou talão de 80/58 mm) e o botão que imprime. O tamanho escolhido fica
 * guardado neste aparelho para a próxima vez.
 */
export function ImprimirDocumento({ invoiceId, texto = "Imprimir", semRede = false, botao = "btn btn-strong w-full" }: {
  invoiceId: string;
  texto?: string;
  semRede?: boolean;
  botao?: string;
}) {
  const [tamanho, setTamanho] = useState<Tamanho>(() => tamanhoGuardado());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div>
        <span className="field-label">Tamanho do papel</span>
        <Escolha nome="Tamanho do papel" valor={tamanho} opcoes={OPCOES} onMudar={(t) => { setTamanho(t); guardarTamanho(t); }} />
      </div>
      <button
        type="button"
        className={botao}
        disabled={ocupado || semRede}
        onClick={async () => {
          setOcupado(true);
          setErro(null);
          try {
            await imprimirDocumento(invoiceId, tamanho);
          } catch (err) {
            setErro(mensagem(err));
          } finally {
            setOcupado(false);
          }
        }}
      >
        <Printer size={18} aria-hidden />
        {ocupado ? (tamanho === "a4" ? "A preparar a factura…" : "A preparar o talão…") : texto}
      </button>
      {semRede && <p className="text-sm text-muted">Imprimir precisa de internet.</p>}
      <Erro texto={erro} />
    </div>
  );
}
