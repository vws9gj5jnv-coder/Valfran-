import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/700.css';
import './ui/styles.css';
import { App } from './app/app';
import { setLocale, t } from './i18n';
import { settings } from './services/settings';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const root = document.getElementById('app')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
setLocale(settings.value.language);

if (!webglAvailable()) {
  root.innerHTML = `<div class="fatal">${t('app.webglError')}</div>`;
} else {
  const app = new App(root, canvas);
  app.boot();
  // Dev hooks for automated browser checks, only with ?debug in the URL.
  if (new URLSearchParams(window.location.search).has('debug')) (window as unknown as { __od?: unknown }).__od = app.debug;
}

// Rotate hint text (the overlay itself is pure CSS, portrait + touch only).
document.getElementById('rotate')!.textContent = t('app.rotate');

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('[sw] registration failed', err));
  });
}
