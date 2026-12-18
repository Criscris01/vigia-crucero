import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCruise, mainPrice, snapshotChanged, seriesFor, statsFor,
  detectAlerts, recommend, toCSV, buildRequestBody, GROUP_ID, mergeSnapshots, niceTicks, applyCheck, detectAnomalies, isDue,
} from '../extension/lib/core.js';

const price = (value, original) => (value == null ? null : { value, originalAmount: original ?? value + 500, discountAmount: 500, retrievedAt: 'x', currency: { code: 'USD' } });
const sailing = (date, [i, o, b, d]) => ({
  bookingLink: `/booking/landing?sailDate=${date}`, id: `X_${date}`, sailDate: date, startDate: date, endDate: date,
  stateroomClassPricing: [
    { price: price(i), stateroomClass: { id: 'INTERIOR' } },
    { price: price(o), stateroomClass: { id: 'OUTSIDE' } },
    { price: price(b), stateroomClass: { id: 'BALCONY' } },
    { price: price(d), stateroomClass: { id: 'DELUXE' } },
  ],
});
const response = (sailings, id = GROUP_ID) => ({
  data: { cruiseSearch: { results: { total: 1, cruises: [
    { id: 'OTHER', sailings: [] },
    { id, masterSailing: { itinerary: { name: 'Southern Caribbean Cruise', ship: { name: 'Grandeur of the Seas' } } }, sailings },
  ] } } },
});

const DAY = 86400000;
const snap = (t, mapping) => {
  const sailings = {};
  for (const [date, [i, o, b, d]] of Object.entries(mapping)) {
    sailings[date] = { prices: { INTERIOR: i, OUTSIDE: o, BALCONY: b, DELUXE: d }, original: {} };
  }
  return { t, sailings };
};
const settings = { alertCabins: ['MAIN', 'INTERIOR'], targets: {} };

test('buildRequestBody uses the CTG filter', () => {
  const b = JSON.parse(buildRequestBody());
  assert.equal(b.variables.filters, 'departurePort:CTG');
  assert.match(b.query, /stateroomClassPricing/);
});

test('parseCruise extracts prices per date and cabin, null when sold out', () => {
  const r = parseCruise(response([sailing('2027-03-28', [1383.52, 1390.52, null, 2226.52])]), GROUP_ID);
  assert.equal(r.ship, 'Grandeur of the Seas');
  assert.deepEqual(r.sailings['2027-03-28'].prices, { INTERIOR: 1383.52, OUTSIDE: 1390.52, BALCONY: null, DELUXE: 2226.52 });
  assert.equal(r.sailings['2027-03-28'].original.INTERIOR, 1883.52);
  assert.equal(r.sailings['2027-03-28'].bookingLink, 'https://www.royalcaribbean.com/booking/landing?sailDate=2027-03-28');
});

test('parseCruise throws when the group is missing or GraphQL errors', () => {
  assert.throws(() => parseCruise(response([], 'NOPE'), GROUP_ID), /no aparece/);
  assert.throws(() => parseCruise({ errors: [{ message: 'boom' }] }, GROUP_ID), /boom/);
});

test('mainPrice is the cheapest available cabin', () => {
  assert.equal(mainPrice({ INTERIOR: 1511.68, OUTSIDE: 1452.68, BALCONY: null, DELUXE: 2215 }), 1452.68);
  assert.equal(mainPrice({ INTERIOR: null, OUTSIDE: null }), null);
});

test('snapshotChanged detects any price change', () => {
  const a = snap(0, { d1: [1, 2, 3, 4] });
  assert.equal(snapshotChanged(null, a), true);
  assert.equal(snapshotChanged(a, snap(1, { d1: [1, 2, 3, 4] })), false);
  assert.equal(snapshotChanged(a, snap(1, { d1: [1, 2, 3, 5] })), true);
  assert.equal(snapshotChanged(a, snap(1, { d1: [1, 2, 3, 4], d2: [1, 1, 1, 1] })), true);
});

test('seriesFor and statsFor', () => {
  const s = [snap(0, { d: [100, 110, 200, 300] }), snap(5 * DAY, { d: [90, 80, 200, 300] }), snap(10 * DAY, { d: [95, 99, 200, null] })];
  assert.deepEqual(seriesFor(s, 'd', 'MAIN').map((p) => p.v), [100, 80, 95]);
  assert.deepEqual(seriesFor(s, 'd', 'DELUXE').map((p) => p.v), [300, 300]);
  const st = statsFor(s, 'd', 'INTERIOR');
  assert.deepEqual([st.current, st.prev, st.min, st.max, st.count, st.spanDays], [95, 90, 90, 100, 3, 10]);
  assert.equal(st.minAt, 5 * DAY);
});

