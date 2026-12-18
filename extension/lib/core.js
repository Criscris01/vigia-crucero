// Lógica pura: sin APIs del navegador. Se usa en la extensión y en las pruebas con Node.

export const GROUP_ID = 'GR07CTG-3079501123';
export const SITE = 'https://www.royalcaribbean.com';
export const ENDPOINT = `${SITE}/cruises/graph`;
export const PAGE_URL = `${SITE}/lac/es/cruises?itineraryPanel=${GROUP_ID}&country=COL`;
export const CABINS = ['INTERIOR', 'OUTSIDE', 'BALCONY', 'DELUXE'];
export const CABIN_LABELS = { MAIN: 'Precio principal', INTERIOR: 'Interior', OUTSIDE: 'Exterior', BALCONY: 'Balcón', DELUXE: 'Suite' };
export const REQUEST_HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json',
  'apollographql-client-name': 'rcg-cruise-search-client',
  brand: 'R',
  country: 'COL',
  currency: 'USD',
  language: 'es',
  office: 'IBR',
};
const DAY = 86400000;

const QUERY = `query CruisesSearchResults($filters: String, $pagination: CruiseSearchPagination, $enableNewCasinoExperience: Boolean = false) {
  cruiseSearch(filters: $filters, pagination: $pagination) {
    results {
      cruises {
        id
        masterSailing { itinerary { name ship { name } } }
        sailings {
          bookingLink id sailDate startDate endDate
          stateroomClassPricing {
            price { value originalAmount @include(if: $enableNewCasinoExperience) currency { code } }
            stateroomClass { id }
          }
        }
      }
      total
    }
  }
}`;

export function buildRequestBody() {
  return JSON.stringify({
    query: QUERY,
    variables: { filters: 'departurePort:CTG', pagination: { count: 50, skip: 0 }, enableNewCasinoExperience: true },
  });
}

/** Consulta el servicio y devuelve el crucero ya interpretado. */
export async function fetchCruise(fetchFn = fetch) {
  const r = await fetchFn(ENDPOINT, { method: 'POST', headers: REQUEST_HEADERS, body: buildRequestBody() });
  if (!r.ok) throw new Error(`Royal Caribbean respondió ${r.status}`);
  let json;
  try { json = await r.json(); } catch { throw new Error('La respuesta no es JSON'); }
  return parseCruise(json, GROUP_ID);
}

export function parseCruise(json, groupId) {
  if (json?.errors?.length) throw new Error(`Error del servicio: ${json.errors.map((e) => e.message).join('; ')}`);
  const cruises = json?.data?.cruiseSearch?.results?.cruises;
  if (!Array.isArray(cruises)) throw new Error('Respuesta con formato inesperado');
  const cruise = cruises.find((c) => c.id === groupId);
  if (!cruise) throw new Error(`El crucero ${groupId} no aparece en la búsqueda`);
  const sailings = {};
  for (const s of cruise.sailings || []) {
    const prices = {}; const original = {};
    for (const cab of CABINS) { prices[cab] = null; original[cab] = null; }
    for (const p of s.stateroomClassPricing || []) {
      const id = p?.stateroomClass?.id;
      if (!CABINS.includes(id)) continue;
      prices[id] = typeof p.price?.value === 'number' ? p.price.value : null;
      original[id] = typeof p.price?.originalAmount === 'number' ? p.price.originalAmount : null;
    }
    sailings[s.sailDate] = {
      endDate: s.endDate,
      bookingLink: s.bookingLink ? SITE + s.bookingLink : null,
      prices,
      original,
    };
  }
  return {
    name: cruise.masterSailing?.itinerary?.name ?? null,
    ship: cruise.masterSailing?.itinerary?.ship?.name ?? null,
    sailings,
  };
}

export function mainPrice(prices) {
  const vals = Object.values(prices || {}).filter((v) => typeof v === 'number');
  return vals.length ? Math.min(...vals) : null;
}

