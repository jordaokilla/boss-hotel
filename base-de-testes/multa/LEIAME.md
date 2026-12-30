# Provas: multa por cancelamento tardio (Dezembro de 2026)

Migração `20270760090000_hotel_multa_cancelamento.sql` do appbossao. As provas da base estão lá
(`supabase/tests/hotel/20_provas_multa.sql`, corridas por `correr.sh`, com e sem a correcção contra fraudes,
`FRAUDES=<ficheiro>` e `FRAUDES_DEPOIS=1`). Aqui fica a prova no navegador (18), com as funções a correr na base local:

- Gestão › Hotel › Cancelamentos: ler, mudar e gravar a regra (prazos e partes à escolha ou escritos à mão).
- Folha «Cancelar a reserva»: fora do prazo (recepção e gerente), multa da caução toda, dispensar a multa, dentro do
  prazo; o cartão «Reserva cancelada» com a factura da multa e o que devolver.
- Página pública: a frase da regra.

```
PGHOST=/tmp PGPORT=5499 PGUSER=postgres ./repor.sh <appbossao>
npm run build && npx next start -p 3100 &
PSQL="psql -h /tmp -p 5499 -U postgres -d provas_hotel" node base-de-testes/multa/provas_navegador.mjs /tmp/capturas-multa
```