test('detectAlerts: nothing on first snapshot', () => {
  assert.deepEqual(detectAlerts([], snap(0, { d: [100, 110, 200, 300] }), settings), []);
});

test('detectAlerts: drop and new minimum only for alert cabins', () => {
  const hist = [snap(0, { d: [100, 110, 200, 300] }), snap(DAY, { d: [120, 130, 200, 300] })];
  const alerts = detectAlerts(hist, snap(2 * DAY, { d: [110, 120, 150, 300] }), settings);
  const keys = alerts.map((a) => `${a.type}:${a.cabin}`).sort();
  assert.deepEqual(keys, ['drop:INTERIOR', 'drop:MAIN']);
  const alerts2 = detectAlerts(hist, snap(2 * DAY, { d: [95, 120, 150, 300] }), settings);
  assert.deepEqual(alerts2.map((a) => `${a.type}:${a.cabin}`).sort(), ['newMin:INTERIOR', 'newMin:MAIN']);
});

test('detectAlerts: target price fires when crossing below it, not every check', () => {
  const s = { alertCabins: [], targets: { d: 101 } };
  const alerts = detectAlerts([snap(0, { d: [105, 110, 200, 300] })], snap(DAY, { d: [100, 110, 200, 300] }), s);
  assert.deepEqual(alerts.map((a) => a.type), ['target']);
  assert.deepEqual(detectAlerts([snap(0, { d: [100, 110, 200, 300] })], snap(DAY, { d: [99, 110, 200, 300] }), s), []);
});

test('detectAlerts: ignores sold-out (null) cabins and new dates', () => {
  const hist = [snap(0, { d: [100, 110, 200, 300] })];
  const alerts = detectAlerts(hist, snap(DAY, { d: [null, 110, 200, 300], e: [50, 60, 70, 80] }), settings);
  assert.deepEqual(alerts, []);
});

test('recommend levels', () => {
  const base = { prev: null, minAt: 0, count: 5 };
  assert.equal(recommend({ ...base, current: 100, min: 90, max: 120, spanDays: 2 }).level, 'datos');
  const early = recommend({ ...base, current: 90, min: 90, max: 120, spanDays: 2 });
  assert.equal(early.level, 'datos');
  assert.match(early.text, /pocos datos \(2 días\)/);
  assert.equal(recommend({ ...base, current: 90, min: 90, max: 120, spanDays: 10 }).level, 'buen');
  assert.equal(recommend({ ...base, current: 95, min: 90, max: 120, spanDays: 10 }).level, 'bueno');
  assert.equal(recommend({ ...base, current: 105, min: 90, max: 120, spanDays: 10 }).level, 'normal');
  assert.equal(recommend({ ...base, current: 118, min: 90, max: 120, spanDays: 10 }).level, 'caro');
  assert.equal(recommend({ ...base, current: 100, min: 100, max: 100, count: 1, spanDays: 0 }).level, 'datos');
  // Dos registros separados 10 días no bastan para opinar.
  assert.equal(recommend({ ...base, current: 120, min: 90, max: 120, count: 2, spanDays: 10 }).level, 'datos');
  assert.equal(recommend({ ...base, current: 90, min: 90, max: 120, count: 2, spanDays: 10 }).label, 'Más bajo visto · pocos datos');
});

test('toCSV has header and one row per snapshot/date, with source', () => {
  const manual = { t: Date.UTC(2026, 11, 8), source: 'manual', sailings: { d: { main: 1257, prices: {}, original: {} } } };
  const csv = toCSV([manual, snap(Date.UTC(2026, 11, 10), { d: [1, 2, null, 4] })]);
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'fecha_revision,salida,principal,interior,exterior,balcon,suite,origen');
  assert.equal(lines[1], '2026-12-08T00:00:00.000Z,d,1257,,,,,manual');
  assert.equal(lines[2], '2026-12-10T00:00:00.000Z,d,1,1,2,,4,automatico');
});

test('manual snapshot with only main price feeds MAIN series but not cabins', () => {
  const manual = { t: 0, source: 'manual', sailings: { d: { main: 1257, prices: {}, original: {} } } };
  const s = [manual, snap(2 * DAY, { d: [1384, 1391, 2566, 2227] })];
  assert.deepEqual(seriesFor(s, 'd', 'MAIN').map((p) => p.v), [1257, 1384]);
  assert.deepEqual(seriesFor(s, 'd', 'INTERIOR').map((p) => p.v), [1384]);
  assert.equal(statsFor(s, 'd', 'MAIN').min, 1257);
});

