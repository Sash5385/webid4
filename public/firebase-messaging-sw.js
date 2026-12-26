importScripts('https://www.gstatic.com/firebasejs/12.13.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/12.13.0/firebase-messaging-compat.js')

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', () => self.clients.claim())

firebase.initializeApp({
  apiKey: "AIzaSyDO6-LTuBoNHi6uS5KcOpmBuyvgJSouYpk",
  authDomain: "id4drive-booking-44182.firebaseapp.com",
  databaseURL: "https://id4drive-booking-44182-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "id4drive-booking-44182",
  storageBucket: "id4drive-booking-44182.firebasestorage.app",
  messagingSenderId: "815176240686",
  appId: "1:815176240686:web:1cf54d6c465420230199bf"
})

const messaging = firebase.messaging()

messaging.onBackgroundMessage((payload) => {
  // Data-only push (без top-level/webpush "notification") — інакше браузер
  // додатково показав би те саме сповіщення сам, і виходив дубль.
  const title = payload.data?.title || 'ID4Drive'
  const isAlarm = payload.data?.alarm === '1'
  // Новий запис (у т.ч. автозапис з черги / FindDrive) — окрема вібрація: три короткі.
  // Працює, якщо в телефоні увімкнена вібрація; деякі браузери Android ігнорують власний шаблон.
  const isNewBooking = !isAlarm && /^📋/.test(title)
  const options = {
    body: payload.data?.body || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    // Унікальний tag: зі сталим 'admin' кожне нове сповіщення (напр. два записи поспіль)
    // тихо заміняло попереднє без звуку — здавалось, що пуш не прийшов.
    tag: payload.data?.tag || ('admin-' + Date.now()),
    data: payload.data || {},
    requireInteraction: isAlarm,
    vibrate: isAlarm ? [400, 200, 400, 200, 400, 200, 400] : isNewBooking ? [120, 90, 120, 90, 120] : undefined,
    // Інший tag, щоб новий запис не замінював попереднє сповіщення і вібрував щоразу
    ...(isNewBooking && { tag: 'new-booking-' + Date.now(), renotify: true }),
  }
  // return: SDK чекає на проміс; Safari (iOS) вимагає показати сповіщення до кінця події push.
  return self.registration.showNotification(title, options)
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const data = e.notification.data || {}
  const target = data.url || 'https://admin.id4drive.pro'
  const fullUrl = target.startsWith('http') ? target : ('https://admin.id4drive.pro' + target)
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith('https://admin.id4drive.pro') && 'focus' in c) {
          // navigate() тут не працює: сторінкою керує інший воркер (sw.js). Перехід робить сам застосунок (App.jsx)
          c.postMessage({ type: 'push-nav', url: fullUrl })
          return c.focus()
        }
      }
      if (clients.openWindow) return clients.openWindow(fullUrl)
    })
  )
})
