# Provas: lista negra de hóspedes (Dezembro de 2026)

Provas da migração `20270761090000_hotel_lista_negra.sql` (repositório appbossao).

- Base: `supabase/tests/hotel/20_provas_lista_negra.sql` no appbossao (corre com `./correr.sh`, num Postgres local com as
  migrações verdadeiras): avaliar, reconhecer pelo documento, telefone, email ou nome, quem pode, retirar, outros hotéis
  da empresa e outras empresas.
- Navegador: `semente.sql` (uma empresa nova, «Hotel Kianda», com 4 chegadas hoje e 3 avaliações) e
  `provas_navegador.mjs` (18): Hoje, a reserva (aviso forte e só pelo nome), o check-in com o BI, a nova reserva, avaliar
  e Gestão › Lista negra (registar à mão e retirar). Os pedidos do ecrã correm as funções verdadeiras na base local.

```
(cd <appbossao>/supabase/tests/hotel && ./correr.sh)          # monta provas_hotel
createdb ui_lista -T provas_hotel
PGOPTIONS="-c t.hoje=$(TZ=Africa/Luanda date +%F)" psql -d ui_lista -f base-de-testes/lista-negra/semente.sql
npm run build && npx next start -p 3100 &  node base-de-testes/lista-negra/provas_navegador.mjs /tmp/capturas
```
