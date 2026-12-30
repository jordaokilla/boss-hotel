#!/bin/sh
# Base local «fr» (Postgres em /tmp, porta 5499) com a base das provas da contingência, as peças da produção que faltam
# e a migração 20270702090000_hotel_cortar_fraudes.sql; depois corre as provas. Uso: ./repor.sh <appbossao>
set -e
cd "$(dirname "$0")"
A="$(cd "$1" && pwd)"
P="psql -h /tmp -p 5499 -U postgres -q -v ON_ERROR_STOP=1"
(cd ../contingencia && SEM_PROVAS=1 ./repor.sh "$A")
$P -c "drop database if exists fr" -c "create database fr template ct" >/dev/null 2>&1
$P -d fr -f 01_extra.sql -f "$A/supabase/migrations/20270702090000_hotel_cortar_fraudes.sql" >/dev/null 2>/tmp/fr_erros.txt || { grep -v NOTICE /tmp/fr_erros.txt; exit 1; }
[ -n "$SEM_PROVAS" ] && exit 0
$P -d fr -f 10_provas.sql -f 12_provas_auditoria.sql 2>&1 | grep -v -E "^(NOTICE|DO)" | sed 's/^psql:[^ ]* //'
# As provas da contingência continuam a passar com checkout_contingencia envolvida (numa base nova).
$P -c "drop database if exists fr2" -c "create database fr2 template ct" >/dev/null 2>&1
$P -d fr2 -f 01_extra.sql -f "$A/supabase/migrations/20270702090000_hotel_cortar_fraudes.sql" >/dev/null 2>&1
$P -d fr2 -f ../contingencia/10_provas.sql 2>&1 | grep -E "FALHOU|provas| de " | sed 's/^/contingência: /'
psql -h /tmp -p 5499 -U postgres -d fr2 -At -c "select 'contingência: ' || count(*) || ' facturas sem internet ficaram para o gerente conferir' from hotel.ocorrencias where tipo = 'sem_internet'"
# Pela ordem da produção: a multa por cancelamento (20270760, já publicada) antes desta migração; provas das duas juntas.
$P -c "drop database if exists fm" -c "create database fm template ct" >/dev/null 2>&1
$P -d fm -f 01_extra.sql -f "$A/supabase/migrations/20270760090000_hotel_multa_cancelamento.sql" \
   -f "$A/supabase/migrations/20270702090000_hotel_cortar_fraudes.sql" >/dev/null 2>&1
psql -h /tmp -p 5499 -U postgres -q -d fm -f 10_provas.sql -f 12_provas_auditoria.sql -f 11_provas_com_multa.sql 2>&1 | grep -E "FALHOU| de [0-9]+$" | tail -1 | sed 's/^/com a multa: /'
# Check-out sem internet com menos noites do que as previstas: fica para conferir, em nome de quem emitiu no aparelho.
psql -h /tmp -p 5499 -U postgres -d fr2 -At -c "select 'contingência: ' || count(*) || ' saídas antecipadas sem internet para conferir, ' || count(*) filter (where feito_por = '00000000-0000-0000-0000-0000000000f2') || ' em nome de quem emitiu' from hotel.ocorrencias where tipo = 'saida_antecipada'"
