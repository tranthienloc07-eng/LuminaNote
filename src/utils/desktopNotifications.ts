async function getReadyServiceWorkerWithTimeout(timeoutMs = 700): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) return null;
    if (existing.active) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

export async function sendDesktopNotification(params: {
  title: string;
  body: string;
  tag: string;
  icon?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const icon = params.icon || '/pwa-192x192.png';

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const registration = await getReadyServiceWorkerWithTimeout();
      if (registration) {
        await registration.showNotification(params.title, {
          body: params.body,
          tag: params.tag,
          icon,
          badge: '/pwa-192x192.png',
        });
        return true;
      }
    }
  } catch {
    // Fallback to window Notification API below
  }

  try {
    new Notification(params.title, {
      body: params.body,
      tag: params.tag,
      icon,
    });
    return true;
  } catch {
    return false;
  }
}

export async function closeDesktopNotificationsByTag(tag: string): Promise<void> {
  if (!tag) return;
  try {
    const registration = await getReadyServiceWorkerWithTimeout(500);
    if (!registration || typeof registration.getNotifications !== 'function') return;
    const notifications = await registration.getNotifications({ tag });
    for (const item of notifications) {
      item.close();
    }
  } catch {
    // Ignore notification cleanup errors
  }
}

export async function closeLegacyDemoNotifications(): Promise<void> {
  try {
    const registration = await getReadyServiceWorkerWithTimeout(500);
    if (!registration || typeof registration.getNotifications !== 'function') return;
    const notifications = await registration.getNotifications();
    for (const item of notifications) {
      if (item.tag && item.tag.startsWith('luminanote_demo_evt_')) {
        item.close();
      }
    }
  } catch {
    // Ignore notification cleanup errors
  }
}