// Una instantánea manual puede traer solo `main` (precio principal visto en pantalla) sin cabinas.
function valueOf(snap, sailDate, cabin) {
  const s = snap?.sailings?.[sailDate];
  if (!s) return null;
  if (cabin === 'MAIN') return typeof s.main === 'number' ? s.main : mainPrice(s.prices);
  return s.prices?.[cabin] ?? null;
}

/** Une instantáneas (p. ej. datos manuales) al histórico, ordenado por tiempo y sin duplicar. */
export function mergeSnapshots(snapshots, extra) {
  const seen = new Set(snapshots.map((s) => s.t));
  const out = [...snapshots, ...extra.filter((s) => !seen.has(s.t))];
  return out.sort((a, b) => a.t - b.t);
}

/** Marcas "redondas" para el eje de precios (pasos de 50, 100, 200, 500…). */
export function niceTicks(lo, hi) {
  if (hi - lo < 100) { const mid = (lo + hi) / 2; lo = mid - 50; hi = mid + 50; }
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(50, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw));
  const ticks = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + 1e-9; v += step) ticks.push(v);
  return ticks;
}

export function snapshotChanged(prev, snap) {
  if (!prev) return true;
  const a = Object.keys(prev.sailings).sort().join();
  const b = Object.keys(snap.sailings).sort().join();
  if (a !== b) return true;
  return Object.keys(snap.sailings).some((d) => CABINS.some((c) => valueOf(prev, d, c) !== valueOf(snap, d, c)));
}

// Las comparaciones se hacen en dólares enteros redondeados hacia arriba, como los muestra la página
// (los registros manuales vienen de la pantalla, la API trae centavos).
export function seriesFor(snapshots, sailDate, cabin) {
  const out = [];
  for (const s of snapshots) {
    const v = valueOf(s, sailDate, cabin);
    if (v != null) out.push({ t: s.t, v: Math.ceil(v) });
  }
  return out;
}

/** Estadísticas de una fecha/cabina. `prev` = último valor distinto al actual. */
export function statsFor(snapshots, sailDate, cabin, now) {
  const series = seriesFor(snapshots, sailDate, cabin);
  if (!series.length) return { current: null, prev: null, min: null, minAt: null, max: null, count: 0, spanDays: 0 };
  const current = series[series.length - 1].v;
  let prev = null;
  for (let i = series.length - 2; i >= 0; i--) if (series[i].v !== current) { prev = series[i].v; break; }
  let min = Infinity; let minAt = null; let max = -Infinity;
  for (const p of series) {
    if (p.v < min) { min = p.v; minAt = p.t; }
    if (p.v > max) max = p.v;
  }
  const end = now ?? series[series.length - 1].t;
  return { current, prev, min, minAt, max, count: series.length, spanDays: Math.floor((end - series[0].t) / DAY) };
}

/** Alertas al llegar `newSnap`, comparando con el histórico previo `snapshots`. */
export function detectAlerts(snapshots, newSnap, settings) {
  const last = snapshots[snapshots.length - 1];
  if (!last) return [];
  const alerts = [];
  const cabins = settings?.alertCabins || [];
  for (const sailDate of Object.keys(newSnap.sailings)) {
    if (!last.sailings[sailDate]) continue; // fecha nueva: sin referencia
    for (const cabin of cabins) {
      const raw = valueOf(newSnap, sailDate, cabin);
      if (raw == null) continue;
      const to = Math.ceil(raw);
      const hist = seriesFor(snapshots, sailDate, cabin);
      if (!hist.length) continue;
      const histMin = Math.min(...hist.map((p) => p.v));
      const from = hist[hist.length - 1].v;
      if (to < histMin) alerts.push({ type: 'newMin', sailDate, cabin, from, to });
      else if (to < from) alerts.push({ type: 'drop', sailDate, cabin, from, to });
    }
    const target = settings?.targets?.[sailDate];
    if (typeof target === 'number') {
      const to = valueOf(newSnap, sailDate, 'MAIN');
      const from = valueOf(last, sailDate, 'MAIN');
      if (to != null && to <= target && (from == null || from > target)) {
        alerts.push({ type: 'target', sailDate, cabin: 'MAIN', from, to, target });
      }
    }
  }
  return alerts;
}

