# Seguimiento de precios – Royal Caribbean (diseño corto)

Fecha: 2026-12-10

## Para qué
Seguir el precio de las 4 fechas del crucero **7 Noches Southern Caribbean – Grandeur of the Seas
(ida y vuelta desde Cartagena)**, grupo `GR07CTG-3079501123`, guardar un histórico y avisar cuando
baje, para decidir cuándo comprar.

## Lo validado en la página (2026-12-10)
- Los precios vienen de `POST https://www.royalcaribbean.com/cruises/graph` (consulta GraphQL
  `cruiseSearch`, filtro `departurePort:CTG`).
- El país va en cabeceras: `country: ARG`, `currency: USD`, `language: es`, `office: IBR`, `brand: R`.
  Con esas cabeceras los precios coinciden con la pantalla. Funciona sin login ni cookies.
- Cada fecha trae el precio de Interior, Exterior, Balcón y Suite (por persona, USD, impuestos incluidos).
- El precio grande de cada fecha en la página = la cabina más barata de esa fecha, redondeada hacia arriba.
- Las cabinas no se mueven siempre juntas (el 11 abr 2027 el Exterior quedó más barato que el Interior).

## Enfoques considerados
1. **Leer la pantalla** (scraping): frágil ante cambios de diseño. Descartado.
2. **Extensión que consulta el servicio de datos** — elegido: estable, liviano, trae los 16 precios.
3. **Programa en PC/nube sin navegador**: funciona con el navegador cerrado, pero más trabajo y
   riesgo de bloqueo. Queda como mejora futura.

## Diseño
- Extensión Manifest V3 (sirve en Edge y Chrome; se carga como "extensión desempaquetada").
- Revisión automática cada 3 horas (configurable) + botón "Revisar ahora".
- Guarda cada revisión en el almacenamiento local de la extensión: fecha/hora + 4 fechas × 4 cabinas.
- Notificaciones:
  - baja el precio principal de una fecha respecto a la revisión anterior;
  - una fecha llega a su mínimo histórico;
  - (opcional) precio objetivo por fecha definido por el usuario.
  - aviso único si la consulta falla o el crucero desaparece.
- Ventana emergente: tabla de las 4 fechas con precio principal, cambio vs. revisión anterior,
  mínimo y máximo históricos, y las 4 cabinas.
- Página de histórico: gráfico de líneas por fecha (cabina seleccionable) y exportar a CSV.

## Cambios aprobados (2026-12-10)
- País **COL** (cabecera `country: COL`, moneda USD). Hoy da los mismos precios que ARG.
- Histórico por fecha **y por cabina**; aviso de mínimo histórico.
- Indicador "¿buen momento para comprar?" por fecha, basado en el histórico propio:
  mínimo histórico / precio bueno (cuartil bajo del rango visto) / normal / caro; con menos de 7 días
  de datos dice "recolectando datos". Muestra también el % de descuento sobre el precio de lista de Royal.

## Fuera de alcance
Predicción de precios, login, reservas automáticas, servidor en la nube.
