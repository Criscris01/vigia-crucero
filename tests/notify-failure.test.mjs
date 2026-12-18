import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shouldAlert } from '../watcher/notify-failure.mjs';

test('shouldAlert: quiet for isolated failures, then once at 3.5 h and every 6 h', () => {
  assert.equal(shouldAlert(30), false);
  assert.equal(shouldAlert(209), false);
  assert.equal(shouldAlert(210), true);
  assert.equal(shouldAlert(239), true);
  assert.equal(shouldAlert(240), false);
  assert.equal(shouldAlert(569), false);
  assert.equal(shouldAlert(570), true);
  assert.equal(shouldAlert(null), true);
});

test('notify-failure script runs standalone (no repo imports) and respects the throttle', () => {
  const script = fileURLToPath(new URL('../watcher/notify-failure.mjs', import.meta.url));
  const now = Date.UTC(2026, 11, 18, 20, 0);
  const run = (minsAgo) => execFileSync(process.execPath, [script], {
    env: { ...process.env, DRY_RUN: '1', NOW: String(now), HISTORY_JSON: JSON.stringify({ checkLog: [{ t: now - minsAgo * 60000, ok: true }] }) },
    encoding: 'utf8',
  });
  assert.match(run(20), /Falla aislada/);
  assert.match(run(215), /\(simulación\) 🚨 El vigía de crucero lleva 3 h sin poder revisar/);
});
