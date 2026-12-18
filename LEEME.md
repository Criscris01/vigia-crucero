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

## Qué avisos llegan
- **Resumen cada 3 horas**: precio de cada fecha, cambio y mínimo histórico.
- **Bajas y mínimos históricos** (prioridad alta), según `alertCabins`.
- **Algo inusual en Royal Caribbean** (prioridad alta): una fecha desaparece o aparece, una cabina se queda
  sin precio, un salto de más de 25 %, o ningún precio visible.
- **Problemas**: Royal bloquea o cambia su sistema (con la causa probable). Avisa al primer fallo y luego
  una vez al día si sigue fallando, y también cuando vuelve a funcionar.
- **Falla del proceso en GitHub**: un tropiezo aislado no avisa, porque la siguiente ejecución, 30 min
  después, reintenta. Si ya van 3,5 h sin revisar, llega "🚨 El vigía lleva X h sin poder revisar", y se
  repite cada 6 h mientras siga fallando.
- Si GitHub deja de ejecutar revisiones, la página y la extensión muestran una alerta roja (⚠️ / `!`)
  pasadas 7 horas sin lectura. Este caso no puede llegar como notificación, porque no hay proceso que la envíe.

## Para que las revisiones nunca se detengan
El reloj de GitHub no garantiza nada: puede atrasar o saltarse ejecuciones. Pasó el 18 dic, cuando no
corrió ninguna en 6 horas. Por eso hay varias capas:
1. **GitHub dispara cada 30 min** y el script solo revisa si pasaron ~3 h desde la última revisión buena.
   Si GitHub se salta varias, la siguiente que corra recupera.
2. **Reloj externo (cron-job.org)**: dispara lo mismo cada 30 min por la API de GitHub. Es independiente
   del reloj de GitHub. Si el disparo falla (por ejemplo, el token venció), cron-job.org te avisa por correo.
3. **Aviso de pausa**: si pasan más de 4,5 h sin revisar, la siguiente revisión te avisa por Telegram y ntfy.
4. **Alerta roja** en la página y en la extensión si pasan más de 7 h sin lectura.
5. **healthchecks.io (alarma externa)**: cada revisión exitosa le envía una señal de vida. Si pasan
   4 h sin señal (GitHub caído, disparos que no corren, Royal bloqueando…), healthchecks.io avisa por
   su cuenta a Telegram, ntfy y correo. Check "Vigía crucero": Period 3 h, Grace 1 h. Secreto: `HEALTHCHECK_URL`.

### ntfy y su límite diario
Sin cuenta, ntfy.sh limita los mensajes por dirección de internet, y los servidores de GitHub la comparten
con muchas personas. Por eso a veces responde "429: daily message quota reached". Cuando pasa, el
mensaje de Telegram lo indica. Para evitarlo: crea una cuenta gratis en ntfy.sh → Account → Access tokens
→ crea un token, y guárdalo con `gh secret set NTFY_TOKEN --repo Criscris01/vigia-crucero`.

### Configurar el reloj externo (una sola vez)
1. **Token de GitHub** (solo para disparar revisiones): en GitHub → Settings → Developer settings →
   Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Repository access: *Only select repositories* → `vigia-crucero`.
   - Permissions → Repository → **Actions: Read and write**. Nada más.
   - Expiración: la máxima que permita. Anota la fecha para renovarlo.
2. **cron-job.org**: crea una cuenta gratis → *Create cronjob*:
   - URL: `https://api.github.com/repos/Criscris01/vigia-crucero/actions/workflows/vigia.yml/dispatches`
   - Execution schedule: **Every 30 minutes**.
   - Pestaña *Advanced*:
     - Request method: **POST**
     - Headers:
       - `Authorization`: `Bearer TU_TOKEN`
       - `Accept`: `application/vnd.github+json`
       - `Content-Type`: `application/json`
     - Request body: `{"ref":"main","inputs":{"force":"false"}}`
   - Notifications: activa "on failure".
   - Guarda y pulsa *Test run*: debe responder **204**.
3. **Mantenimiento:**
   - Renueva el token antes de que venza. Si vence, cron-job.org te avisa por correo y GitHub sigue
     disparando solo, sin respaldo.
   - GitHub retira en marzo de 2028 la versión de su API que se usa por defecto. Antes de esa fecha,
     agrega el encabezado `X-GitHub-Api-Version` con la versión vigente.

## Ajustes
Edita `data/settings.json` en GitHub (lápiz ✏️ → Commit changes):
- `summaryEveryRun`: `true` = resumen cada 3 horas; `false` = solo bajas, mínimos y problemas.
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
