# Provas: correcções da auditoria (Dezembro de 2026)

Provas da migração `20270530090000_hotel_alterar_repor_fecho.sql` (repositório appbossao) num Postgres local, sem
tocar em nenhuma base do Supabase.

- `00_base_local.sql`: réplica mínima do esquema `hotel` (colunas lidas da produção; `_livres`, `_conferir`, `_caucoes`,
  `_dinheiro` copiadas da produção; `_exige` lê `t.papel` e `t.hotel`, `_hoje` lê `t.hoje`).
- `10_provas.sql`: fecho do dia (as chegadas de hoje ficam), repor a reserva e a disponibilidade sem a própria reserva (25).
- `20_semente_navegador.sql` e `provas_navegador.mjs`: alterar a reserva, repor e fecho do dia no navegador (8).

```
createdb t && psql -d t -f 00_base_local.sql -f <appbossao>/supabase/migrations/20270530090000_hotel_alterar_repor_fecho.sql -f 10_provas.sql
createdb ui && psql -d ui -f 00_base_local.sql -f <migração> -f 20_semente_navegador.sql
npm run build && npx next start -p 3100 &  node base-de-testes/auditoria/provas_navegador.mjs /tmp/capturas
```
