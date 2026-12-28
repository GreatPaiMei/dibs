importScripts('core.js');
const CACHE = 'dibs-1';
const SHELL = ['./', 'index.html', 'style.css', 'core.js', 'autofill.js', 'app.js', 'manifest.webmanifest', 'fonts/public-sans.woff2', 'icons/192.png'];
const { store, match, daysLeft, dueText } = Dibs;

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('dibs-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// Network first, with the last good copy when offline.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) e.waitUntil(c.put(u.origin + u.pathname, r.clone()));
      return r;
    } catch (err) {
      const hit = await c.match(u.origin + u.pathname);
      if (hit) return hit;
      throw err;
    }
  })());
});

const show = (title, body, tag, tab) => self.registration.showNotification(title, {
  body, tag, renotify: true, icon: 'icons/192.png', badge: 'icons/badge.png', data: { tab } });
const names = (l) => l.slice(0, 3).map((s) => s.title).join('\n') + (l.length > 3 ? `\nand ${l.length - 3} more` : '');

async function onPush(msg) {
  if (msg.mode === 'test') return show('Alerts are working', 'You will hear here when a new settlement matches you.', 'test', 'find');
  let shown = 0;

  // New settlements since the last alert this phone handled.
  let list = null;
  try {
    const r = await fetch(`data/new.json?t=${Date.now()}`, { cache: 'no-store' });
    if (r.ok) list = (await r.json()).settlements;
  } catch { /* handled below */ }
  const since = (await store.get('alertedTo')) || '';
  const interests = await store.get('interests');
  const fresh = (list || []).filter((s) => s.opened > since);
  const mine = fresh.filter((s) => match(s, interests) && daysLeft(s.deadline) !== -1);
  if (mine.length) {
    await show(mine.length === 1 ? mine[0].title : `${mine.length} new settlements for you`,
      mine.length === 1 ? [dueText(daysLeft(mine[0].deadline)), mine[0].payout].filter(Boolean).join('. ') : names(mine), 'new', 'find');
    shown++;
  }
  if (fresh.length) await store.set('alertedTo', fresh.map((s) => s.opened).sort().pop());

  // Deadlines on claims you saved but have not filed: once each at 7, 3 and 1 days.
  const claims = (await store.get('claims')) || {}, told = (await store.get('told')) || {};
  const due = Object.values(claims).filter((c) => {
    if (c.status !== 'saved') return false;
    const n = daysLeft(c.deadline);
    if (n === null || n < 0) return false;
    const step = n <= 1 ? 1 : n <= 3 ? 3 : n <= 7 ? 7 : 0;
    if (!step || (told[c.id] && told[c.id] <= step)) return false;
    told[c.id] = step;
    return true;
  });
  if (due.length) {
    await store.set('told', told);
    await show(due.length === 1 ? `${dueText(daysLeft(due[0].deadline))}: ${due[0].title}` : `${due.length} saved claims close soon`,
      due.length === 1 ? 'You saved this claim but have not filed it.' : names(due), 'due', 'claims');
    shown++;
  }

  // iPhones switch alerts off if a push arrives and nothing is shown, so always say something.
  if (!shown) await show(list ? 'Nothing new for you' : 'New settlements may be listed',
    !list ? 'Open Dibs to see them.' : fresh.length ? `${fresh.length} listed, none matching what you picked.` : 'Checked this morning.', 'quiet', 'find');
}
self.addEventListener('push', (e) => {
  let msg = {};
  try { msg = e.data.json(); } catch { /* an empty push still counts as a check */ }
  e.waitUntil(onPush(msg).catch(() => show('Settlement check', 'Open Dibs to see what is new.', 'quiet', 'find')));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./#${e.notification.data?.tab || 'find'}`, self.registration.scope).href;
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(url);
    open.postMessage({ tab: e.notification.data?.tab || 'find' });
    return open.focus();
  })());
});
