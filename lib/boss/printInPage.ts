// CÓPIA de appbossao (src/lib/printInPage.ts, commit 61a0896). Não alterar aqui: mudar no BOSS e copiar de novo.
/**
 * Android (Chrome e os terminais POS com impressora térmica): `print()` de uma moldura imprime a página inteira e não
 * a moldura. Saía o ecrã (o diálogo da venda e o aviso do momento) em vez do talão.
 */
export function printsWholePage(): boolean {
  try {
    return /Android/i.test(navigator.userAgent);
  } catch {
    return false;
  }
}

const PAGE_PRINT_ID = "boss-print-receipt";

/**
 * Imprime o talão na própria página: o HTML do talão vai para um bloco isolado (shadow DOM, sem os estilos da app) que
 * só aparece na impressão; tudo o resto da página fica escondido no papel. Serve onde só se imprime a página inteira.
 */
export async function printHtmlInPage(html: string) {
  document.getElementById(PAGE_PRINT_ID)?.remove();
  document.getElementById(`${PAGE_PRINT_ID}-style`)?.remove();

  const parsed = new DOMParser().parseFromString(html, "text/html");
  const css = [...parsed.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
  const pageRule = css.match(/@page\s*\{[^}]*\}/)?.[0] ?? "";
  // O talão é um documento próprio: as regras de html/body passam a ser do bloco que o contém.
  const scoped = css
    .replace(/@page\s*\{[^}]*\}/g, "")
    .replace(/html\s*,\s*body\s*\{/g, ".talao {")
    .replace(/(^|[\s}])body\s*\{/g, "$1.talao {");

  const style = document.createElement("style");
  style.id = `${PAGE_PRINT_ID}-style`;
  style.textContent = `
#${PAGE_PRINT_ID} { display: none; }
@media print {
  ${pageRule}
  html, html > body, html > body[data-scroll-locked] {
    margin: 0 !important; padding: 0 !important; background: #fff !important;
    height: auto !important; min-height: 0 !important; overflow: visible !important;
  }
  html > body > *:not(#${PAGE_PRINT_ID}) { display: none !important; }
  html > body > #${PAGE_PRINT_ID} { display: block !important; }
}`;
  document.head.appendChild(style);

  const host = document.createElement("div");
  host.id = PAGE_PRINT_ID;
  host.setAttribute("aria-hidden", "true");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>:host { color: #000; background: #fff; } ${scoped}</style><div class="talao">${parsed.body.innerHTML}</div>`;
  document.body.appendChild(host);

  await Promise.all([...root.querySelectorAll("img")].map((img) => (img.complete ? null : img.decode().catch(() => null))));
  // Não se retira no afterprint: no Android ele chega antes de a impressora pedir as páginas. Fica escondido no ecrã
  // e sai na impressão seguinte ou daqui a 10 minutos.
  setTimeout(() => {
    host.remove();
    style.remove();
  }, 10 * 60 * 1000);
  window.print();
}