export function recommend(stats, discountPct) {
  const { current, min, max, count, spanDays } = stats;
  const tail = typeof discountPct === 'number' && discountPct > 0 ? ` Descuento de ${Math.round(discountPct)}% sobre el precio de lista.` : '';
  if (current == null) return { level: 'datos', label: 'Sin precio', text: 'Sin precio disponible.' };
  const atMin = count > 1 && current <= min * 1.005;
  const dias = `${spanDays} día${spanDays === 1 ? '' : 's'}`;
  const enough = spanDays >= 7 && count >= 3;
  if (atMin && enough) return { level: 'buen', label: 'Mínimo histórico', text: `Mínimo histórico: buen momento para comprar.${tail}` };
  if (atMin) return { level: 'datos', label: 'Más bajo visto · pocos datos', text: `El más bajo visto hasta ahora, pero aún hay pocos datos (${dias}).${tail}` };
  if (!enough || max === min) {
    return { level: 'datos', label: `Recolectando datos · ${dias}`, text: `Recolectando datos (${dias}). Falta histórico para opinar.${tail}` };
  }
  const pos = (current - min) / (max - min);
  if (pos <= 0.25) return { level: 'bueno', label: 'Precio bajo', text: `Precio bajo respecto a lo visto.${tail}` };
  if (pos >= 0.66) return { level: 'caro', label: 'Precio alto · espera', text: `Precio alto respecto a lo visto. Mejor esperar.${tail}` };
  return { level: 'normal', label: 'Precio intermedio', text: `Precio intermedio. Puedes esperar una baja.${tail}` };
}

export function discountPct(sailing) {
  if (!sailing) return null;
  const cur = mainPrice(sailing.prices);
  const cab = CABINS.find((c) => sailing.prices[c] === cur);
  const orig = cab ? sailing.original?.[cab] : null;
  return cur != null && orig ? ((orig - cur) / orig) * 100 : null;
}

export function toCSV(snapshots) {
  const rows = ['fecha_revision,salida,principal,interior,exterior,balcon,suite,origen'];
  const f = (v) => (v == null ? '' : String(v));
  for (const s of snapshots) {
    for (const [date, sl] of Object.entries(s.sailings)) {
      rows.push([new Date(s.t).toISOString(), date, f(valueOf(s, date, 'MAIN')), ...CABINS.map((c) => f(sl.prices?.[c])), s.source === 'manual' ? 'manual' : 'automatico'].join(','));
    }
  }
  return rows.join('\n') + '\n';
}

/** Una línea legible por alerta, para notificaciones. */
export function alertLine(a) {
  const fecha = fmtSailDate(a.sailDate);
  const cab = CABIN_LABELS[a.cabin];
  if (a.type === 'newMin') return `${fecha} · ${cab}: MÍNIMO HISTÓRICO ${fmtUSD(a.to)} (antes ${fmtUSD(a.from)})`;
  if (a.type === 'target') return `${fecha}: llegó a tu objetivo, ${fmtUSD(a.to)} ≤ ${fmtUSD(a.target)}`;
  return `${fecha} · ${cab}: bajó a ${fmtUSD(a.to)} (antes ${fmtUSD(a.from)})`;
}

export function alertTitle(alerts) {
  return alerts.some((a) => a.type === 'newMin' || a.type === 'target') ? '🟢 Crucero: mínimo histórico' : '⬇️ Crucero: bajó el precio';
}

export const DUE_MINUTES = 170;      // intervalo mínimo entre revisiones (~3 h)
export const GAP_ALERT_HOURS = 4.5;  // si pasa más que esto sin revisar, se avisa