test('cents do not count as a change: manual $1,434 vs API 1433.02', () => {
  const manual = { t: 0, source: 'manual', sailings: { d: { main: 1434, prices: {}, original: {} } } };
  const st = statsFor([manual, snap(2 * DAY, { d: [1433.02, 1443.52, 1822.52, 2053.02] })], 'd', 'MAIN');
  assert.equal(st.current, 1434);
  assert.equal(st.prev, null);
  assert.deepEqual(detectAlerts([manual], snap(DAY, { d: [1433.02, 1443.52, 1822.52, 2053.02] }), settings), []);
});

test('mergeSnapshots inserts by time and is idempotent', () => {
  const a = snap(5, { d: [1, 1, 1, 1] }); const b = snap(10, { d: [2, 2, 2, 2] });
  const seed = { t: 1, source: 'manual', sailings: { d: { main: 9, prices: {}, original: {} } } };
  const once = mergeSnapshots([a, b], [seed]);
  assert.deepEqual(once.map((x) => x.t), [1, 5, 10]);
  assert.deepEqual(mergeSnapshots(once, [seed]).map((x) => x.t), [1, 5, 10]);
});

const cruise = (map) => ({
  name: 'Southern Caribbean Cruise', ship: 'Grandeur of the Seas',
  sailings: Object.fromEntries(Object.entries(map).map(([d, [i, o, b, s]]) => [d, {
    endDate: 'x', bookingLink: 'https://l', prices: { INTERIOR: i, OUTSIDE: o, BALCONY: b, DELUXE: s }, original: {},
  }])),
});

test('applyCheck: first check stores snapshot and does not alert', () => {
  const { history, notification } = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 1000);
  assert.equal(history.snapshots.length, 1);
  assert.equal(history.lastCheck.ok, true);
  assert.deepEqual(history.checkLog, [{ t: 1000, ok: true, changed: true, alerts: 0, anomalies: 0 }]);
  assert.equal(notification, null);
});

test('applyCheck: unchanged prices log but do not add snapshot', () => {
  const h1 = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 1000).history;
  const { history } = applyCheck(h1, settings, cruise({ d: [100, 110, 200, 300] }), 2000);
  assert.equal(history.snapshots.length, 1);
  assert.equal(history.checkLog.length, 2);
  assert.equal(history.checkLog[1].changed, false);
});

test('applyCheck: drop produces one alert notification', () => {
  const h1 = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 1000).history;
  const { history, notification } = applyCheck(h1, settings, cruise({ d: [90, 110, 200, 300] }), 2000);
  assert.equal(history.snapshots.length, 2);
  assert.equal(notification.kind, 'alert');
  assert.equal(notification.title, '🟢 Crucero: mínimo histórico');
  assert.equal(notification.lines.length, 2);
});

test('applyCheck: error notifies once, then recovery notifies', () => {
  const h1 = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 1000).history;
  const e1 = applyCheck(h1, settings, new Error('respondió 403'), 2000);
  assert.equal(e1.notification.kind, 'error');
  assert.equal(e1.history.snapshots.length, 1);
  const e2 = applyCheck(e1.history, settings, new Error('respondió 403'), 3000);
  assert.equal(e2.notification, null);
  const ok = applyCheck(e2.history, settings, cruise({ d: [100, 110, 200, 300] }), 4000);
  assert.equal(ok.notification.kind, 'recovered');
});

test('applyCheck: with summaryEveryRun sends a summary even without changes', () => {
  const s = { ...settings, summaryEveryRun: true };
  const h1 = applyCheck(null, s, cruise({ d: [100, 110, 200, 300] }), Date.UTC(2026, 11, 18, 12, 17)).history;
  const { notification } = applyCheck(h1, s, cruise({ d: [100, 110, 200, 300] }), Date.UTC(2026, 11, 18, 15, 17));
  assert.equal(notification.kind, 'summary');
  assert.match(notification.title, /resumen.*10:17/);
  assert.equal(notification.priority, 'default');
  assert.ok(notification.lines.some((l) => l.startsWith('d: $100 (=) · mín $100')));
});

test('applyCheck: alerts come first, then the summary', () => {
  const s = { ...settings, summaryEveryRun: true };
  const h1 = applyCheck(null, s, cruise({ d: [100, 110, 200, 300] }), 1000).history;
  const { notification } = applyCheck(h1, s, cruise({ d: [95, 110, 200, 300] }), 2000);
  assert.equal(notification.kind, 'alert');
  assert.equal(notification.priority, 'high');
  assert.match(notification.lines[0], /MÍNIMO HISTÓRICO/);
  assert.ok(notification.lines.includes('Precios ahora:'));
  assert.ok(notification.lines.some((l) => l.startsWith('d: $95 (▼ $5)')));
});

