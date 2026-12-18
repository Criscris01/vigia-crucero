import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHistoryCSV } from '../watcher/import-csv.mjs';
import { toCSV } from '../extension/lib/core.js';

test('parseHistoryCSV round-trips toCSV output, including manual main-only rows', () => {
  const snaps = [
    { t: Date.UTC(2026, 11, 8, 17), source: 'manual', sailings: { a: { main: 1434, prices: { INTERIOR: null, OUTSIDE: null, BALCONY: null, DELUXE: null }, original: {} } } },
    { t: Date.UTC(2026, 11, 10, 15), sailings: { a: { prices: { INTERIOR: 1433.02, OUTSIDE: 1443.52, BALCONY: null, DELUXE: 2053.02 }, original: {} } } },
  ];
  const back = parseHistoryCSV(toCSV(snaps));
  assert.equal(back.length, 2);
  assert.equal(back[0].source, 'manual');
  assert.equal(back[0].sailings.a.main, 1434);
  assert.deepEqual(back[1].sailings.a.prices, { INTERIOR: 1433.02, OUTSIDE: 1443.52, BALCONY: null, DELUXE: 2053.02 });
  assert.equal(back[1].source, undefined);
});

test('parseHistoryCSV accepts the old format without "origen"', () => {
  const csv = 'fecha_revision,salida,principal,interior,exterior,balcon,suite\n2026-12-10T15:00:00.000Z,a,1384,1384,1391,2566,2227\n';
  const [s] = parseHistoryCSV(csv);
  assert.equal(s.sailings.a.prices.BALCONY, 2566);
});

test('parseHistoryCSV rejects a file with missing columns', () => {
  assert.throws(() => parseHistoryCSV('a,b\n1,2\n'), /Falta la columna/);
});
