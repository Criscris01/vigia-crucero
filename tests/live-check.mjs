// Prueba manual: consulta real a Royal Caribbean con el código de la extensión.
// Uso: node tests/live-check.mjs
import { fetchCruise, mainPrice, CABINS, CABIN_LABELS, fmtUSD, fmtSailDate } from '../extension/lib/core.js';

const c = await fetchCruise();
console.log(`${c.name} – ${c.ship}`);
for (const [date, s] of Object.entries(c.sailings)) {
  const cabs = CABINS.map((k) => `${CABIN_LABELS[k]} ${fmtUSD(s.prices[k])}`).join(' | ');
  console.log(`${fmtSailDate(date)}: principal ${fmtUSD(mainPrice(s.prices))} | ${cabs}`);
}
