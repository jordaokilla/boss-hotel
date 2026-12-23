# Provas: tarifas por época e preço combinado (Dezembro de 2026)

Provas da migração `20270601090000_hotel_tarifas_epoca.sql` (repositório appbossao) num Postgres local, sem tocar em
nenhuma base do Supabase. Usa a réplica da auditoria (`../auditoria/00_base_local.sql`) e a migração anterior.

- `01_extra.sql`: tabelas e colunas que a migração lê, o gatilho de preço de antes (cópia da produção) e substitutos
  das funções públicas.
- `05_dados_antes.sql`: um hotel com dois tipos e uma reserva feita antes da migração.
- `10_provas.sql` (42): reservas antigas, épocas (quem pode, cruzamentos, preços), preço noite a noite, preço fixado
  na altura da reserva, alterar datas e tipo, preço combinado, check-out antecipado e estadia prolongada, página
  pública, emails e cópia sem internet.
- `20_semente_navegador.sql` e `provas_navegador.mjs` (12): Gestão › Preços, nova reserva com época e preço combinado,
  a reserva e a alteração, e a página pública, com as funções a correr na base local.

```
M=<appbossao>/supabase/migrations
createdb t && psql -d t -f ../auditoria/00_base_local.sql -f $M/20270530090000_hotel_alterar_repor_fecho.sql \
  -f 01_extra.sql -f 05_dados_antes.sql -f $M/20270601090000_hotel_tarifas_epoca.sql -f 10_provas.sql
createdb ui2 && psql -d ui2 -f ../auditoria/00_base_local.sql -f $M/20270530090000_hotel_alterar_repor_fecho.sql \
  -f 01_extra.sql -f 05_dados_antes.sql -f $M/20270601090000_hotel_tarifas_epoca.sql -f 20_semente_navegador.sql
npm run build && npx next start -p 3100 &  node base-de-testes/tarifas/provas_navegador.mjs /tmp/capturas
```
