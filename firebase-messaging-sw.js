// Service worker das notificações (fica na RAIZ do site: https://www.sashirobot.site/firebase-messaging-sw.js).
// Sem importScripts e sem SDK: não depende de nenhum domínio externo, então não quebra por CSP nem por rede.
// O navegador acorda este arquivo quando chega um aviso, mesmo com o site fechado.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// O servidor manda só "data" (title, body, url, tag). Aqui a gente desenha a notificação.
self.addEventListener('push', event => {
  let d = {};
  try {
    const p = event.data ? event.data.json() : {};
    d = p.data || p.notification || p || {};
  } catch (e) {
    d = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(self.registration.showNotification(d.title || 'Sashiro', {
    body: d.body || '',
    icon: '/favicon.png',
    badge: '/favicon.png',
    tag: d.tag || undefined,
    data: { url: d.url || '/' }
  }));
});

// Ao tocar na notificação: abre (ou volta para) o site na página certa.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.location.origin) && 'focus' in c) { if ('navigate' in c) c.navigate(url); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
