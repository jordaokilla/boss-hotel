# Provas do pequeno-almoço (lado do hotel)

As funções correm num Postgres local com as migrações verdadeiras do appbossao; não toca em nenhuma base do Supabase.

```sh
# 1. no appbossao: montar a base «provas_hotel» (migrações do hotel, incluindo 20270800090000_hotel_pequeno_almoco.sql)
(cd <appbossao>/supabase/tests/hotel && ./correr.sh)
# 2. copiar e semear
dropdb --if-exists ui_pa && createdb ui_pa -T provas_hotel
PGOPTIONS="-c t.hoje=$(TZ=Africa/Luanda date +%F)" psql -q -d ui_pa -f base-de-testes/pequeno-almoco/semente.sql
# 3. ecrã e provas
npm run build && npx next start -p 3100 &
node base-de-testes/pequeno-almoco/provas_navegador.mjs /tmp/pa-hotel
```
