// src/hooks/useOfflineStorage.ts
// ═══════════════════════════════════════════════════════════════════
//  Offline Storage — persists patients, alerts, sensor readings,
//  and AI analysis to device storage when offline.
//  Uses localStorage as universal fallback (works in browser too).
// ═══════════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback } from 'react';

const PREFIX = 'sw_offline_';

// ── Core storage helpers ─────────────────────────────────────────
const store = {
  get: (key: string) => {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  },
  set: (key: string, value: any) => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch { return false; }
  },
  remove: (key: string) => {
    try { localStorage.removeItem(PREFIX + key); } catch {}
  },
  keys: (prefix?: string): string[] => {
    const result: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (k.startsWith(PREFIX + (prefix || ''))) {
        result.push(k.replace(PREFIX, ''));
      }
    }
    return result;
  },
};

// ── Sync queue — operations made offline, replayed when online ───
export interface SyncOperation {
  id: string;
  type: 'POST' | 'PUT' | 'DELETE';
  endpoint: string;
  body: any;
  timestamp: string;
  retries: number;
}

export function getSyncQueue(): SyncOperation[] {
  return store.get('sync_queue') || [];
}

export function addToSyncQueue(op: Omit<SyncOperation, 'id' | 'timestamp' | 'retries'>) {
  const queue = getSyncQueue();
  queue.push({
    ...op,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    retries: 0,
  });
  store.set('sync_queue', queue);
}

export function removeFromSyncQueue(id: string) {
  const queue = getSyncQueue().filter(op => op.id !== id);
  store.set('sync_queue', queue);
}

// ── Patient cache ────────────────────────────────────────────────
export function cachePatients(patients: any[]) {
  store.set('patients', { data: patients, cachedAt: new Date().toISOString() });
}

export function getCachedPatients(): any[] {
  return store.get('patients')?.data || [];
}

export function getCacheAge(key: string): number | null {
  const cached = store.get(key);
  if (!cached?.cachedAt) return null;
  return (Date.now() - new Date(cached.cachedAt).getTime()) / 1000 / 60; // minutes
}

// ── Alerts cache ─────────────────────────────────────────────────
export function cacheAlerts(alerts: any[]) {
  store.set('alerts', { data: alerts, cachedAt: new Date().toISOString() });
}

export function getCachedAlerts(): any[] {
  return store.get('alerts')?.data || [];
}

// ── Sensor data — ring buffer, last 500 readings ─────────────────
export function cacheSensorReadings(patientId: string, readings: any[]) {
  const key = `sensor_${patientId}`;
  const existing = store.get(key)?.data || [];
  const merged = [...readings, ...existing].slice(0, 500);
  store.set(key, { data: merged, cachedAt: new Date().toISOString() });
}

export function getCachedSensorReadings(patientId: string): any[] {
  return store.get(`sensor_${patientId}`)?.data || [];
}

// ── AI analysis cache ─────────────────────────────────────────────
export function cacheAIAnalysis(patientId: string, analysis: any) {
  store.set(`analysis_${patientId}`, {
    data: analysis,
    cachedAt: new Date().toISOString(),
  });
}

export function getCachedAIAnalysis(patientId: string): any | null {
  return store.get(`analysis_${patientId}`)?.data || null;
}

// ── Network status hook ───────────────────────────────────────────
export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    const handleOnline  = () => { setIsOnline(true);  setWasOffline(true); };
    const handleOffline = () => { setIsOnline(false); };

    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online',  handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return { isOnline, wasOffline, setWasOffline };
}

// ── Auto-sync hook — replays queued operations when back online ──
export function useAutoSync() {
  const { isOnline, wasOffline, setWasOffline } = useNetworkStatus();
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

  const flushQueue = useCallback(async () => {
    const queue = getSyncQueue();
    if (!queue.length) return;

    setSyncing(true);

    const { data: { session } } = await (await import('@/integrations/supabase/client')).supabase.auth.getSession();
    const token = session?.access_token;

    for (const op of queue) {
      try {
        const res = await fetch(`${API_URL}${op.endpoint}`, {
          method: op.type,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: op.body ? JSON.stringify(op.body) : undefined,
        });

        if (res.ok) {
          removeFromSyncQueue(op.id);
          console.log(`✅ Synced: ${op.type} ${op.endpoint}`);
        } else {
          // Increment retries — remove after 5 failures
          const updated = getSyncQueue().map(q =>
            q.id === op.id ? { ...q, retries: q.retries + 1 } : q
          ).filter(q => q.retries < 5);
          store.set('sync_queue', updated);
        }
      } catch {
        // Network still down for this op — keep in queue
      }
    }

    setLastSync(new Date());
    setSyncing(false);
  }, [API_URL]);

  useEffect(() => {
    if (isOnline && wasOffline) {
      setWasOffline(false);
      flushQueue();
    }
  }, [isOnline, wasOffline, flushQueue, setWasOffline]);

  // Flush on mount if online
  useEffect(() => {
    if (isOnline && getSyncQueue().length > 0) {
      flushQueue();
    }
  }, []);

  return { syncing, lastSync, flushQueue, pendingOps: getSyncQueue().length };
}
