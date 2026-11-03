// Service Worker: empfängt Push-Nachrichten und zeigt sie an.
// Liegt in public/ und wird damit von Vite unverändert ins Wurzelverzeichnis (/push_service_worker.js) kopiert.
// Die Supabase-Functions-URL kommt per Query-Parameter aus src/serviceWorker.js (import.meta.env ist hier nicht verfügbar).

const FUNCTIONS_URL = new URL(self.location.href).searchParams.get('functionsUrl') || '';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
    let data;
    try {
        data = event.data ? event.data.json() : {};
    } catch {
        data = { body: event.data ? event.data.text() : '' };
    }

    const title = data.title || 'Erinnerung';
    const options = {
        body: data.body || '',
        tag: data.tag,
        renotify: Boolean(data.tag),
        data: { url: data.url || '' },
    };
    if (data.icon) options.icon = data.icon;

    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    // Relativ zum Scope auflösen, damit Hash-Routen wie '#/finances' in der App landen
    const target = new URL(event.notification.data?.url || '', self.registration.scope).href;

    event.waitUntil(
        (async () => {
            const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const client of windows) {
                if (client.url === target && 'focus' in client) return client.focus();
            }
            return self.clients.openWindow(target);
        })(),
    );
});

// Browser kann ein Abo erneuern (z. B. abgelaufene Schlüssel). Neues Abo an Supabase melden.
self.addEventListener('pushsubscriptionchange', (event) => {
    event.waitUntil(
        (async () => {
            const options = event.oldSubscription?.options;
            if (!options || !FUNCTIONS_URL) return;
            const newSub = event.newSubscription || (await self.registration.pushManager.subscribe(options));

            if (event.oldSubscription) {
                await fetch(`${FUNCTIONS_URL}/push-subscribe`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'unsubscribe', subscription: event.oldSubscription.toJSON() }),
                }).catch(() => {});
            }
            // Uhrzeit ist im Worker nicht bekannt → Standardwert, Seite kann sie beim nächsten Besuch korrigieren.
            await fetch(`${FUNCTIONS_URL}/push-subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'subscribe',
                    subscription: newSub.toJSON(),
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                }),
            });
        })(),
    );
});
