# Extensión de precios Royal Caribbean – Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Extensión MV3 (Edge/Chrome) que guarda el histórico de precios por fecha y cabina del grupo
`GR07CTG-3079501123`, avisa mínimos históricos y bajas, y dice si es buen momento para comprar.

**Architecture:** Lógica pura en `extension/lib/core.js` (sin APIs del navegador, probada con `node --test`).
`background.js` consulta el servicio, guarda en `chrome.storage.local` y notifica. `popup` y `history`
leen el almacenamiento y dibujan.

**Tech Stack:** JavaScript ES modules, Manifest V3, SVG a mano (sin librerías), `node --test`.

**Spec:** `docs/diseno-extension-precios.md`

## Global Constraints
- Endpoint `POST https://www.royalcaribbean.com/cruises/graph`, variables `filters: "departurePort:CTG"`, `pagination {count:50, skip:0}`.
- Cabeceras: `brand: R`, `country: COL`, `currency: USD`, `language: es`, `office: IBR`, `apollographql-client-name: rcg-cruise-search-client`.
- Cabinas: `INTERIOR`, `OUTSIDE`, `BALCONY`, `DELUXE` → Interior, Exterior, Balcón, Suite.
- Precio principal de una fecha = mínimo de las cabinas con precio (como la página).
- Revisión cada 3 h por defecto (configurable 1–24 h).
- Textos en español.

## Review Focus
1. Cabina con `price: null` (agotada) → no rompe; se muestra "—" y no cuenta para mínimos.
2. El grupo o una fecha desaparece de la respuesta → aviso único de error; el histórico se conserva.
3. Sin red / respuesta no-JSON / `errors` GraphQL → se registra el error, no se guarda instantánea.
4. Primera revisión (sin histórico) → no notifica "baja"; recomendación "Recolectando datos".
5. Muchas cabinas cambian a la vez → una sola notificación resumida, no 16.

---

### Task 1: Lógica pura (`extension/lib/core.js`) con pruebas

**Files:** Create `extension/lib/core.js`, `tests/core.test.mjs`

**Produces:**
- `buildRequestBody(): string`, `REQUEST_HEADERS`, `ENDPOINT`, `GROUP_ID`, `CABINS`, `CABIN_LABELS`
- `parseCruise(json, groupId) -> {name, ship, sailings: {[sailDate]: {endDate, bookingLink, prices:{CABIN:number|null}, original:{CABIN:number|null}}}}`; lanza `Error` si falta el grupo o hay `errors`.
- `mainPrice(prices) -> number|null`
- `snapshotChanged(prevSnap|null, snap) -> boolean` (snap = `{t, sailings}`)
- `seriesFor(snapshots, sailDate, cabin|'MAIN') -> [{t, v}]`
- `statsFor(snapshots, sailDate, cabin|'MAIN') -> {current, prev, min, minAt, max, count, spanDays}`
- `detectAlerts(snapshots, newSnap, settings) -> [{type:'drop'|'newMin'|'target', sailDate, cabin, from, to}]`
- `recommend(stats, discountPct) -> {level:'datos'|'buen'|'bueno'|'normal'|'caro', text}`
- `toCSV(snapshots) -> string`

Reglas de `recommend`: `spanDays < 7` → `datos` salvo que `current <= min` y `count>1` (→ `buen`).
`current <= min*1.005` → `buen` ("Mínimo histórico"); posición `(current-min)/(max-min)` ≤ 0.25 → `bueno`;
≥ 0.66 → `caro`; resto `normal`.

- [ ] Escribir pruebas: parseo de respuesta de ejemplo (incluye `price:null`), grupo ausente lanza, `mainPrice` ignora null, `detectAlerts` sin histórico → `[]`, baja → `drop`, nuevo mínimo → `newMin`, objetivo → `target`, `recommend` en los 5 niveles, CSV con cabecera.
- [ ] `node --test tests/` → FALLA. Implementar. `node --test tests/` → PASA.

### Task 2: Fondo, manifiesto e íconos

**Files:** Create `extension/manifest.json`, `extension/background.js`, `extension/icons/icon{16,48,128}.png`

- Permisos `storage`, `alarms`, `notifications`, `unlimitedStorage`; host `https://www.royalcaribbean.com/*`.
- `checkNow()`: fetch → `parseCruise` → si `snapshotChanged` agrega a `snapshots`; siempre actualiza `lastCheck {t, ok, error}`; `detectAlerts` → una notificación resumida; insignia "↓" verde si hubo baja.
- Alarma `check` con `periodInMinutes = settings.intervalHours*60`; revisa al instalar.
- Mensaje `{cmd:'checkNow'}` desde la UI.
- [ ] Verificar: script de prueba que importa `core.js` y hace la consulta real con Node, imprime 4 fechas × 4 cabinas.

### Task 3: Ventana emergente y página de histórico

**Files:** Create `extension/popup.html|js`, `extension/history.html|js`, `extension/ui.css`

- Popup: por fecha → precio principal, cambio vs anterior, mínimo histórico, recomendación (color), 4 cabinas; botones "Revisar ahora", "Ver histórico", enlace a reservar.
- Histórico: gráfico SVG de líneas (una por fecha) con selector de cabina; tabla de mínimos; exportar CSV; ajustes (intervalo, cabinas que alertan — por defecto Principal e Interior —, precio objetivo por fecha).
- [ ] Verificar: abrir `history.html` con datos de ejemplo en el navegador integrado (stub de `chrome.storage`) y revisar que se ve bien.
