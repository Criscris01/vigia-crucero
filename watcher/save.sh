#!/usr/bin/env bash
# Guarda data/history.json en main. Si otra revisión guardó antes (choque), parte de su versión
# y rehace la revisión solo si todavía toca (--if-due), para no duplicar avisos. Hasta 3 intentos.
set -u
BRANCH="${BRANCH:-main}"
for intento in 1 2 3; do
  git add data/history.json
  if git diff --cached --quiet; then echo "Sin cambios"; exit 0; fi
  git commit -q -m "Revisión de precios $(date -u +'%Y-%m-%d %H:%M') UTC"
  if git push -q origin "HEAD:$BRANCH"; then echo "Guardado"; exit 0; fi
  echo "Choque al guardar (intento $intento): rehago sobre la versión más nueva"
  git fetch -q origin "$BRANCH"
  git reset -q --hard "origin/$BRANCH"
  node watcher/check.mjs --if-due
done
echo "No pude guardar tras 3 intentos"
exit 1
