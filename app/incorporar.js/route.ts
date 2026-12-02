// Código que o website do hotel inclui para mostrar o formulário de reservas:
//   <div data-boss-hotel="baia-azul"></div>
//   <script src="https://hotel.boss.ao/incorporar.js" async></script>
// Põe em cada <div> uma moldura com a página de reservas do hotel e acerta-lhe a altura ao conteúdo.
const SCRIPT = `(function () {
  var s = document.currentScript;
  var origem = s ? new URL(s.src).origin : "https://hotel.boss.ao";
  function montar() {
    var caixas = document.querySelectorAll("[data-boss-hotel]:not([data-boss-hotel-pronto])");
    for (var i = 0; i < caixas.length; i++) {
      var caixa = caixas[i];
      var codigo = caixa.getAttribute("data-boss-hotel");
      if (!codigo) continue;
      caixa.setAttribute("data-boss-hotel-pronto", "1");
      var f = document.createElement("iframe");
      f.src = origem + "/reservar/" + encodeURIComponent(codigo) + "?incorporado=1";
      f.title = "Reservas";
      f.loading = "lazy";
      f.style.cssText = "width:100%;min-height:560px;border:0;display:block;background:transparent";
      f.setAttribute("data-boss-hotel-codigo", codigo);
      caixa.appendChild(f);
    }
  }
  window.addEventListener("message", function (e) {
    if (e.origin !== origem || !e.data || typeof e.data.altura !== "number") return;
    var fs = document.querySelectorAll("iframe[data-boss-hotel-codigo]");
    for (var i = 0; i < fs.length; i++) {
      if (fs[i].contentWindow === e.source) fs[i].style.height = Math.max(400, e.data.altura + 4) + "px";
    }
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar); else montar();
})();
`;

export function GET() {
  return new Response(SCRIPT, {
    headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
