// Se ejecuta solo si el proceso en GitHub falló (pruebas, revisión o guardado del historial).
import { channelsFromEnv, notifyAll } from './notify.mjs';

const runUrl = process.env.RUN_URL || 'https://github.com/Criscris01/vigia-crucero/actions';
const { sent, errors } = await notifyAll(
  channelsFromEnv(),
  '🚨 El vigía de crucero falló en GitHub',
  ['La revisión automática no terminó bien.', 'Abre el enlace para ver qué pasó.'],
  runUrl,
  { priority: 'high', tags: ['rotating_light'] },
);
console.log(`Aviso de falla enviado a: ${sent.join(', ') || 'ninguno'}`);
for (const e of errors) console.error(e);
