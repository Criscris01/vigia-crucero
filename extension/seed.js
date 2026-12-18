// Precios registrados a mano, anteriores a la instalación de la extensión.
// Fuente: lo que mostraba la página de Royal Caribbean el 8 dic 2026 (captura del usuario, USD por persona).
// Solo el 28 mar tiene el detalle por cabina; las demás fechas solo tienen el precio principal.
// La hora exacta no se conoce: se usa el mediodía de Colombia.
export const SEED_SNAPSHOTS = [
  {
    t: Date.UTC(2026, 11, 8, 17, 0, 0),
    source: 'manual',
    note: 'Captura de pantalla del 8 dic 2026',
    sailings: {
      '2027-03-14': { main: 1434, prices: { INTERIOR: null, OUTSIDE: null, BALCONY: null, DELUXE: null }, original: {} },
      '2027-03-28': { prices: { INTERIOR: 1257, OUTSIDE: 1265, BALCONY: 2515, DELUXE: 2227 }, original: {} },
      '2027-04-11': { main: 1313, prices: { INTERIOR: null, OUTSIDE: null, BALCONY: null, DELUXE: null }, original: {} },
      '2028-04-02': { main: 1371, prices: { INTERIOR: null, OUTSIDE: null, BALCONY: null, DELUXE: null }, original: {} },
    },
  },
];