/** ¿Toca revisar? Sí si pasaron DUE_MINUTES desde la última revisión exitosa (o nunca hubo). */
export function isDue(history, now) {
  const lastOk = [...(history?.checkLog || [])].reverse().find((e) => e.ok);
  return !lastOk || now - lastOk.t >= DUE_MINUTES * 60000;
}

/**
 * Un ciclo de revisión sobre el historial compartido (sin E/S).
 * `result` es el crucero leído ({sailings}) o un Error. Devuelve el historial nuevo y lo que hay que avisar.
 */
export function applyCheck(history, settings, result, now) {
  const h = {
    snapshots: [...(history?.snapshots || [])],
    checkLog: [...(history?.checkLog || [])],
    meta: history?.meta || null,
    lastCheck: history?.lastCheck || null,
  };
  const wasOk = h.lastCheck?.ok !== false;
  let notification = null;
  if (result instanceof Error) {
    const error = String(result.message || result);
    h.lastCheck = { t: now, ok: false, error };
    h.checkLog.push({ t: now, ok: false, error });
    let fails = 0;
    for (let i = h.checkLog.length - 1; i >= 0 && !h.checkLog[i].ok; i--) fails++;
    // Aviso en el primer fallo y luego cada 8 seguidos (≈ 1 día con revisiones cada 3 h).
    if (fails === 1 || fails % 8 === 0) {
      notification = {
        kind: 'error',
        priority: 'high',
        title: fails === 1 ? '⚠️ Problema: no pude leer los precios' : `⚠️ Sigo sin poder leer los precios (${fails} intentos)`,
        lines: [errorHint(error), `Detalle: ${error}`, 'Vuelvo a intentar en la próxima revisión.'],
      };
    }
  } else {
    const snap = { t: now, sailings: {} };
    const links = {}; const endDates = {};
    for (const [date, s] of Object.entries(result.sailings)) {
      snap.sailings[date] = { prices: s.prices, original: s.original };
      links[date] = s.bookingLink;
      endDates[date] = s.endDate;
    }
    const alerts = detectAlerts(h.snapshots, snap, settings);
    const prevAuto = [...h.snapshots].reverse().find((s) => s.source !== 'manual');
    const anomalies = prevAuto ? detectAnomalies(prevAuto, snap) : [];
    const changed = snapshotChanged(prevAuto, snap);
    if (changed) h.snapshots.push(snap);
    h.meta = { name: result.name, ship: result.ship, links, endDates };
    h.lastCheck = { t: now, ok: true, error: null };
    h.checkLog.push({ t: now, ok: true, changed, alerts: alerts.length, anomalies: anomalies.length });

    const lastOk = [...(history?.checkLog || [])].reverse().find((e) => e.ok);
    const gapH = lastOk ? (now - lastOk.t) / 3600000 : 0;
    const gapLine = gapH > GAP_ALERT_HOURS ? [`⚠️ Hubo ${Math.floor(gapH)} horas sin revisiones: GitHub no ejecutó a tiempo. Ya se retomó.`] : [];
    const lines = [
      ...gapLine,
      ...(!wasOk ? ['✅ La revisión volvió a funcionar.'] : []),
      ...alerts.map(alertLine),
      ...anomalies.map((l) => `⚠️ ${l}`),
    ];
    const kind = alerts.length ? 'alert' : anomalies.length || gapLine.length ? 'unusual' : !wasOk ? 'recovered' : 'summary';
    if (settings?.summaryEveryRun) lines.push(...(lines.length ? ['', 'Precios ahora:'] : []), ...summaryLines(h.snapshots, prevAuto, snap));
    if (lines.length) {
      const title = {
        alert: alertTitle(alerts),
        unusual: '⚠️ Crucero: algo inusual en Royal Caribbean',
        recovered: '✅ Volví a leer los precios',
        summary: `🛳️ Crucero · resumen ${fmtHour(now)}`,
      }[kind];
      notification = { kind, title, lines, priority: kind === 'summary' ? 'default' : 'high', ...(alerts.length ? { alerts } : {}) };
    }
  }
  h.checkLog = h.checkLog.slice(-60);
  return { history: h, notification };
}