test('detectAnomalies: missing date, new date, sold out cabin, unusual jump', () => {
  const prev = snap(0, { a: [100, 110, 200, 300], b: [100, 110, 200, 300] });
  const now = snap(1, { a: [100, null, 290, 300], c: [1, 1, 1, 1] });
  const lines = detectAnomalies(prev, now);
  assert.equal(lines.length, 4);
  assert.ok(lines.some((l) => /b: desapareció/.test(l)));
  assert.ok(lines.some((l) => /c: nueva fecha/.test(l)));
  assert.ok(lines.some((l) => /a · Exterior: ya no tiene precio/.test(l)));
  assert.ok(lines.some((l) => /a · Balcón: cambio inusual .*\+45%/.test(l)));
});

test('detectAnomalies: nothing for normal moves; everything empty is flagged', () => {
  assert.deepEqual(detectAnomalies(snap(0, { a: [100, 110, 200, 300] }), snap(1, { a: [90, 105, 210, 280] })), []);
  const lines = detectAnomalies(snap(0, { a: [100, 110, 200, 300] }), snap(1, { a: [null, null, null, null] }));
  assert.ok(lines.some((l) => /ningún precio/.test(l)));
});

test('applyCheck: unusual change sends an "unusual" notification', () => {
  const h1 = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 1000).history;
  const { notification, history } = applyCheck(h1, { ...settings, alertCabins: [] }, cruise({ d: [100, 110, 300, 300] }), 2000);
  assert.equal(notification.kind, 'unusual');
  assert.match(notification.title, /inusual/);
  assert.equal(history.checkLog.at(-1).anomalies, 1);
});

test('applyCheck: errors explain the likely cause and remind every 8 failures', () => {
  let h = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 0).history;
  const first = applyCheck(h, settings, new Error('Royal Caribbean respondió 403'), 1);
  assert.match(first.notification.lines.join(' '), /bloqueando/);
  h = first.history;
  let reminder = null;
  for (let i = 2; i <= 8; i++) { const r = applyCheck(h, settings, new Error('Royal Caribbean respondió 403'), i); h = r.history; reminder = r.notification ?? reminder; }
  assert.match(reminder.title, /8 intentos/);
});

test('isDue: only when 170+ minutes passed since the last successful check', () => {
  const H = 3600000;
  const h = { checkLog: [{ t: 0, ok: true }, { t: 2 * H, ok: false, error: 'x' }] };
  assert.equal(isDue(h, 2.5 * H), false);
  assert.equal(isDue(h, 170 * 60000), true);
  assert.equal(isDue({ checkLog: [] }, 0), true);
  assert.equal(isDue(null, 0), true);
});

test('applyCheck: a long gap since the last good check is reported', () => {
  const H = 3600000;
  const h1 = applyCheck(null, settings, cruise({ d: [100, 110, 200, 300] }), 0).history;
  const { notification } = applyCheck(h1, settings, cruise({ d: [100, 110, 200, 300] }), 10 * H);
  assert.equal(notification.kind, 'unusual');
  assert.equal(notification.priority, 'high');
  assert.match(notification.lines[0], /10 horas sin revisiones/);
  assert.equal(applyCheck(h1, settings, cruise({ d: [100, 110, 200, 300] }), 3 * H).notification, null);
});

test('applyCheck: keeps only the last 60 log entries', () => {
  const h = { snapshots: [], checkLog: Array.from({ length: 70 }, (_, i) => ({ t: i, ok: true })), meta: null, lastCheck: null };
  assert.equal(applyCheck(h, settings, new Error('x'), 99).history.checkLog.length, 60);
});

test('nextCheckTime: 170 min after last good check, at the next :07/:37 slot', async () => {
  const { nextCheckTime } = await import('../extension/data.js');
  const log = [{ t: Date.UTC(2026, 11, 18, 19, 44), ok: true }];
  assert.equal(new Date(nextCheckTime(log, Date.UTC(2026, 11, 18, 19, 50))).toISOString(), '2026-12-18T22:37:00.000Z');
  // Si ya está atrasada, la próxima es el siguiente disparo.
  assert.equal(new Date(nextCheckTime(log, Date.UTC(2026, 11, 19, 3, 0))).toISOString(), '2026-12-19T03:07:00.000Z');
});

test('niceTicks gives round steps covering the range', () => {
  const t = niceTicks(1345, 1512);
  assert.deepEqual(t, [1300, 1350, 1400, 1450, 1500, 1550]);
  assert.deepEqual(niceTicks(1380, 1380), [1300, 1350, 1400, 1450]);
});

test('recommend gives a short label for each level', () => {
  const r = recommend({ current: 90, min: 90, max: 120, prev: null, minAt: 0, count: 5, spanDays: 10 });
  assert.equal(r.label, 'Mínimo histórico');
  assert.equal(recommend({ current: 90, min: 90, max: 120, prev: null, minAt: 0, count: 5, spanDays: 2 }).label, 'Más bajo visto · pocos datos');
});
