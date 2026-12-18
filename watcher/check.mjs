// Revisión en la nube: lee precios, actualiza data/history.json y avisa por Telegram y ntfy.
// Uso:
//   node watcher/check.mjs              revisión normal
//   node watcher/check.mjs --dry-run    no escribe archivos ni envía avisos (solo muestra)
//   node watcher/check.mjs --test-notify  envía un aviso de prueba con los precios actuales
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCruise, applyCheck, mergeSnapshots, isDue, mainPrice, fmtUSD, fmtSailDate } from '../extension/lib/core.js';
import { SEED_SNAPSHOTS } from '../extension/seed.js';
import { channelsFromEnv, notifyAll } from './notify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HISTORY = path.join(ROOT, 'data', 'history.json');
const SETTINGS = path.join(ROOT, 'data', 'settings.json');
const PAGE_URL = process.env.PAGE_URL || 'https://criscris01.github.io/vigia-crucero/';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const testNotify = args.has('--test-notify');

const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback);

const settings = { alertCabins: ['MAIN', 'INTERIOR'], targets: {}, ...readJson(SETTINGS, {}) };
const stored = readJson(HISTORY, { snapshots: [], checkLog: [], meta: null, lastCheck: null });
stored.snapshots = mergeSnapshots(stored.snapshots || [], SEED_SNAPSHOTS);

// Con --if-due solo revisa si pasaron ~3 h desde la última revisión exitosa. Así se puede disparar
// el proceso muchas veces (cada 30 min, desde varios relojes) sin duplicar resúmenes.
if (args.has('--if-due') && !testNotify && !isDue(stored, Date.now())) {
  const last = [...stored.checkLog].reverse().find((e) => e.ok);
  console.log(`Todavía no toca: última revisión hace ${Math.round((Date.now() - last.t) / 60000)} min.`);
  process.exit(0);
}

let result;
try { result = await fetchCruise(); } catch (e) { result = e instanceof Error ? e : new Error(String(e)); }

const { history, notification } = applyCheck(stored, settings, result, Date.now());
const channels = channelsFromEnv();

console.log(result instanceof Error ? `Error: ${result.message}` : 'Precios leídos:');
if (!(result instanceof Error)) {
  for (const [d, s] of Object.entries(result.sailings)) console.log(`  ${fmtSailDate(d)}: ${fmtUSD(mainPrice(s.prices))}`);
}
console.log(`Instantáneas: ${history.snapshots.length} · cambió: ${history.checkLog.at(-1).changed ?? '-'}`);
console.log(`Canales: ${['telegram', 'ntfy'].filter((c) => channels[c]).join(', ') || 'ninguno'}`);

let toSend = notification;
if (testNotify) {
  const lines = result instanceof Error
    ? [`La consulta falló: ${result.message}`]
    : Object.entries(result.sailings).map(([d, s]) => `${fmtSailDate(d)}: ${fmtUSD(mainPrice(s.prices))}`);
  toSend = { kind: 'test', title: '🔔 Prueba del vigía de crucero', lines: ['Si ves esto, los avisos funcionan. Precios de hoy:', ...lines] };
}

if (toSend) console.log(`Aviso: ${toSend.title}\n  ${toSend.lines.join('\n  ')}`);

if (dryRun) {
  console.log('(simulación: no se escribió nada ni se enviaron avisos)');
} else {
  fs.mkdirSync(path.dirname(HISTORY), { recursive: true });
  fs.writeFileSync(HISTORY, JSON.stringify(history, null, 1) + '\n');
  // Le dice al workflow que hubo una lectura exitosa de precios (para la señal de vida a healthchecks.io).
  if (process.env.GITHUB_OUTPUT && !(result instanceof Error)) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'checked=true\n');
  if (toSend) {
    const tags = { alert: ['ship', 'chart_with_downwards_trend'], unusual: ['ship', 'warning'], error: ['warning'] }[toSend.kind] || ['ship'];
    const opts = { priority: toSend.priority || 'default', tags };
    const { sent, errors } = await notifyAll(channels, toSend.title, toSend.lines, PAGE_URL, opts);
    console.log(`Enviado a: ${sent.join(', ') || 'ninguno'}`);
    for (const e of errors) console.error(`Fallo al avisar → ${e}`);
    if (testNotify && errors.length) process.exitCode = 1;
  }
}
