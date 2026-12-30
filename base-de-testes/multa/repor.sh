#!/bin/sh
# Monta a base local «provas_hotel» com as migrações do appbossao e a semente da prova no navegador.
# Uso: ./repor.sh <appbossao>   (psql com PGHOST, PGPORT e PGUSER de um Postgres local)
set -e
cd "$(dirname "$0")"
A="$(cd "$1" && pwd)"
"$A/supabase/tests/hotel/correr.sh" --so-montar
PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -d provas_hotel -f 20_semente_navegador.sql >/dev/null
echo "Semente da multa carregada."
