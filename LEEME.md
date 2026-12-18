# Vigía de precios – Royal Caribbean

Sigue el precio del crucero **7 Noches Southern Caribbean (Grandeur of the Seas, ida y vuelta desde
Cartagena)**: 4 fechas × 4 cabinas, con historial, aviso de bajas y mínimo histórico, y una lectura de
"¿buen momento para comprar?".

## Cómo funciona
- **La nube revisa**: GitHub Actions consulta los precios cada 3 horas (aunque tu computador esté apagado),
  guarda el historial en `data/history.json` y avisa por **Telegram** y **ntfy**.
- **Un solo historial**, que se ve igual en:
  - el celular (iPhone o Android): https://criscris01.github.io/vigia-crucero/
  - la extensión de Edge en el computador.

## Ver en el celular
Abre https://criscris01.github.io/vigia-crucero/ y agrégala a la pantalla de inicio:
- iPhone (Safari): botón Compartir → "Agregar a inicio".
- Android (Edge o Chrome): menú ⋮ → "Agregar a la pantalla principal".

## Avisos
- **ntfy** (iPhone y Android): instala la app ntfy, toca "+" y suscríbete al tema que te indiqué
  (servidor `ntfy.sh`). Trata ese nombre como una contraseña: quien lo sepa ve los avisos.
- **Telegram**: crea un bot con @BotFather y ejecuta `watcher/setup-telegram.ps1` en el computador
  (pide el token sin mostrarlo y lo guarda como secreto en GitHub).
- Prueba: en GitHub → Actions → "Vigía de precios" → Run workflow → marca "Enviar un aviso de prueba".

## Ajustes
Edita `data/settings.json` en GitHub (lápiz ✏️ → Commit changes):
- `alertCabins`: qué precios avisan: `MAIN` (principal), `INTERIOR`, `OUTSIDE`, `BALCONY`, `DELUXE`.
- `targets`: precio objetivo por fecha, p. ej. `{"2027-03-28": 1200}`.

## Extensión de Edge (computador)
1. `edge://extensions` → Modo de desarrollador → **Cargar desempaquetada** → carpeta `extension`
   (o **Recargar** si ya estaba instalada).
2. Muestra el historial de la nube. Una ↓ verde en el ícono indica que hubo una baja.

## Cómo leer la recomendación
- 🟢 **Mínimo histórico**: el precio más bajo registrado. Buen momento para comprar.
- 🔵 **Precio bajo**: en la cuarta parte más baja de lo visto.
- 🟡 **Precio intermedio**: puedes esperar.
- 🔴 **Precio alto**: mejor esperar.
- ⚪ **Recolectando datos**: menos de 7 días o menos de 3 registros.

Solo compara con lo registrado: no predice precios futuros.

## Notas técnicas
- Precios por persona en USD con impuestos, consultados como Colombia (los mismos de la página).
- Registros manuales: `extension/seed.js` (8 dic 2026). Unir un CSV exportado: `node watcher/import-csv.mjs archivo.csv`.
- Pruebas: `npm test`. Revisión local sin guardar ni avisar: `npm run check:dry`.
- GitHub puede atrasar unos minutos las revisiones programadas, y las pausa si el repositorio pasa 60 días sin actividad. Aquí no debería pasar, porque cada revisión guarda un registro.
