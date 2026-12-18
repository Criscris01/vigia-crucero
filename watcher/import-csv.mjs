// Une al historial compartido un CSV exportado por la extensión (botón "Exportar historial anterior" o "Exportar CSV").
// Uso: node watcher/import-csv.mjs ruta/al/archivo.csv
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeSnapshots, CABINS } from '../extension/lib/core.js';

/** Convierte el CSV de toCSV() en instantáneas. Acepta el formato antiguo (sin columna "origen"). */
export function parseHistoryCSV(text) {
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  const col = (name) => head.indexOf(name);
  const need = ['fecha_revision', 'salida', 'principal', 'interior', 'exterior', 'balcon', 'suite'];
  for (const n of need) if (col(n) < 0) throw new Error(`Falta la columna "${n}" en el CSV`);
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const byT = new Map();
  for (const line of lines) {
    if (!line.trim()) continue;
    const c = line.split(',');
    const t = Date.parse(c[col('fecha_revision')]);
    if (Number.isNaN(t)) throw new Error(`Fecha inválida: ${c[col('fecha_revision')]}`);
    const manual = col('origen') >= 0 && c[col('origen')] === 'manual';
    if (!byT.has(t)) byT.set(t, { t, ...(manual ? { source: 'manual' } : {}), sailings: {} });
    const prices = Object.fromEntries(CABINS.map((cab, i) => [cab, num(c[col(['interior', 'exterior', 'balcon', 'suite'][i])])]));
    const sl = { prices, original: {} };
    if (CABINS.every((cab) => prices[cab] == null)) sl.main = num(c[col('principal')]);
    byT.get(t).sailings[c[col('salida')]] = sl;
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error('Uso: node watcher/import-csv.mjs archivo.csv'); process.exit(1); }
  const HISTORY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'history.json');
  const history = fs.existsSync(HISTORY) ? JSON.parse(fs.readFileSync(HISTORY, 'utf8')) : { snapshots: [], checkLog: [], meta: null, lastCheck: null };
  const incoming = parseHistoryCSV(fs.readFileSync(file, 'utf8'));
  const before = history.snapshots.length;
  history.snapshots = mergeSnapshots(history.snapshots, incoming);
  fs.writeFileSync(HISTORY, JSON.stringify(history, null, 1) + '\n');
  console.log(`CSV: ${incoming.length} revisiones · agregadas ${history.snapshots.length - before} · total ${history.snapshots.length}`);
}
