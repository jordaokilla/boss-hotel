# Provas: tipos que usam os quartos de outro

Provas da migração `20270428090000_hotel_quartos_partilhados.sql` (repositório appbossao) num Postgres local, sem
tocar na base de testes do Supabase (que tem o aluguer por horas e o modo sem internet ainda por publicar, com outras
versões das mesmas funções).

- `00_base_local.sql`: réplica mínima do esquema `hotel` da produção (tabelas e funções de apoio simuladas:
  `_exige` lê o papel e o hotel de `t.papel` e `t.hotel`, `_hoje` de `t.hoje`).
- `01_regra_do_quarto.sql`: a regra de sempre que nunca deixa o mesmo quarto em duas reservas nas mesmas noites.
- `10_provas.sql`: as provas da base (38).
- `20_semente_navegador.sql` e `provas_navegador.mjs`: um hotel como o Pedras Negras para a prova no navegador; cada
  chamada da aplicação corre as funções verdadeiras nesse Postgres.

```
createdb t && psql -d t -f 00_base_local.sql -f 01_regra_do_quarto.sql \
  -f <appbossao>/supabase/migrations/20270428090000_hotel_quartos_partilhados.sql -f 10_provas.sql
```
