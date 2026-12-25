#!/bin/sh
# Volta a criar a base local «ct» e corre as provas. Uso: ./repor.sh <appbossao>   (Postgres em /tmp, porta 5499)
set -e
cd "$(dirname "$0")"
M="$1/supabase/migrations"
P="psql -h /tmp -p 5499 -U postgres -q -v ON_ERROR_STOP=1"
$P -c "drop database if exists ct" -c "create database ct" >/dev/null 2>&1
awk '/^-- =+ restaurante/{exit} {print}' "$M/20270615090000_restaurante_contingencia.sql" > /tmp/contingencia_comum.sql
$P -d ct -f ../auditoria/00_base_local.sql -f "$M/20270530090000_hotel_alterar_repor_fecho.sql" -f ../tarifas/01_extra.sql \
  -f ../tarifas/05_dados_antes.sql -f "$M/20270601090000_hotel_tarifas_epoca.sql" -f 01_extra.sql -f /tmp/contingencia_comum.sql \
  -f "$M/20270616090000_hotel_contingencia.sql" -f 05_dados.sql >/dev/null 2>/tmp/ct_erros.txt || { grep -v NOTICE /tmp/ct_erros.txt; exit 1; }
[ -n "$SEM_PROVAS" ] && exit 0
$P -d ct -f 10_provas.sql 2>&1 | grep -v -E "^(NOTICE|DO)" | sed 's/^psql:[^ ]* //'
