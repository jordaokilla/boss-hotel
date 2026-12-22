# Provas: sem internet em cima dos quartos partilhados

Provas de `hotel.reserva_sem_rede` e `hotel.copia_reservas` (migração `20270430090000_hotel_sem_rede.sql` do appbossao)
depois de `20270428090000_hotel_quartos_partilhados.sql`, num Postgres local, sem tocar na base de testes do Supabase.
Usa a réplica mínima de `../../quartos-partilhados/`. `hotel.reserva_guardar` é simulada: confere com `hotel._conferir`
(a versão dos quartos partilhados) e grava; a regra do quarto (`01_regra_do_quarto.sql`) dá o erro 23P01 de sempre.

```
Q=base-de-testes/quartos-partilhados; S=base-de-testes/sem-rede/quartos-partilhados; M=<appbossao>/supabase/migrations
createdb t && psql -d t -v ON_ERROR_STOP=1 -f $S/00_apoio.sql -f $Q/00_base_local.sql -f $Q/01_regra_do_quarto.sql \
  -f $M/20270428090000_hotel_quartos_partilhados.sql -f $S/01_reserva_guardar_simulada.sql \
  -c "set check_function_bodies = off" -f $M/20270430090000_hotel_sem_rede.sql -f $S/10_provas.sql
```

Resultado a 22/12/2026: 13 certas; as 38 provas dos quartos partilhados continuam certas com esta migração carregada.
