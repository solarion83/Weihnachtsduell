/*
 * Hilfen für Tablet und Handy: Bildschirm wach halten und Vollbild.
 */

let wakeLock = null;
let wanted = false;

async function requestWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (e) {
    wakeLock = null;
  }
}

/** Hält den Bildschirm wach, solange die Seite sichtbar ist. */
export async function keepScreenOn() {
  if (!wanted) {
    wanted = true;
    document.addEventListener('visibilitychange', () => {
      if (wanted && document.visibilityState === 'visible' && !wakeLock) requestWakeLock();
    });
  }
  if (!wakeLock) await requestWakeLock();
}

export function wakeLockActive() {
  return !!wakeLock;
}

/** Vollbild, wo der Browser es erlaubt (nicht auf dem iPhone). Muss im Klick-Handler laufen. */
export function tryFullscreen() {
  const el = document.documentElement;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (isStandalone || document.fullscreenElement) return;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req) {
    try {
      const p = req.call(el);
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* nicht unterstützt */ }
  }
}

/** Kurzbeschreibung des Geräts für die Diagnose. */
export function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Gerät';
}
