// Historial compartido: lo escribe la revisión en la nube (GitHub Actions) y lo leen la extensión y la página web.
export const OWNER = 'Criscris01';
export const REPO = 'vigia-crucero';
export const REPO_URL = `https://github.com/${OWNER}/${REPO}`;
export const RAW = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main`;
export const WEB_URL = `https://${OWNER.toLowerCase()}.github.io/${REPO}/`;
export const ACTIONS_URL = `${REPO_URL}/actions/workflows/vigia.yml`;
export const SETTINGS_EDIT_URL = `${REPO_URL}/edit/main/data/settings.json`;

export const isExtension = !!globalThis.chrome?.runtime?.id;
// En una vista previa local (localhost) se leen los archivos de la carpeta del proyecto.
const isLocal = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
const DATA_BASE = isLocal ? new URL('..', globalThis.location.href).href.replace(/\/$/, '') : RAW;

async function getJson(url) {
  const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`No pude leer ${url.split('/').pop()} (${r.status})`);
  return r.json();
}

/** Lee historial y ajustes desde GitHub. En la extensión guarda copia para usar sin conexión. */
export async function loadShared() {
  try {
    const [history, settings] = await Promise.all([getJson(`${DATA_BASE}/data/history.json`), getJson(`${DATA_BASE}/data/settings.json`)]);
    const data = { history, settings, fetchedAt: Date.now(), offline: false };
    if (isExtension) await chrome.storage.local.set({ shared: data });
    return data;
  } catch (e) {
    if (isExtension) {
      const { shared } = await chrome.storage.local.get('shared');
      if (shared) return { ...shared, offline: true, error: e.message };
    }
    throw e;
  }
}

/**
 * Próxima revisión (aprox.): el disparador corre en los minutos 7 y 37 de cada hora y revisa
 * cuando pasaron 170 min desde la última revisión exitosa.
 */
export function nextCheckTime(checkLog, now = Date.now()) {
  const lastOk = [...(checkLog || [])].reverse().find((e) => e.ok);
  const due = Math.max(now, lastOk ? lastOk.t + 170 * 60000 : now);
  const d = new Date(due);
  const m = d.getUTCMinutes();
  if (m <= 7) d.setUTCMinutes(7, 0, 0);
  else if (m <= 37) d.setUTCMinutes(37, 0, 0);
  else { d.setUTCHours(d.getUTCHours() + 1); d.setUTCMinutes(7, 0, 0); }
  return d.getTime();
}
