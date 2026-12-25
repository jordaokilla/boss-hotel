// As contas do aparelho (lib/contingenciaContas.ts) contra a base local de ./repor.sh: para cada estadia em casa, as
// linhas que o aparelho monta para N noites têm de ser as de hotel._linhas (descrição, quantidade, preço, total).
// Corre com: SEM_PROVAS=1 ./repor.sh <appbossao> && node --experimental-strip-types contas.test.mjs
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { linhasDaEstadia, totaisDe, ivaDe, textoDoHash, problemaDoNif } from "../../lib/contingenciaContas.ts";

const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda" }).format(new Date());
const sql = (q) => execFileSync("psql", ["-h", "/tmp", "-p", "5499", "-U", "postgres", "-d", "ct", "-At", "-c", q], {
  encoding: "utf8", env: { ...process.env, PGOPTIONS: `-c t.hoje=${hoje} -c t.papel=recepcao -c t.hotel=00000000-0000-0000-0000-000000000001` },
}).trim();
let ok = 0;
const prova = (nome, f) => { f(); ok++; console.log("ok", nome); };

const estadias = JSON.parse(sql(`select jsonb_agg(hotel._contingencia_estadia(r)) from hotel.reservas r where r.estado = 'em_casa'`));
for (const e of estadias) {
  for (const n of [1, 2, 3, 5, 9]) {
    const boss = JSON.parse(sql(`select hotel._linhas(r, ${n}) from hotel.reservas r where r.id = '${e.reserva_id}'`));
    const aqui = linhasDaEstadia(e, n);
    prova(`reserva ${e.numero}, ${n} noites: mesmas linhas que hotel._linhas`, () => {
      assert.deepEqual(aqui.map((l) => [l.nome, l.quantidade, l.preco, Math.round((l.subtotal + l.iva) * 100) / 100]),
        boss.map((l) => [l.descricao, Number(l.quantidade), Number(l.preco), Number(l.total)]));
    });
  }
}
prova("IVA por excesso como hotel._iva", () => {
  for (const [b, t] of [[1000, 14], [333.33, 14], [0.07, 14], [87719.3, 14], [12.5, 7]]) {
    assert.equal(ivaDe(b, t), Number(sql(`select hotel._iva(${b}, ${t})`)));
  }
});
prova("texto do hash como public.generate_invoice_hash", () => {
  assert.equal(textoDoHash("2026-12-25", "FR X/1", 1000, null), "2026-12-25;FR X/1;1000.00;0");
});
prova("regime sem IVA: 0 %, mesmo total, linhas válidas para a base", () => {
  const e = { ...estadias[0], taxa: 14, noites: [{ de: "2026-12-01", noites: 7, preco: 1000, liquido: 877.19, epoca: null }], extras: [] };
  const l = linhasDaEstadia(e, 7, "M10");
  const normal = totaisDe(linhasDaEstadia(e, 7));
  assert.equal(totaisDe(l).total, normal.total);
  for (const x of l) {
    assert.equal(x.taxa, 0); assert.equal(x.iva, 0);
    assert.ok(Math.abs(x.subtotal - Math.round(x.quantidade * x.preco * 100) / 100) <= 0.01);
  }
});
prova("NIF: as regras do cliente novo", () => {
  assert.equal(problemaDoNif("", ""), null);
  assert.match(problemaDoNif("999999999", "X"), /consumidor final/);
  assert.match(problemaDoNif("123", "Ana"), /não parece válido/);
  assert.equal(problemaDoNif("004512345LA049", "Ana Lopes"), null);
});
console.log(`${ok} provas ok`);
