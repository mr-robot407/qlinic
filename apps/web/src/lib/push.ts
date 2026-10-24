import { api } from './api';

export type PushSupport = 'supported' | 'ios-install' | 'unsupported';

export function pushSupport(): PushSupport {
  const hasApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (hasApis) return 'supported';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches;
  // iPhone supports web push only for apps added to the Home Screen (iOS 16.4+).
  if (ios && !standalone) return 'ios-install';
  return 'unsupported';
}

export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Asks permission, subscribes this browser and saves it against the patient's token. */
export async function enableTurnAlerts(slug: string, token: string): Promise<void> {
  if (pushSupport() !== 'supported') throw new Error('This browser can’t show alerts. Keep this page open instead.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this site in your browser settings.');
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  const { vapidPublicKey } = await api<{ vapidPublicKey: string }>('GET', '/public/config');
  if (!vapidPublicKey) throw new Error('Alerts aren’t set up on this server yet.');
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
  await api('PUT', `/public/clinics/${slug}/tokens/me/push`, { token, body: { subscription: sub.toJSON() } });
}
