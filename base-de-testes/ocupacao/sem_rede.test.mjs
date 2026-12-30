// O preço da «Nova reserva» sem internet (disponibilidadeLocal, com a cópia do aparelho) tem de ser o de
// hotel.disponibilidade, para cada número de pessoas, com e sem época. Base local de appbossao/supabase/tests/hotel/correr.sh.
// Corre com: node --experimental-strip-types base-de-testes/ocupacao/sem_rede.test.mjs
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { pessoasDaCopia, precosDaCopia } from "../../lib/precoOcupacao.ts";

const sql = (q) => execFileSync("psql", ["-h", "/tmp", "-p", "5499", "-U", "postgres", "-d", "provas_hotel", "-At", "-c", q], {
  encoding: "utf8",
  env: { ...process.env, PGOPTIONS: "-c t.hoje=2027-07-01 -c t.uid=00000000-0000-0000-0000-0000000002f2 -c t.gere=00000000-0000-0000-0000-0000000002f2" },
}).trim();
const copia = JSON.parse(sql("select hotel.copia_reservas(null, 120)"));
let ok = 0;
for (const contam of [false, true]) {
  sql(`update hotel.definicoes set criancas_contam = ${contam} where id = '00000000-0000-0000-0000-000000000201'`);
  const c = { ...copia, criancas_contam: contam };
  for (const [de, ate] of [["2027-07-10", "2027-07-12"], ["2027-07-30", "2027-08-03"], ["2027-08-10", "2027-08-12"]]) {
    for (const [ad, cr] of [[1, 0], [2, 0], [3, 0], [1, 1], [2, 1], [4, 0]]) {
      const boss = JSON.parse(sql(`select hotel.disponibilidade('${de}', '${ate}', null, ${ad}, ${cr})`));
      const noites = []; for (let d = new Date(de + "T00:00:00Z"); d < new Date(ate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) noites.push(d.toISOString().slice(0, 10));
      const aqui = c.tipos.map((t) => { const { porNoite, precos } = precosDaCopia(c, t, noites, pessoasDaCopia(c, ad, cr)); return { tipo_id: t.tipo_id, precos, preco_noite: porNoite[0].preco, total: porNoite.reduce((s, x) => s + x.preco, 0) }; });
      for (const b of boss) {
        const l = aqui.find((x) => x.tipo_id === b.tipo_id);
        if (!l) continue;
        const nome = `${b.nome}, ${de} a ${ate}, ${ad} adultos e ${cr} crianças${contam ? " (contam)" : ""}`;
        assert.equal(l.total, Number(b.total), `${nome}: total`);
        assert.equal(l.preco_noite, Number(b.preco_noite), `${nome}: preço da 1.ª noite`);
        assert.deepEqual(l.precos.map((p) => [p.noites, p.preco, p.pessoas ?? null]),
                         b.precos.map((p) => [p.noites, Number(p.preco), p.pessoas ?? null]), `${nome}: troços`);
        ok++;
      }
    }
  }
}
sql("update hotel.definicoes set criancas_contam = false where id = '00000000-0000-0000-0000-000000000201'");
console.log(`${ok} provas ok`);
