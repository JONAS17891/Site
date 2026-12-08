// Service worker das notificações (fica na RAIZ do site: https://sashirobot.site/firebase-messaging-sw.js).
// Ele acorda quando chega um aviso, mesmo com o navegador fechado, e mostra a notificação.
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDMLR2LZVvCTKfuyFUnjqo6fWaZxiO1NFA",
  authDomain: "sashiro-bot.firebaseapp.com",
  projectId: "sashiro-bot",
  storageBucket: "sashiro-bot.firebasestorage.app",
  messagingSenderId: "38179618790",
  appId: "1:38179618790:web:c9f40daa3f6a198468a027"
});

const messaging = firebase.messaging();

// O servidor manda só "data" (sem "notification"), então quem desenha a notificação é este código.
messaging.onBackgroundMessage(payload => {
  const d = payload.data || {};
  return self.registration.showNotification(d.title || 'Sashiro', {
    body: d.body || '',
    icon: '/favicon.png',
    badge: '/favicon.png',
    tag: d.tag || undefined,
    data: { url: d.url || '/' }
  });
});

// Ao tocar na notificação: abre (ou volta para) o site na página certa.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.location.origin) && 'focus' in c) { if ('navigate' in c) c.navigate(url); return c.focus(); }
    }
    return clients.openWindow(url);
  }));
});
