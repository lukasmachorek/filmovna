#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -ne 1 ]]; then
  printf 'Použití: bash scripts/install.sh "/skutecna/cesta/usb-hdd/media/movies"\n' >&2
  exit 1
fi
if [[ ! -d "$1" ]]; then
  printf 'Složka neexistuje: %s\nZkopíruj celou linuxovou cestu z CasaOS.\n' "$1" >&2
  exit 1
fi
movies_path=$(realpath -- "$1")
if [[ "$movies_path" == *'"'* || "$movies_path" == *'$'* || "$movies_path" == *$'\n'* || "$movies_path" == *$'\r'* ]]; then
  printf 'Cesta obsahuje znaky nepodporované v .env. Nastav svazky ručně.\n' >&2
  exit 1
fi
docker compose version >/dev/null
movies_uid=$(stat -c '%u' -- "$movies_path")
movies_gid=$(stat -c '%g' -- "$movies_path")
new_install=0
if [[ ! -f .env ]]; then
  if [[ "$EUID" -ne 0 && "$EUID" -ne "$movies_uid" ]]; then
    printf 'Spusť instalátor přes sudo, aby mohl nastavit oprávnění datové složky pro vlastníka filmů.\n' >&2
    exit 1
  fi
  downloads_path="$(dirname "$movies_path")/.filmovna-downloads"
  if [[ ! -e "$downloads_path" ]]; then
    mkdir -m 700 -- "$downloads_path"
    if [[ "$EUID" -eq 0 ]]; then chown "$movies_uid:$movies_gid" -- "$downloads_path"; fi
  fi
  if [[ -L "$downloads_path" || ! -d "$downloads_path" || "$(stat -c '%u:%g' -- "$downloads_path")" != "$movies_uid:$movies_gid" ]]; then
    printf 'Pracovní složka musí patřit stejnému uživateli jako složka filmů. Ověř %s\n' "$downloads_path" >&2
    exit 1
  fi
  (umask 077; printf 'MOVIES_PATH="%s"\nDOWNLOADS_PATH="%s"\nAPP_DATA_PATH="./data"\nPUID=%s\nPGID=%s\nPORT=8787\n' "$movies_path" "$downloads_path" "$movies_uid" "$movies_gid" > .env)
  new_install=1
else
  printf 'Existující .env zachovávám. Ověř v něm MOVIES_PATH.\n'
fi
mkdir -p data/downloads
if [[ "$new_install" -eq 1 && "$EUID" -eq 0 ]]; then
  if [[ "$(realpath data)" != "$(pwd -P)/data" ]]; then
    printf 'Datová složka musí ležet přímo v projektu. Nastav její oprávnění ručně.\n' >&2
    exit 1
  fi
  chown -R "$movies_uid:$movies_gid" -- data
fi
docker compose up -d --build
printf '\nFilmovna běží na portu uvedeném v .env (výchozí 8787).\nOtevři http://IP_TVEHO_NASU:8787 a vytvoř si vlastní heslo.\n'