/** Explicación en palabras simples de un error de revisión. */
export function errorHint(error) {
  if (/respondió (403|429|401)/.test(error)) return 'Royal Caribbean podría estar bloqueando las consultas automáticas.';
  if (/respondió 5\d\d/.test(error)) return 'El sitio de Royal Caribbean tiene problemas en este momento.';
  if (/no aparece en la búsqueda/.test(error)) return 'El crucero ya no aparece en la búsqueda: puede estar agotado o Royal cambió su catálogo.';
  if (/formato inesperado|Error del servicio|no es JSON/.test(error)) return 'Royal Caribbean cambió su sistema: hay que ajustar el vigía.';
  return 'Falla de conexión o del servidor.';
}

/** Cambios raros entre dos revisiones automáticas: fechas que aparecen o desaparecen, cabinas sin precio, saltos > 25%. */
export function detectAnomalies(prev, snap) {
  const out = [];
  const label = (d) => fmtSailDate(d);
  const prevDates = Object.keys(prev?.sailings || {});
  const dates = Object.keys(snap.sailings);
  for (const d of prevDates) if (!snap.sailings[d]) out.push(`${label(d)}: desapareció de la búsqueda (¿agotada o retirada?)`);
  for (const d of dates) if (!prev.sailings[d]) out.push(`${label(d)}: nueva fecha disponible`);
  for (const d of dates) {
    if (!prev.sailings[d]) continue;
    for (const c of CABINS) {
      const a = prev.sailings[d].prices?.[c]; const b = snap.sailings[d].prices?.[c];
      if (a != null && b == null) out.push(`${label(d)} · ${CABIN_LABELS[c]}: ya no tiene precio (¿agotada?)`);
      else if (a != null && b != null && Math.abs(b - a) / a > 0.25) {
        const pct = Math.round(((b - a) / a) * 100);
        out.push(`${label(d)} · ${CABIN_LABELS[c]}: cambio inusual de ${fmtUSD(a)} a ${fmtUSD(b)} (${pct > 0 ? '+' : ''}${pct}%)`);
      }
    }
  }
  if (dates.length && dates.every((d) => CABINS.every((c) => snap.sailings[d].prices?.[c] == null))) {
    out.push('Royal Caribbean no muestra ningún precio para este crucero.');
  }
  return out;
}

/** Una línea por fecha: precio principal, cambio vs. la revisión anterior y mínimo histórico. */
export function summaryLines(snapshots, prevAuto, snap) {
  return Object.keys(snap.sailings).sort().map((d) => {
    const cur = valueOf(snap, d, 'MAIN');
    const before = prevAuto ? valueOf(prevAuto, d, 'MAIN') : null;
    let delta = '=';
    if (cur != null && before != null && Math.ceil(cur) !== Math.ceil(before)) {
      const diff = Math.ceil(cur) - Math.ceil(before);
      delta = `${diff < 0 ? '▼' : '▲'} ${fmtUSD(Math.abs(diff))}`;
    }
    const st = statsFor([...snapshots.filter((s) => s.t !== snap.t), snap], d, 'MAIN');
    return `${fmtSailDate(d)}: ${fmtUSD(cur)} (${delta}) · mín ${fmtUSD(st.min)}`;
  });
}

const TZ = 'America/Bogota';
export function fmtHour(t) {
  return new Date(t).toLocaleTimeString('es-CO', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
}

export function fmtUSD(v) {
  return v == null ? '—' : `$${Math.ceil(v).toLocaleString('en-US')}`;
}

export function fmtSailDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d} ${meses[m - 1]} ${y}`;
}
